import type { PendingSubmissionRecord } from '../../../../capabilities/transaction/pendingSubmission';
import { InMemoryPendingSubmissionRepository } from '../InMemoryPendingSubmissionRepository';

const createdAt = new Date('2026-09-10T00:00:00.000Z');

function record(): PendingSubmissionRecord {
  return {
    id: 'stellar-testnet:transaction-hash',
    networkId: 'stellar-testnet',
    accountId: 'account-1',
    sourceAddress: 'GSOURCE',
    transactionHash: 'transaction-hash',
    intentKind: 'payment',
    intentKey: '["payment","GDESTINATION","1.0000000"]',
    state: 'submitting',
    createdAt,
    updatedAt: createdAt,
  };
}

describe('InMemoryPendingSubmissionRepository', () => {
  it('blocks a matching unresolved intent and releases it after confirmation', () => {
    const repository = new InMemoryPendingSubmissionRepository();
    const pending = record();
    const checkedAt = new Date('2026-09-10T00:01:00.000Z');

    repository.create(pending);
    expect(repository.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toEqual(pending);

    repository.recordOutcome(pending, { status: 'confirmed', transactionHash: pending.transactionHash, ledger: 77 }, checkedAt);

    expect(repository.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toBeUndefined();
    expect(repository.get(pending.networkId, pending.transactionHash)).toMatchObject({
      state: 'confirmed',
      lastCheckedAt: checkedAt,
      ledger: 77,
    });
  });

  it('rejects a different transaction hash while the same economic intent is unresolved', () => {
    const repository = new InMemoryPendingSubmissionRepository();
    const first = record();
    repository.create(first);

    const replacement = {
      ...first,
      id: 'stellar-testnet:replacement-hash',
      transactionHash: 'replacement-hash',
    };
    expect(() => repository.create(replacement)).toThrow('pending-submission-intent-blocked');

    repository.recordOutcome(first, { status: 'confirmed', transactionHash: first.transactionHash, ledger: 77 }, createdAt);
    expect(() => repository.create(replacement)).not.toThrow();
  });

  it('rejects duplicate records and keeps unknown submissions blocking', () => {
    const repository = new InMemoryPendingSubmissionRepository();
    const pending = record();
    const checkedAt = new Date('2026-09-10T00:01:00.000Z');

    repository.create(pending);
    expect(() => repository.create(pending)).toThrow('pending-submission-already-exists');

    repository.recordOutcome(pending, { status: 'still-unknown', transactionHash: pending.transactionHash }, checkedAt);
    expect(repository.listUnresolved()).toEqual([
      expect.objectContaining({ state: 'uncertain', lastCheckedAt: checkedAt }),
    ]);
  });
});

it('isolates the same economic intent by network', () => {
  const repository = new InMemoryPendingSubmissionRepository();
  const testnet = record();
  const mainnet = {
    ...testnet,
    id: 'stellar-mainnet:transaction-hash',
    networkId: 'stellar-mainnet',
  };

  repository.create(testnet);
  expect(repository.findBlockingIntent('stellar-mainnet', testnet.accountId, testnet.intentKey)).toBeUndefined();

  repository.create(mainnet);
  expect(repository.listUnresolved('stellar-testnet')).toEqual([testnet]);
  expect(repository.listUnresolved('stellar-mainnet')).toEqual([mainnet]);
});

it('includes terminal records in account-scoped recovery history without leaking another account or intent', () => {
  const repository = new InMemoryPendingSubmissionRepository();
  const original = { ...record(), intentKind: 'path-payment' };
  repository.create(original);
  repository.recordOutcome(original, { status: 'confirmed', transactionHash: original.transactionHash, ledger: 42 }, createdAt);
  repository.create({
    ...record(),
    id: 'stellar-testnet:other',
    transactionHash: 'other',
    accountId: 'account-2',
    intentKind: 'path-payment',
  });
  expect(repository.listByAccount(original.networkId, original.accountId, 'path-payment')).toEqual([
    expect.objectContaining({ state: 'confirmed', ledger: 42 }),
  ]);
});

describe('atomic outcome binding', () => {
  const pending = record();
  const { transactionHash } = pending;
  const confirmed = { status: 'confirmed', transactionHash, ledger: 123 } as const;
  const rejected = { status: 'rejected', transactionHash, resultCode: 'tx_failed' } as const;

  it.each([confirmed, rejected])('keeps the first $status metadata on a duplicate report', outcome => {
    const repository = new InMemoryPendingSubmissionRepository();
    repository.create(pending);
    const first = repository.recordOutcome(pending, outcome, createdAt);
    const duplicate = { transactionHash, status: outcome.status };
    expect(repository.recordOutcome(pending, duplicate, new Date())).toEqual(first);
    expect(repository.get(pending.networkId, transactionHash)).toEqual(first);
    expect(repository.listUnresolved()).toEqual([]);
  });

  it('requires the exact original identity and cannot finalize another network or account', () => {
    const repository = new InMemoryPendingSubmissionRepository();
    const other = { ...pending, networkId: 'stellar-mainnet', id: 'stellar-mainnet:' + transactionHash };
    const second = { ...pending, id: 'stellar-testnet:other', accountId: 'account-2', transactionHash: 'other' };
    repository.create(pending);
    repository.create(other);
    repository.create(second);
    for (const wrong of [{ accountId: 'account-2' }, { sourceAddress: 'GOTHER' }, { networkId: other.networkId },
      { intentKey: 'another' }, { intentKind: 'another' }, { id: second.id }]) {
      expect(() => repository.recordOutcome({ ...pending, ...wrong }, confirmed, createdAt))
        .toThrow('pending-submission-identity-mismatch');
    }
    expect(() => repository.recordOutcome(pending, { ...confirmed, transactionHash: 'other' }, createdAt))
      .toThrow('transaction-reconciliation-hash-mismatch');
    expect(repository.get(pending.networkId, transactionHash)).toEqual(pending);
    repository.recordOutcome(pending, confirmed, createdAt);
    expect(repository.listUnresolved()).toEqual([other, second]);
    expect(repository.findBlockingIntent(other.networkId, other.accountId, other.intentKey)).toEqual(other);
    expect(repository.findBlockingIntent(second.networkId, second.accountId, second.intentKey)).toEqual(second);
  });
});
