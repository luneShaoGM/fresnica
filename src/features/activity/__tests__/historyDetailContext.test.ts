import { historyDetailContext } from '../historyDetailContext';
import { historyCases } from './historyCases';
import { createLocalization } from '../../../locale/localization';
import type { HistoryEntry } from '@capabilities/history/types';

const { t, formatNumber } = createLocalization('en');
const data = historyCases();
const receipt = data.find(item => item.name === 'received-usdc')!.entry;
const details = (entry: HistoryEntry) => historyDetailContext({ entry, networkId: 'stellar-testnet', time: '2026-12-29 12:00', t, formatNumber });
it('uses one fixed fee row and omits only a proven duplicate payer while keeping exact values', () => {
  expect(details(receipt).context.map(row => row.label)).toEqual(['Transaction fee', 'Network']);
  expect(details(receipt).context[0]).toEqual({ kind: 'value', label: 'Transaction fee', value: '0.00001 XLM' });
  expect(details(receipt).ledger).toBe(receipt.transactionEvidence?.ledger);
});
it.each([
  ['ordinary', 1, undefined],
  ['multi-operation', 3, undefined],
  ['unknown count', undefined, undefined],
  ['fee-bump', 2, 'a'.repeat(64)],
] as const)('compares the exact payer to each operation source for %s', (_, operationCount, innerTransactionHash) => {
  const evidence = receipt.transactionEvidence!;
  const fee = { ...evidence.fee!, innerTransactionHash };
  const entry = { ...receipt, transactionEvidence: { ...evidence, operationCount, fee } };
  expect(details(entry).context.map(row => row.label)).toEqual(['Transaction fee', 'Network']);
  const other = { ...entry, sourceAccount: 'G' + 'D'.repeat(55) };
  expect(details(other).context.map(row => row.label)).toEqual(['Transaction fee', 'Fee payer', 'Network']);
  expect(details(other).context[1]).toMatchObject({ kind: 'account', address: fee.payer });
});
it('never guesses a missing payer from the visible accounts', () => {
  const evidence = receipt.transactionEvidence!;
  const entry = { ...receipt, transactionEvidence: { ...evidence, fee: { chargedStroops: '100' } } };
  expect(details(entry).context.map(row => row.label)).toEqual(['Transaction fee', 'Network']);
});
it('shows unavailable for absent or invalid indexed fees and unconfirmed for journal submissions; no fake zero', () => {
  const old = { ...receipt, transactionEvidence: undefined };
  expect(details(old).context[0]).toMatchObject({ value: 'Unavailable' });
  const conflict = { ...receipt, transactionEvidence: { ...receipt.transactionEvidence!, hash: 'f'.repeat(64) } };
  expect(details(conflict).context[0]).toMatchObject({ value: 'Unavailable' });
  const local = data.find(item => item.name === 'pending-swap')!.localSwap!;
  expect(historyDetailContext({ entry: local.entry, local, networkId: 'stellar-testnet', time: 'T', t, formatNumber }).context[0]).toMatchObject({ value: 'Unconfirmed' });
});
