import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import { createCuratedSessionLaunch } from '@capabilities/dapp-interaction/curatedSessionLaunch';
import type { DappPublicSelection } from '@capabilities/dapp-interaction/freighterSession';

// Directory and Actions listings use the same one-use proof. Neither a URL
// navigation parameter nor the listing metadata is itself an authorization.
export function createCatalogBrowserLaunch(catalog: DappCatalogPort) {
  const trustedLaunch = createCuratedSessionLaunch();
  const catalogDisplay: { current: { revision: number; entry: DappCatalogEntry } | undefined } = { current: undefined };
  return {
    catalog,
    trustedLaunch,
    catalogDisplay,
    prepare(
      entry: DappCatalogEntry,
      currentSelection: () => DappPublicSelection | undefined,
      fresh: boolean,
      verifiedOnly = false,
    ): 'verified' | 'unverified' | undefined {
      let selected: DappPublicSelection | undefined;
      let verified = false;
      try {
        selected = currentSelection();
        verified = fresh && catalog.isTrustedLiveEntry?.(entry) === true;
      } catch {
        // Closed selection/catalog must not mint an origin proof.
      }
      const issued = trustedLaunch.prepare(entry.websiteUrl, selected, verified);
      if (verifiedOnly && !issued) {
        catalogDisplay.current = undefined;
        return;
      }
      catalogDisplay.current = selected ? { entry, revision: trustedLaunch.revision() } : undefined;
      return selected ? (issued ? 'verified' : 'unverified') : undefined;
    },
  };
}

export type CatalogBrowserLaunch = ReturnType<typeof createCatalogBrowserLaunch>;
