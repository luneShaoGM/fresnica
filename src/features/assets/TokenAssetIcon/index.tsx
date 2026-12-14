import React, { useEffect, useState } from 'react';

import type { TokenAssetIdentity } from '../../../capabilities/assets/TokenMetadataCache';
import { StellarTokenArtwork, TokenArtwork, TokenFallbackAvatar } from '../../../ui/components/TokenFallbackAvatar';
import { useTokenIconContext } from '../tokenIconContext';

export function TokenAssetIcon({
  asset,
  small = false,
  active = true,
  cachedOnly = false,
  resizeMode = 'contain',
  size,
}: Readonly<{
  asset: { kind: 'native'; code: string } | TokenAssetIdentity;
  small?: boolean;
  active?: boolean;
  cachedOnly?: boolean;
  resizeMode?: 'contain' | 'cover';
  size?: number;
}>) {
  const { service, snapshot } = useTokenIconContext();
  const code = asset.code;
  const credit = asset.kind === 'credit';
  const issuer = credit ? asset.issuer : '';
  const [retryRevision, setRetryRevision] = useState(0);
  const cacheKey = JSON.stringify([code, issuer, snapshot.retryRevision]);
  const [diskIcon, setDiskIcon] = useState<{ key: string; port: typeof service; uri: string }>();
  const buffered = diskIcon && diskIcon.key === cacheKey && diskIcon.port === service ? diskIcon.uri : undefined;

  useEffect(() => {
    if (!active || !cachedOnly || !credit || !service?.available || !service.readCachedIcon || !snapshot.enabled) return;
    const controller = new AbortController();
    service.readCachedIcon({ kind: 'credit', code, issuer }, controller.signal).then(uri => {
      if (!controller.signal.aborted) setDiskIcon(uri ? { key: cacheKey, port: service, uri } : undefined);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [active, cachedOnly, cacheKey, code, credit, issuer, service, snapshot.enabled]);
  // The shared cache is authoritative, including decode failures and recovery.
  const uri = active && credit && snapshot.enabled ? (service?.readIcon({ kind: 'credit', code, issuer }) ?? buffered) : undefined;

  // Publishing a cached/stale icon must not cancel its own refresh. Only
  // lifecycle recovery, identity changes and decode rejection request a retry.
  useEffect(() => {
    if (!active || cachedOnly || !credit || !service?.available || !snapshot.enabled) return;
    const controller = new AbortController();
    service.loadIcon({ kind: 'credit', code, issuer }, controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [active, cachedOnly, code, credit, issuer, service, snapshot.enabled, snapshot.retryRevision, retryRevision]);

  if (!credit) return <StellarTokenArtwork size={size} small={small} />;
  if (!active || !snapshot.enabled || !uri) return <TokenFallbackAvatar small={small} size={size} />;
  return (
    <TokenArtwork
      source={{ uri }}
      resizeMode={resizeMode}
      size={size}
      small={small}
      onError={() => {
        setDiskIcon(undefined);
        if (credit) service?.rejectIcon({ kind: 'credit', code, issuer }, uri);
        setRetryRevision(revision => revision + 1);
      }}
    />
  );
}
