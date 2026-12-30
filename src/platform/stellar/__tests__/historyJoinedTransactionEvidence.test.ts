import { StrKey } from '@stellar/stellar-sdk/axios';
import { historyJoinedTransactionEvidence } from '../historyJoinedTransactionEvidence';
import { mapHistoryOperationRecord } from '../StellarSdkGateway';
import { createHorizonPublicReadGateway } from '../HorizonPublicReadGateway';
import type { HorizonOperationLike } from '../types';
import { mapHistoryEntry } from '../../../capabilities/history/loadHistoryPage';
import { normalizeHistoryCacheSnapshot } from '../../../capabilities/history/HistoryCacheRepository';

const hash = 'a'.repeat(64), innerHash = 'b'.repeat(64);
const source = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const recipient = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2));
const payer = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));
const tx = { hash, successful: true, ledger: 120, operation_count: 1, source_account: source,
  fee_account: source, fee_charged: '100', max_fee: '9999999', memo_type: 'none' };
const operation = (transaction: unknown = tx, overrides: Partial<HorizonOperationLike> = {}): HorizonOperationLike => ({
  id: 'operation-id', paging_token: 'operation-id', type: 'payment', type_i: 1,
  created_at: '2026-12-29T05:00:00Z', transaction_hash: hash, transaction_successful: true,
  source_account: source, from: source, to: recipient, asset_type: 'native', amount: '1.0', transaction_attr: transaction,
  ...overrides,
} as HorizonOperationLike);

it('keeps the actual fee, explicit payer and ledger for the entire hash, not operation cost or max_fee', () => {
  const projected = historyJoinedTransactionEvidence(operation());
  expect(projected).toEqual({ hash, successful: true, ledger: 120, operationCount: 1, fee: { chargedStroops: '100', payer: source } });
  expect(historyJoinedTransactionEvidence(operation({ ...tx, fee_charged: 100, operation_count: 4 })))
    .toMatchObject({ operationCount: 4, fee: { chargedStroops: '100' } });
  // Operation source differs from top-level transaction source. Never infer fee
  // payer from the operation or assign the charge to the viewed recipient.
  expect(historyJoinedTransactionEvidence(operation(tx, { source_account: recipient }))?.fee?.payer).toBe(source);
  expect(historyJoinedTransactionEvidence(operation({ ...tx, fee_account: undefined }))?.fee).toEqual({ chargedStroops: '100' });
});
it('preserves only proven outer fee-bump charge and payer; never inner zero or bid', () => {
  const outer = { ...tx, inner_transaction: { hash: innerHash, max_fee: '100' }, fee_account: payer, fee_charged: '250', max_fee: '500' };
  expect(historyJoinedTransactionEvidence(operation(outer))?.fee).toEqual({ chargedStroops: '250', payer, innerTransactionHash: innerHash });
  expect(historyJoinedTransactionEvidence(operation({ ...outer, fee_account: undefined }))?.fee).toEqual({ chargedStroops: '250', innerTransactionHash: innerHash });
  const innerView = { ...tx, fee_account: payer, fee_charged: '0', fee_bump_transaction: { hash: innerHash, max_fee: '500' } };
  expect(historyJoinedTransactionEvidence(operation(innerView))?.fee).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...outer, inner_transaction: { hash } }))?.fee).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, fee_account: payer }))?.fee).toBeUndefined();
});
it.each([undefined, null, 'not-fee', '-1', '1.25', '9223372036854775808', Number.MAX_SAFE_INTEGER + 1])('does not turn malformed/unsafe fee %p into zero or a rounded amount', fee => {
  expect(historyJoinedTransactionEvidence(operation({ ...tx, fee_charged: fee }))?.fee).toBeUndefined();
});
it('preserves the exact full 64-bit positive stroop string, never through Number', () => {
  expect(historyJoinedTransactionEvidence(operation({ ...tx, fee_charged: '9223372036854775807' }))?.fee?.chargedStroops)
    .toBe('9223372036854775807');
});
it('binds evidence to the exact joined hash and matching transaction status', () => {
  expect(historyJoinedTransactionEvidence(operation(undefined, { transaction_hash: innerHash }))).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, successful: false }))).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, hash: 'fake' }, { transaction_hash: 'fake' }))).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, ledger: undefined }))?.fee).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, ledger: 120, ledger_attr: 121 }))?.fee).toBeUndefined();
  expect(historyJoinedTransactionEvidence(operation({ ...tx, ledger: () => undefined, ledger_attr: 120 }))?.fee?.chargedStroops).toBe('100');
});
it('keeps actual included failed-transaction evidence without ledger movement or actionable recipient memo', () => {
  const failedRecord = mapHistoryOperationRecord(operation({ ...tx, successful: false, memo_type: 'id', memo: '7' }, { transaction_successful: false }));
  const entry = mapHistoryEntry(failedRecord, source);
  expect(entry).toMatchObject({ kind: 'failed', successful: false, transactionEvidence: { ledger: 120,
    fee: { chargedStroops: '100', payer: source }, memo: { type: 'id', value: '7' } } });
  expect(entry).not.toHaveProperty('amount');
  expect(entry).not.toHaveProperty('recipientMemo');
  const snapshot = normalizeHistoryCacheSnapshot({ schemaVersion: 1, lastSuccessfulHorizonUpdateAt: new Date(),
    entries: [entry], details: [{ operationId: entry.id, entry }] }, { networkId: 'stellar-testnet', accountAddress: source });
  expect(snapshot.entries[0]).toEqual(entry);
  expect(snapshot.details[0].entry).toEqual(entry);
});
it('keeps non-payment transaction memo only as display-level metadata', () => {
  const record = mapHistoryOperationRecord(operation({ ...tx, memo_type: 'text', memo: 'reference' }, { type: 'manage_data', name: 'test' }));
  const entry = mapHistoryEntry(record, source);
  expect(entry.transactionEvidence?.memo).toEqual({ type: 'text', value: 'reference' });
  expect(entry.recipientMemo).toBeUndefined();
});
it('uses exactly the existing joined list/detail HTTP requests; no fee per-operation network fanout', async () => {
  const first = operation({ ...tx, operation_count: 2 }), second = operation({ ...tx, operation_count: 2 }, { id: 'second', paging_token: 'second' });
  const http = jest.fn().mockResolvedValueOnce({ ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ _embedded: { records: [first, second] } }) })
    .mockResolvedValueOnce({ ok: true, status: 200, headers: { get: () => null }, json: async () => second });
  const gateway = createHorizonPublicReadGateway(http);
  const signal = new AbortController().signal;
  const page = await gateway.loadAccountOperations('https://node.test', { address: source, limit: 2 }, signal);
  expect(page).toMatchObject({ status: 'active', records: [
    { transactionEvidence: { fee: { chargedStroops: '100' } } },
    { transactionEvidence: { operationCount: 2, fee: { chargedStroops: '100' } } },
  ] });
  const detail = await gateway.loadOperation('https://node.test', { operationId: 'second', accountAddress: source }, signal);
  expect(detail).toMatchObject({ status: 'found', record: { transactionEvidence: { fee: { chargedStroops: '100' } } } });
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    `https://node.test/accounts/${source}/operations?include_failed=true&join=transactions&order=desc&limit=2`,
    'https://node.test/operations/second?join=transactions',
  ]);
});
