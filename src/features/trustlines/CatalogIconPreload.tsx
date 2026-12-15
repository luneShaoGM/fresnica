import { useEffect } from 'react';

import type { CuratedAsset } from '@capabilities/trustline/curatedAssetCatalog';
import { useTokenIconContext } from '../assets/tokenIconContext';

// This consumer lives outside FlatList: the next rows need not be mounted.
// Image publications rerender only this subscriber, not the whole catalog.
export function CatalogIconPreload({ assets }: Readonly<{ assets: readonly CuratedAsset[] }>): null {
  const { service, snapshot } = useTokenIconContext();
  useEffect(() => {
    if (!service?.available || !service.prefetchIcon || !snapshot.enabled || !assets.length) return;
    const controller = new AbortController();
    let current = true;
    // Give this commit's visible rows first choice of the shared loader slots.
    Promise.resolve().then(async () => {
      for (const { code, issuer } of assets) {
        if (!current) return;
        await service.prefetchIcon?.({ kind: 'credit', code, issuer }, controller.signal).catch(() => undefined);
      }
    });
    return () => {
      current = false;
      controller.abort();
    };
  }, [assets, service, snapshot.enabled, snapshot.retryRevision]);
  return null;
}
