import type { LedgerReadInvalidationPort } from './LedgerReadInvalidation';
import type { TransactionReconciliationResult } from './submission';

export type TransactionIntentIdentity = Readonly<{
  kind: string;
  key: string;
}>;

export type PendingSubmissionState = 'submitting' | 'uncertain' | 'confirmed' | 'rejected';

export type PendingSubmissionRecord = Readonly<{
  id: string;
  networkId: string;
  accountId: string;
  sourceAddress: string;
  transactionHash: string;
  intentKind: string;
  intentKey: string;
  state: PendingSubmissionState;
  createdAt: Date;
  updatedAt: Date;
  lastCheckedAt?: Date;
  ledger?: number;
  resultCode?: string;
}>;
export interface PendingSubmissionRepository {
  create(record: PendingSubmissionRecord): void;
  get(networkId: string, transactionHash: string): PendingSubmissionRecord | undefined;
  findBlockingIntent(networkId: string, accountId: string, intentKey: string): PendingSubmissionRecord | undefined;
  listUnresolved(networkId?: string): PendingSubmissionRecord[];
  // Compare with the latest row and return the winner in the same write transaction.
  recordOutcome(
    expected: PendingSubmissionRecord,
    outcome: TransactionReconciliationResult,
    checkedAt: Date,
  ): PendingSubmissionRecord;
}

export type TerminalConflict = Readonly<{
  retained: 'confirmed' | 'rejected';
  received: 'confirmed' | 'rejected';
}>;

export type PendingSubmissionDependencies = Readonly<{
  repository: PendingSubmissionRepository;
  readInvalidation: LedgerReadInvalidationPort;
  now: () => Date;
  onTerminalConflict?: (conflict: TerminalConflict) => void;
}>;
export function createTransactionIntentIdentity(
  kind: string,
  components: readonly string[],
): TransactionIntentIdentity {
  const normalizedKind = kind.trim();
  if (!normalizedKind) {
    throw new Error('invalid-transaction-intent-kind');
  }
  return Object.freeze({
    kind: normalizedKind,
    key: JSON.stringify([normalizedKind, ...components]),
  });
}

export function pendingSubmissionId(networkId: string, transactionHash: string): string {
  return `${networkId}:${transactionHash}`;
}

export function isPendingSubmissionBlocking(record: PendingSubmissionRecord): boolean {
  return record.state === 'submitting' || record.state === 'uncertain';
}

function matchesSubmission(current: PendingSubmissionRecord, expected: PendingSubmissionRecord): boolean {
  return current.id === pendingSubmissionId(expected.networkId, expected.transactionHash) &&
    current.id === expected.id &&
    current.networkId === expected.networkId &&
    current.accountId === expected.accountId &&
    current.sourceAddress === expected.sourceAddress &&
    current.transactionHash === expected.transactionHash &&
    current.intentKind === expected.intentKind &&
    current.intentKey === expected.intentKey;
}

// Called inside the storage write, never against the pre-request snapshot alone.
export function nextPendingSubmission(
  current: PendingSubmissionRecord,
  expected: PendingSubmissionRecord,
  outcome: TransactionReconciliationResult,
  checkedAt: Date,
): PendingSubmissionRecord {
  if (!matchesSubmission(current, expected)) throw new Error('pending-submission-identity-mismatch');
  if (outcome.transactionHash !== current.transactionHash) throw new Error('transaction-reconciliation-hash-mismatch');
  if (!isPendingSubmissionBlocking(current)) return current;

  const updated = { ...current, updatedAt: checkedAt, lastCheckedAt: checkedAt };
  switch (outcome.status) {
    case 'confirmed':
      return { ...updated, state: 'confirmed', ...(outcome.ledger === undefined ? {} : { ledger: outcome.ledger }) };
    case 'rejected':
      return { ...updated, state: 'rejected', ...(outcome.resultCode ? { resultCode: outcome.resultCode } : {}) };
    case 'still-unknown':
      return { ...updated, state: 'uncertain' };
  }
}

export function persistSubmissionOutcome(
  recovery: Pick<PendingSubmissionDependencies, 'repository' | 'onTerminalConflict'>,
  expected: PendingSubmissionRecord,
  outcome: TransactionReconciliationResult,
  checkedAt: Date,
): PendingSubmissionRecord {
  const stored = recovery.repository.recordOutcome(expected, outcome, checkedAt);
  const retained = stored.state;
  const received = outcome.status;
  if ((retained === 'confirmed' || retained === 'rejected') && received !== 'still-unknown' && retained !== received) {
    try {
      recovery.onTerminalConflict?.({ retained, received });
    } catch {
      // Diagnostics must not affect the committed outcome.
    }
  }
  return stored;
}

// A transport or write failure can itself arrive after another owner finalized this hash.
export function terminalAfterFailure(repository: PendingSubmissionRepository, expected: PendingSubmissionRecord) {
  try {
    const stored = repository.get(expected.networkId, expected.transactionHash);
    if (stored && matchesSubmission(stored, expected) && !isPendingSubmissionBlocking(stored)) return stored;
  } catch {
    // A closed store cannot prove finality. Keep the caller on its check-only path.
  }
  return undefined;
}
