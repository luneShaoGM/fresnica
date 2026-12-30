import type Realm from 'realm';

import type {
  PendingSubmissionRecord,
  PendingSubmissionRepository,
  PendingSubmissionState,
} from '../../../capabilities/transaction/pendingSubmission';
import {
  isPendingSubmissionBlocking,
  nextPendingSubmission,
  pendingSubmissionId,
} from '../../../capabilities/transaction/pendingSubmission';
import type { TransactionReconciliationResult } from '../../../capabilities/transaction/submission';
import { PENDING_SUBMISSION_ENTITY } from './schemas';
import type { PersistedPendingSubmission } from './types';

export class RealmPendingSubmissionRepository implements PendingSubmissionRepository {
  constructor(private readonly realm: Realm) {}

  create(record: PendingSubmissionRecord): void {
    if (record.id !== pendingSubmissionId(record.networkId, record.transactionHash)) {
      throw new Error('pending-submission-identity-mismatch');
    }
    this.realm.write(() => {
      if (this.realm.objectForPrimaryKey(PENDING_SUBMISSION_ENTITY, record.id)) {
        throw new Error('pending-submission-already-exists');
      }
      if (this.findBlockingIntent(record.networkId, record.accountId, record.intentKey)) {
        throw new Error('pending-submission-intent-blocked');
      }
      this.realm.create(PENDING_SUBMISSION_ENTITY, this.toPersisted(record));
    });
  }

  get(networkId: string, transactionHash: string): PendingSubmissionRecord | undefined {
    const record = this.realm.objectForPrimaryKey(PENDING_SUBMISSION_ENTITY, pendingSubmissionId(networkId, transactionHash));
    return record ? this.toDomain(record as unknown as PersistedPendingSubmission) : undefined;
  }
  findBlockingIntent(networkId: string, accountId: string, intentKey: string): PendingSubmissionRecord | undefined {
    return this.listAll().find(
      record =>
        record.networkId === networkId &&
        record.accountId === accountId &&
        record.intentKey === intentKey &&
        isPendingSubmissionBlocking(record),
    );
  }

  listUnresolved(networkId?: string): PendingSubmissionRecord[] {
    return this.listAll().filter(
      record => isPendingSubmissionBlocking(record) && (networkId === undefined || record.networkId === networkId),
    );
  }
  listByAccount(networkId: string, accountId: string, intentKind?: string): PendingSubmissionRecord[] {
    return Array.from(this.realm.objects(PENDING_SUBMISSION_ENTITY).filtered(
      'networkId == $0 AND accountId == $1', networkId, accountId,
    ), row => this.toDomain(row as unknown as PersistedPendingSubmission))
      .filter(record => intentKind === undefined || record.intentKind === intentKind);
  }

  observeAccount(networkId: string, accountId: string, listener: () => void): () => void {
    const records = this.realm.objects(PENDING_SUBMISSION_ENTITY).filtered('networkId == $0 AND accountId == $1', networkId, accountId);
    records.addListener(listener);
    return () => { if (!this.realm.isClosed) records.removeListener(listener); };
  }

  recordOutcome(
    expected: PendingSubmissionRecord,
    outcome: TransactionReconciliationResult,
    checkedAt: Date,
  ): PendingSubmissionRecord {
    return this.realm.write(() => {
      const id = pendingSubmissionId(expected.networkId, expected.transactionHash);
      const row = this.realm.objectForPrimaryKey(PENDING_SUBMISSION_ENTITY, id);
      if (!row) throw new Error('pending-submission-not-found');
      const record = row as unknown as PersistedPendingSubmission;
      const current = this.toDomain(record);
      const next = nextPendingSubmission(current, expected, outcome, checkedAt);
      if (next !== current) {
        record.state = next.state;
        record.updatedAt = next.updatedAt;
        record.lastCheckedAt = next.lastCheckedAt ?? null;
        record.ledger = next.ledger ?? null;
        record.resultCode = next.resultCode ?? null;
      }
      return next;
    });
  }

  private listAll(): PendingSubmissionRecord[] {
    return Array.from(this.realm.objects(PENDING_SUBMISSION_ENTITY)).map(record =>
      this.toDomain(record as unknown as PersistedPendingSubmission),
    );
  }

  private toPersisted(record: PendingSubmissionRecord): PersistedPendingSubmission {
    return {
      ...record,
      lastCheckedAt: record.lastCheckedAt ?? null,
      ledger: record.ledger ?? null,
      resultCode: record.resultCode ?? null,
    };
  }
  private toDomain(record: PersistedPendingSubmission): PendingSubmissionRecord {
    const state = this.state(record.state);
    return {
      id: record.id,
      networkId: record.networkId,
      accountId: record.accountId,
      sourceAddress: record.sourceAddress,
      transactionHash: record.transactionHash,
      intentKind: record.intentKind,
      intentKey: record.intentKey,
      state,
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
      ...(record.lastCheckedAt ? { lastCheckedAt: new Date(record.lastCheckedAt) } : {}),
      ...(record.ledger === null || record.ledger === undefined ? {} : { ledger: record.ledger }),
      ...(record.resultCode ? { resultCode: record.resultCode } : {}),
    };
  }

  private state(value: string): PendingSubmissionState {
    if (value === 'submitting' || value === 'uncertain' || value === 'confirmed' || value === 'rejected') {
      return value;
    }
    throw new Error(`invalid-pending-submission-state:${value}`);
  }
}
