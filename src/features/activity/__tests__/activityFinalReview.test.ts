import { activityAddressLabels } from '../activityRowPresentation';
import { clearActivityQuantityAmount, incompleteActivityQuantityAmount, matchesActivityQuantity } from '../activityQuantityFilter';
import { matchesActivitySearch } from '../activityList';
import { createLocalization } from '../../../locale/localization';
import type { HistoryEntry } from '@capabilities/history/types';

const a = 'GABC' + 'A'.repeat(48) + 'WXYZ';
const b = 'GABC' + 'B'.repeat(48) + 'WXYZ';
const c = 'GDEF' + 'B'.repeat(48) + 'WXYZ';
const { t, formatNumber } = createLocalization('en');
function payment(counterparty: string): HistoryEntry {
  return { kind: 'payment', successful: true, sourceAccount: 'test', direction: 'incoming',
    amount: '200', id: 'operation', pagingToken: '1', transactionHash: 'test', occurredAt: '2026-12-28T03:00:00Z',
    operationType: 'payment', asset: { kind: 'native', code: 'XLM' }, counterparty, participants: [{ role: 'sender', identity: counterparty }, { role: 'recipient', identity: 'test' }] };
}
it('only expands collision labels; full and displayed forms remain searchable', () => {
  const map = activityAddressLabels([a, b, c]);
  expect(map.get(a)).not.toBe(map.get(b));
  expect(map.get(c)).toBe('GDEF...WXYZ');
  const names = Object.assign(new Map<string, string>(), { addressLabel: (value: string) => map.get(value) ?? value });
  expect(matchesActivitySearch(payment(a), map.get(a)!, t, formatNumber, names)).toBe(true);
  expect(matchesActivitySearch(payment(b), map.get(a)!, t, formatNumber, names)).toBe(false);
  expect(matchesActivitySearch(payment(a), a, t, formatNumber, names)).toBe(true);
});
it('detects incomplete amount drafts and clears both parts of an applied condition', () => {
  expect(incompleteActivityQuantityAmount({ amount: '100' })).toBe(true);
  expect(incompleteActivityQuantityAmount({ comparison: 'at-most' })).toBe(true);
  const paired = { direction: 'incoming' as const, comparison: 'at-most' as const, amount: '100' };
  expect(incompleteActivityQuantityAmount(paired)).toBe(false);
  expect(matchesActivityQuantity(payment(a), paired)).toBe(false);
  expect(clearActivityQuantityAmount(paired)).toEqual({ direction: 'incoming' });
});
