import { assetKey, stroops } from '../stellar/classicAmounts';
import type { Asset, Offer } from './types';

export type OrderCachePartition = Readonly<{
  networkId: string;
  accountId: string;
  accountAddress: string;
}>;
export type CachedOrders = Readonly<{ savedAt: number; offers: readonly Offer[] }>;
export interface OrderCache {
  read(partition: OrderCachePartition): unknown;
  replace(partition: OrderCachePartition, snapshot: CachedOrders): void;
}

export const ORDER_CACHE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ORDER_COUNT = 4000; // The live Horizon adapter has a 20 × 200 page budget.

export function orderCacheKey(partition: OrderCachePartition): string {
  return JSON.stringify([partition.networkId, partition.accountId, partition.accountAddress]);
}

export function isCurrentOrderCache(savedAt: number, now: number): boolean {
  return Number.isSafeInteger(savedAt) && savedAt >= 0 && now >= savedAt && now - savedAt < ORDER_CACHE_AGE_MS;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asset(value: unknown): Asset | undefined {
  const data = record(value);
  if (data?.kind === 'native') return { kind: 'native' };
  if (data?.kind === 'credit' && typeof data.code === 'string' && typeof data.issuer === 'string')
    return { kind: 'credit', code: data.code, issuer: data.issuer };
  return undefined;
}

function pricePart(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

/** Validate the whole list, projecting only public fields. Never display a partial snapshot as complete. */
export function parseCachedOrders(
  value: unknown,
  partition: OrderCachePartition,
  now: number,
  validAsset: (candidate: Asset) => boolean,
): CachedOrders | undefined {
  const data = record(value);
  if (!data || typeof data.savedAt !== 'number' || !isCurrentOrderCache(data.savedAt, now) ||
    !Array.isArray(data.offers) || data.offers.length > MAX_ORDER_COUNT)
    return undefined;
  const offers: Offer[] = [];
  const seen = new Set<string>();
  for (const candidate of data.offers) {
    const row = record(candidate);
    const selling = asset(row?.selling), buying = asset(row?.buying);
    const price = record(row?.price);
    if (!row || typeof row.id !== 'string' || !/^[1-9]\d{0,18}$/.test(row.id) || seen.has(row.id) ||
      row.seller !== partition.accountAddress || !selling || !buying || !validAsset(selling) ||
      !validAsset(buying) || assetKey(selling) === assetKey(buying) || typeof row.amount !== 'string' ||
      !price || !pricePart(price.n) || !pricePart(price.d))
      return undefined;
    try {
      if (stroops(row.amount) <= 0n) return undefined;
    } catch {
      return undefined;
    }
    seen.add(row.id);
    offers.push({
      id: row.id, seller: partition.accountAddress, selling, buying, amount: row.amount,
      price: { n: price.n, d: price.d },
    });
  }
  return { savedAt: data.savedAt, offers };
}
