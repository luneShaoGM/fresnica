import {
  persistSubmissionOutcome,
  terminalAfterFailure,
  type PendingSubmissionDependencies,
  type PendingSubmissionRecord,
} from './pendingSubmission';
import type { TransactionGatewayPort } from './TransactionGateway';

export type PendingSubmissionReconciliation = Readonly<{
  transactionHash: string;
  status: 'confirmed' | 'rejected' | 'still-unknown' | 'check-failed';
  error?: unknown;
}>;

type ReconciliationDependencies = Omit<PendingSubmissionDependencies, 'now'> & {
  gateway: Pick<TransactionGatewayPort, 'loadTransactionOutcome'>;
  networkId?: string;
  now?: () => Date;
};

export async function reconcilePendingSubmissions(
  input: ReconciliationDependencies,
): Promise<PendingSubmissionReconciliation[]> {
  const records = input.repository.listUnresolved(input.networkId);
  const results: PendingSubmissionReconciliation[] = [];
  for (const record of records) {
    results.push(await reconcileOne(input, record));
  }
  return results;
}

async function reconcileOne(
  input: ReconciliationDependencies,
  record: PendingSubmissionRecord,
): Promise<PendingSubmissionReconciliation> {
  const { transactionHash } = record;
  input.readInvalidation.invalidate({
    networkId: record.networkId,
    accountId: record.accountId,
    transactionHash,
  });

  try {
    const outcome = await input.gateway.loadTransactionOutcome(transactionHash);
    if (outcome.transactionHash !== transactionHash) throw new Error('transaction-reconciliation-hash-mismatch');
    const stored = persistSubmissionOutcome(input, record, outcome, input.now?.() ?? new Date());
    const status = stored.state === 'confirmed' || stored.state === 'rejected' ? stored.state : 'still-unknown';
    return { transactionHash, status };
  } catch (error) {
    const stored = terminalAfterFailure(input.repository, record);
    if (stored?.state === 'confirmed' || stored?.state === 'rejected') return { transactionHash, status: stored.state };
    return { transactionHash, status: 'check-failed', error };
  }
}
