import type { Offer } from '../markets/types';
import type { StellarAccountState, StellarLedgerParameters } from '../stellar/types';

export type DappCancellationSnapshot = Readonly<{
  latestLedger: number;
  owner: StellarAccountState;
  parameters: StellarLedgerParameters;
  offers: readonly Offer[];
}>;

export type LoadDappCancellationSnapshot = (
  owner: string,
  offerIds: readonly string[],
  signal?: AbortSignal,
) => Promise<DappCancellationSnapshot>;
