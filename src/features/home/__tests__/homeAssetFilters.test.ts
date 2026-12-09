import type { BalanceLine } from '@capabilities/balance/types';
import { defaultHomeAssetFilters, filterHomeAssetBalances } from '../homeAssetFilters';

const xlm: BalanceLine = { asset: { kind: 'native', code: 'XLM' }, balance: '0.0000000' };
const credit = (code: string, issuer: string, balance: string): BalanceLine => ({
  asset: { kind: 'credit', code, issuer },
  balance,
});
const dust = credit('ZEN', 'GA', '0.0000001');
const zero = credit('USD', 'GB', '0');
const usd = credit('USD', 'GC', '3');
const unknown = credit('ABC', 'GD', '—');
const balances = [xlm, dust, zero, usd, unknown];

it('keeps the original default list and does not mutate its order', () => {
  expect(filterHomeAssetBalances(balances, defaultHomeAssetFilters, [])).toBe(balances);
  expect(balances).toEqual([xlm, dust, zero, usd, unknown]);
});

it('keeps pinned XLM while hiding only known zero issued balances', () => {
  expect(filterHomeAssetBalances(balances, {...defaultHomeAssetFilters, hideZero: true}, []))
    .toEqual([xlm, dust, usd, unknown]);
});

it('combines both filters and matches favorites by exact asset identity, not ticker', () => {
  const filters = {...defaultHomeAssetFilters, starredOnly: true, hideZero: true};
  expect(filterHomeAssetBalances(balances, filters, ['USD:GB', 'ZEN:GA'])).toEqual([xlm, dust]);
  expect(filterHomeAssetBalances(balances, filters, ['USD:GC'])).toEqual([xlm, usd]);
  expect(filterHomeAssetBalances(balances, filters, [])).toEqual([xlm]);
});
