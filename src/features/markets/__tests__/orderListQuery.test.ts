import type { Asset, Offer } from '@capabilities/markets/types';
import { assetKey } from '@capabilities/stellar/classicAmounts';
import { filterOpenOrders, openOrderAssets } from '../orderListQuery';

const native = { kind: 'native' } as const;
const usdA = { kind: 'credit', code: 'USDC', issuer: 'GONE' } as const;
const usdB = { ...usdA, issuer: 'GTWO' } as const;
const issuedXlm = { ...usdB, code: 'XLM' } as const;
const order = (id: string, selling: Asset, buying: Asset): Offer => ({
  id, selling, buying, seller: 'account', amount: '1', price: { n: 1, d: 1 },
});
const orders = [order('123', native, usdA), order('456', usdB, issuedXlm), order('789', usdA, native)];

it('searches by pair, issuer, code or ID and intersects with either side of an exact asset identity', () => {
  const ids = (text: string, asset?: Asset) => filterOpenOrders(orders, { text, asset }).map(item => item.id);
  expect(ids('xlm / usdc', native)).toEqual(['123', '789']);
  expect(ids('usdc → xlm', issuedXlm)).toEqual(['456']);
  expect(ids('gone')).toEqual(['123', '789']);
  expect(ids('usdc:gtwo')).toEqual(['456']);
  expect(ids('goNe 123')).toEqual(['123']);
  expect(ids('123', usdB)).toEqual([]);
  expect(ids('123', usdA)).toEqual(['123']);
  expect(ids('456', native)).toEqual([]);
  expect(ids('↕')).toEqual([]);
  expect(filterOpenOrders(orders, { text: ' ' })).toBe(orders);
});

it('matches each pair term on a separate leg, respecting arrow direction but not slash order', () => {
  const combined = { kind: 'credit', code: 'USDCXLM', issuer: 'GCOMBINED' } as const;
  const eur = { kind: 'credit', code: 'EUR', issuer: 'GEURO' } as const;
  const candidates = [...orders, order('900', combined, eur)];
  const ids = (text: string) => filterOpenOrders(candidates, { text }).map(item => item.id);

  expect(ids('XLM → USDC')).toEqual(['123']);
  expect(ids('XLM -> USDC:GONE')).toEqual(['123']);
  expect(ids('USDC → XLM')).toEqual(['456', '789']);
  expect(ids('XLM / USDC')).toEqual(['123', '456', '789']);
  expect(ids('EUR / USDCXLM')).toEqual(['900']);
  expect(ids('GONE → 123')).toEqual([]);
  expect(ids('USDCXLM')).toEqual(['900']);
  expect(ids('GCOMBINED')).toEqual(['900']);
  expect(ids('900')).toEqual(['900']);
});

it('deduplicates by full identity without conflating issued XLM and remembers a selected asset after refresh', () => {
  expect(openOrderAssets(orders).map(assetKey)).toEqual(['XLM', 'USDC:GONE', 'USDC:GTWO', 'XLM:GTWO']);
  expect(openOrderAssets([orders[0]], usdB).map(assetKey)).toEqual(['XLM', 'USDC:GONE', 'USDC:GTWO']);
  expect(openOrderAssets([], native)).toEqual([native]);
});
