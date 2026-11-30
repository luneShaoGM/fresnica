import type { NetworkId } from '@capabilities/network/networkPreferences';

export type DappBrowserReturnTarget = Readonly<{ catalogId: string } | { origin: string }>;
// Public browser destination only. A replacement session acquires its own consent.
export type DappNetworkResume = DappBrowserReturnTarget & Readonly<{ networkId: NetworkId }>;
export type DappNetworkNavigation = Readonly<{
  resume?: DappNetworkResume;
  consume: (resume: DappNetworkResume) => void;
  select: (request: DappNetworkResume, action: () => Promise<void>) => Promise<void>;
  stageShareReturn?: (origin: string) => () => void;
}>;
