import { activityLocalSubmission, isLocalSubmissionId, localActivityStatus, projectActivitySubmissions } from '../activityLocalSubmission';
import type { AccountRecord } from '@capabilities/account/types';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import type { HistoryEntry } from '@capabilities/history/types';

const address = 'G' + 'A'.repeat(55);
const receiver = 'G' + 'B'.repeat(55);
const hash = 'a'.repeat(64);
const networkId = 'stellar-testnet';
const account = { id: 'test-account', address, networkId } as AccountRecord;
const createdAt = new Date('2026-12-28T03:00:00Z');
const record: PendingSubmissionRecord = {
  id: networkId + ':' + hash, networkId, accountId: account.id, sourceAddress: address,
  transactionHash: hash, intentKind: 'payment', intentKey: JSON.stringify(['payment', 'payment', receiver, 'native', '100.0', 'memo:none', '']),
  state: 'uncertain', createdAt, updatedAt: createdAt,
};
it('projects a check-only local receipt with reviewed intent and a non-chain ID', () => {
  const local = activityLocalSubmission(account, record)!;
  expect(isLocalSubmissionId(local.entry.id)).toBe(true);
  expect(local.entry.successful).toBeUndefined();
  expect(local.payment).toEqual({ destination: receiver, asset: { kind: 'native', code: 'XLM' }, amount: '100.0' });
  expect(localActivityStatus(local)).toBe('unconfirmed');
  expect(projectActivitySubmissions(account, [record], []).entries).toEqual([local.entry]);
});
it.each([
  { accountId: 'different' }, { networkId: 'stellar-mainnet' }, { sourceAddress: receiver }, { id: 'other' }, { transactionHash: 'bad' },
])('does not publish a foreign or inconsistent receipt: %o', patch => {
  expect(projectActivitySubmissions(account, [{ ...record, ...patch }], []).entries).toEqual([]);
});
it('does not claim intent amounts when the journal is malformed', () => {
  const local = activityLocalSubmission(account, { ...record, intentKey: 'bad' });
  expect(local?.payment).toBeUndefined();
  expect(local?.entry.transactionHash).toBe(hash);
});
it('updates to terminal local status and deduplicates only the local summary on indexed evidence', () => {
  const confirmed = { ...record, state: 'confirmed' as const, ledger: 42 };
  expect(localActivityStatus(activityLocalSubmission(account, confirmed)!)).toBe('successful');
  const unknown: HistoryEntry = { id: 'operation-a', pagingToken: '2', transactionHash: hash,
    kind: 'unsupported', reason: 'operation-shape', occurredAt: createdAt.toISOString(), sourceAccount: address, operationType: 'payment' };
  expect(projectActivitySubmissions(account, [record], [unknown]).local.size).toBe(1);
  const a = { ...unknown, successful: true };
  const b = { ...a, id: 'operation-b', pagingToken: '1' };
  const merged = projectActivitySubmissions(account, [confirmed], [a, b]);
  expect(merged.local.size).toBe(0);
  expect(merged.entries).toEqual([a, b]);
});

it('retains original memo in a reviewed local intent without assigning a contact identity', () => {
  const withMemo = { ...record, intentKey: JSON.stringify(['payment','payment',receiver,'native','100','memo:id','42']) };
  expect(activityLocalSubmission(account, withMemo)?.payment?.memo).toEqual({ type: 'id', value: '42' });
});
