import type {
  PendingSubmissionRecord,
  PendingSubmissionRepository,
} from '../../../capabilities/transaction/pendingSubmission';
import {
  isPendingSubmissionBlocking,
  nextPendingSubmission,
  pendingSubmissionId,
} from '../../../capabilities/transaction/pendingSubmission';
import type { TransactionReconciliationResult } from '../../../capabilities/transaction/submission';

export class InMemoryPendingSubmissionRepository implements PendingSubmissionRepository {
  private readonly records = new Map<string, PendingSubmissionRecord>();

  create(record: PendingSubmissionRecord): void {
    if (record.id !== pendingSubmissionId(record.networkId, record.transactionHash)) {
      throw new Error('pending-submission-identity-mismatch');
    }
    if (this.records.has(record.id)) {
      throw new Error('pending-submission-already-exists');
    }
    if (this.findBlockingIntent(record.networkId, record.accountId, record.intentKey)) {
      throw new Error('pending-submission-intent-blocked');
    }
    this.records.set(record.id, record);
  }

  get(networkId: string, transactionHash: string): PendingSubmissionRecord | undefined {
    return this.records.get(pendingSubmissionId(networkId, transactionHash));
  }

  findBlockingIntent(networkId: string, accountId: string, intentKey: string): PendingSubmissionRecord | undefined {
    return [...this.records.values()].find(
      record =>
        record.networkId === networkId &&
        record.accountId === accountId &&
        record.intentKey === intentKey &&
        isPendingSubmissionBlocking(record),
    );
  }
  listUnresolved(networkId?: string): PendingSubmissionRecord[] {
    return [...this.records.values()].filter(
      record => isPendingSubmissionBlocking(record) && (networkId === undefined || record.networkId === networkId),
    );
  }

  listByAccount(networkId: string, accountId: string, intentKind: string): PendingSubmissionRecord[] {
    return [...this.records.values()].filter(
      record => record.networkId === networkId && record.accountId === accountId && record.intentKind === intentKind,
    );
  }

  recordOutcome(
    expected: PendingSubmissionRecord,
    outcome: TransactionReconciliationResult,
    checkedAt: Date,
  ): PendingSubmissionRecord {
    const current = this.get(expected.networkId, expected.transactionHash);
    if (!current) throw new Error('pending-submission-not-found');
    const next = nextPendingSubmission(current, expected, outcome, checkedAt);
    if (next !== current) this.records.set(current.id, next);
    return next;
  }
}
