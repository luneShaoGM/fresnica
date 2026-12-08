import type { TokenAssetIdentity } from '../../capabilities/assets/TokenMetadataCache';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { assetIssuerSublabel, assetSelectionKey } from './assetSelection';

type Asset = TokenAssetIdentity | Readonly<{ kind: 'native' }>;

// Display metadata never replaces the exact asset key. When two issuers share
// a ticker and subtitle, show their addresses instead of indistinguishable domains.
export function cachedAssetSubtitles(
  assets: readonly Asset[],
  readDomain?: (asset: TokenAssetIdentity) => string | undefined,
) {
  const entries = new Map<string, { asset: TokenAssetIdentity; label: string; compact: string }>();
  for (const asset of assets) {
    if (asset.kind !== 'credit') continue;
    const key = assetSelectionKey(asset);
    if (entries.has(key)) continue;
    entries.set(key, {
      asset,
      label: assetIssuerSublabel(asset.issuer, readDomain?.(asset)),
      compact: formatPublicAddress(asset.issuer),
    });
  }
  const counts = new Map<string, number>();
  const group = (code: string, label: string) => JSON.stringify([code, label.toLowerCase()]);
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const { asset, label } of entries.values()) count(group(asset.code, label));
  for (const entry of entries.values()) {
    if ((counts.get(group(entry.asset.code, entry.label)) ?? 0) > 1) entry.label = entry.compact;
  }
  counts.clear();
  for (const { asset, label } of entries.values()) count(group(asset.code, label));
  for (const entry of entries.values()) {
    if ((counts.get(group(entry.asset.code, entry.label)) ?? 0) > 1) entry.label = entry.asset.issuer;
  }
  return (asset: TokenAssetIdentity): { text: string; numberOfLines?: number } => {
    const text = entries.get(assetSelectionKey(asset))?.label ?? formatPublicAddress(asset.issuer);
    // Two different issuers can share the same first and last four characters.
    // Let rare exact labels wrap rather than hide the only distinguishing bytes.
    return { text, numberOfLines: text === asset.issuer ? undefined : 1 };
  };
}
