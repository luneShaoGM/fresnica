import type { NetworkId } from '../network/networkPreferences';
import { assetKey } from '../stellar/classicAmounts';
import type { StellarPaymentAsset } from '../stellar/types';

export type FavoriteAssetKeys = Readonly<Partial<Record<NetworkId, readonly string[]>>>;
const networks = ['stellar-mainnet', 'stellar-testnet'] as const;
const empty: readonly string[] = Object.freeze([]);
export type AccountFavoriteAssetKeys = Readonly<Record<string, FavoriteAssetKeys>>;
const maxPerNetwork = 500;
const issuedAssetKey = /^[A-Za-z0-9]{1,12}:G[A-Z2-7]{55}$/;
const validKey = (value: unknown): value is string =>
  typeof value === 'string' && (value === 'XLM' || issuedAssetKey.test(value));

function recognizedNetwork(value: string): value is NetworkId {
  return value === 'stellar-mainnet' || value === 'stellar-testnet';
}

/** Keep malformed optional favorites from invalidating unrelated wallet settings. */
export function validateFavoriteAssetKeys(raw: unknown): FavoriteAssetKeys | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const rows = raw as Record<string, unknown>;
  const favorites: Partial<Record<NetworkId, readonly string[]>> = {};
  for (const network of networks) {
    const values = rows[network];
    if (!Array.isArray(values)) continue;
    const keys = new Set<string>();
    for (const value of values) {
      if (validKey(value)) keys.add(value);
      if (keys.size >= maxPerNetwork) break;
    }
    if (keys.size) favorites[network] = Object.freeze([...keys]);
  }
  return Object.keys(favorites).length ? Object.freeze(favorites) : undefined;
}

// The original preference was shared per network. There is no historical owner to migrate it to.
export function validateAccountFavoriteAssetKeys(raw: unknown): AccountFavoriteAssetKeys | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const result: Record<string, FavoriteAssetKeys> = Object.create(null);
  for (const [accountId, networksForAccount] of Object.entries(raw)) {
    if (!accountId.trim()) continue;
    const valid = validateFavoriteAssetKeys(networksForAccount);
    if (valid) result[accountId] = valid;
  }
  return Object.keys(result).length ? Object.freeze(result) : undefined;
}

export function favoriteAssetKeysForAccount(
  favorites: AccountFavoriteAssetKeys | undefined,
  accountId: string | undefined,
  networkId: string,
): readonly string[] {
  if (!accountId || !favorites || !Object.prototype.hasOwnProperty.call(favorites, accountId) || !recognizedNetwork(networkId))
    return empty;
  return favorites[accountId]?.[networkId] ?? empty;
}

export function toggleFavoriteAsset(
  favorites: AccountFavoriteAssetKeys | undefined,
  accountId: string,
  networkId: string,
  asset: StellarPaymentAsset,
): AccountFavoriteAssetKeys {
  const key = assetKey(asset);
  if (!accountId.trim() || !recognizedNetwork(networkId) || !validKey(key)) throw new Error('invalid-asset-favorite');
  const current = favoriteAssetKeysForAccount(favorites, accountId, networkId);
  if (!current.includes(key) && current.length >= maxPerNetwork) throw new Error('asset-favorite-limit');
  return {
    ...favorites,
    [accountId]: {
      ...(favorites && Object.prototype.hasOwnProperty.call(favorites, accountId) ? favorites[accountId] : undefined),
      [networkId]: current.includes(key) ? current.filter(value => value !== key) : [...current, key],
    },
  };
}
