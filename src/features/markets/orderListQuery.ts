import type { Asset, Offer } from '@capabilities/markets/types';
import { assetKey } from '@capabilities/stellar/classicAmounts';

export type OrderListQuery = Readonly<{ text: string; asset?: Asset }>;
export const emptyOrderQuery: OrderListQuery = { text: '' };
export const orderAssetCode = (asset: Asset) => asset.kind === 'native' ? 'XLM' : asset.code;

/** Both sides of an open offer are searchable. Filter identity never relies on a displayed ticker. */
export function filterOpenOrders(offers: readonly Offer[], { text, asset }: OrderListQuery): readonly Offer[] {
  const normalized = text.trim().toLowerCase();
  if (!asset && !normalized) return offers;
  const tokens = normalized.split(/(?:\s+|\/|→|->)+/u).filter(Boolean);
  const key = asset && assetKey(asset);
  return offers.filter(offer => {
    const selling = assetKey(offer.selling);
    const buying = assetKey(offer.buying);
    if (key && selling !== key && buying !== key) return false;
    const fields = [offer.id, selling.toLowerCase(), buying.toLowerCase()];
    return !normalized || (tokens.length > 0 && tokens.every(term => fields.some(field => field.includes(term))));
  });
}

export function openOrderAssets(offers: readonly Offer[], selected?: Asset): Asset[] {
  const assets = new Map<string, Asset>();
  for (const { selling, buying } of offers) {
    assets.set(assetKey(selling), selling);
    assets.set(assetKey(buying), buying);
  }
  // A refresh may remove the last matching order. Keep the filter visible and removable.
  if (selected) assets.set(assetKey(selected), selected);
  return [...assets.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'native' ? -1 : 1;
    const left = assetKey(a), right = assetKey(b);
    return left < right ? -1 : left > right ? 1 : 0;
  });
}
