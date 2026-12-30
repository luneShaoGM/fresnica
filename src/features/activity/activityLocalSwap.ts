import type { HistoryAsset, HistoryUnsupportedEntry } from '@capabilities/history/types';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import type { StellarPaymentMemo } from '@capabilities/stellar/types';

// Local journal evidence has no indexed operation ID and no executed amounts.
// This display-only projection is never written to Activity's chain cache.
export type ActivityLocalSwap = Readonly<{
  entry: HistoryUnsupportedEntry;
  // Existing Swap journal rows omit kind. General Activity rows are explicitly local submissions.
  kind?: 'submission';
  payment?: Readonly<{ destination: string; amount: string; asset: HistoryAsset; memo?: StellarPaymentMemo }>;
  state: PendingSubmissionRecord['state'];
  ledger?: number;
  resultCode?: string;
}>;
