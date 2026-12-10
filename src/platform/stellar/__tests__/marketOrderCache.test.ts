import { createMarkets } from '../../../capabilities/markets/createMarkets';
import { ORDER_CACHE_AGE_MS, orderCacheKey, type CachedOrders, type OrderCachePartition } from '../../../capabilities/markets/orderCache';
import { account, fixture, issuer, rawOffer } from './marketFixtures';

function setup() {
  const f = fixture();
  const partition = { networkId: account.networkId, accountId: account.id, accountAddress: account.address };
  const snapshots = new Map<string, unknown>();
  const cache = {
    read: (scope: OrderCachePartition) => snapshots.get(orderCacheKey(scope)),
    replace: jest.fn((scope: OrderCachePartition, value: CachedOrders) => snapshots.set(orderCacheKey(scope), value)),
  };
  const newProduct = () => createMarkets({ ...f.dependencies, orderCache: cache });
  return { ...f, partition, snapshots, cache, newProduct, product: newProduct() };
}

it('restores a full last-checked list and then replaces it with a verified empty list', async () => {
  const f = setup();
  const otherOffer = {
    ...rawOffer, id: '124',
    buying: { ...rawOffer.buying, asset_issuer: account.address },
  };
  f.read.mockResolvedValueOnce({ _embedded: { records: [rawOffer, otherOffer] } });
  const online = await f.product.list(account.id, 'orders');
  expect(f.cache.replace).not.toHaveBeenCalled();
  f.product.rememberVerifiedOrders(account.id, account.address, online.offers);
  const reopened = f.newProduct();
  const snapshot = reopened.readCachedOrders(account.id, account.address);
  expect(snapshot?.offers).toEqual(online.offers);
  expect(snapshot?.offers.map(offer => offer.buying)).toEqual([
    { kind: 'credit', code: 'usd', issuer },
    { kind: 'credit', code: 'usd', issuer: account.address },
  ]);
  expect(JSON.stringify(snapshot)).not.toContain('balance');

  f.read.mockRejectedValueOnce(new Error('offline'));
  await expect(reopened.list(account.id, 'orders')).rejects.toThrow('offline');
  expect(reopened.readCachedOrders(account.id, account.address)).toEqual(snapshot);

  f.read.mockResolvedValueOnce({ _embedded: { records: [] } });
  const empty = await reopened.list(account.id, 'orders');
  reopened.rememberVerifiedOrders(account.id, account.address, empty.offers);
  expect(f.newProduct().readCachedOrders(account.id, account.address)?.offers).toEqual([]);
});

it('rejects forged, copied and cross-instance cache writes and revalidates account ownership before a write', async () => {
  const f = setup();
  const live = await f.product.list(account.id, 'orders');
  f.product.rememberVerifiedOrders(account.id, account.address, [...live.offers]);
  f.newProduct().rememberVerifiedOrders(account.id, account.address, live.offers);
  expect(f.cache.replace).not.toHaveBeenCalled();
  f.repository.deleteAccount(account.id);
  f.product.rememberVerifiedOrders(account.id, account.address, live.offers);
  expect(f.cache.replace).not.toHaveBeenCalled();
  expect(f.product.readCachedOrders(account.id, account.address)).toBeUndefined();
});

it('never treats corrupt, wrong-owner, mismatched asset, expired or future snapshots as an empty list', async () => {
  const f = setup();
  const live = await f.product.list(account.id, 'orders');
  f.product.rememberVerifiedOrders(account.id, account.address, live.offers);
  expect(f.product.readCachedOrders(account.id, issuer)).toBeUndefined();
  expect(f.product.readCachedOrders('other-account', account.address)).toBeUndefined();
  const stored = f.product.readCachedOrders(account.id, account.address)!;
  f.clock.now += ORDER_CACHE_AGE_MS;
  expect(f.product.readCachedOrders(account.id, account.address)).toBeUndefined();
  f.clock.now = stored.savedAt - 1;
  expect(f.product.readCachedOrders(account.id, account.address)).toBeUndefined();
  f.clock.now = stored.savedAt;
  const open = stored.offers[0];
  for (const bad of [null, { ...stored, offers: {} }, { ...stored, offers: [open, open] },
    { ...stored, offers: [{ ...open, seller: issuer }] },
    { ...stored, offers: [{ ...open, buying: open.selling }] },
    { ...stored, offers: [{ ...open, amount: '1.00000001' }] },
    { ...stored, offers: [{ ...open, price: { n: 0, d: 1 } }] }]) {
    f.snapshots.set(orderCacheKey(f.partition), bad);
    expect(f.product.readCachedOrders(account.id, account.address)).toBeUndefined();
  }
});
