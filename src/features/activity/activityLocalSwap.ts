import type { HistoryUnsupportedEntry } from '@capabilities/history/types';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';

// Local journal evidence has no indexed operation ID and no executed amounts.
// This display-only projection is never written to Activity's chain cache.
export type ActivityLocalSwap = Readonly<{
  entry: HistoryUnsupportedEntry;
  state: PendingSubmissionRecord['state'];
  ledger?: number;
  resultCode?: string;
}>;
