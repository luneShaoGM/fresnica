import { InMemoryHistoryCacheRepository } from '../../persistence/memory/InMemoryHistoryCacheRepository';
import { cacheHistoryOnlineEntriesBestEffort, cacheHistoryReadyDetailBestEffort } from '../../../capabilities/history/HistoryCacheHydration';
import { Asset, StrKey, xdr } from '@stellar/stellar-sdk/axios';
import { createHorizonPublicReadGateway } from '../HorizonPublicReadGateway';
import { loadHistoryPage } from '../../../capabilities/history/loadHistoryPage';
import { loadHistoryOperationDetails } from '../../../capabilities/history/loadHistoryOperationDetails';
import { activityRowPresentation } from '../../../features/activity/activityRowPresentation';
import { createLocalization } from '../../../locale/localization';
import { account, address, issuer } from './marketFixtures';

const native = Asset.native().toXDRObject();
const usd = new Asset('USD', issuer).toXDRObject();
const key = (id: string) => xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(id));
const unit = 10000000n;
const hash = 'a'.repeat(64);
const tx = 4294967296n + 4096n;
const id = String(tx + 1n);
const op = (sold: bigint, received: bigint, rest: bigint, buy = false, passive = false,
  fills: readonly (readonly [bigint, bigint])[] = sold ? [[sold, received]] : []) => {
  const claims = fills.map(([debit, credit], index) => xdr.ClaimAtom.claimAtomTypeOrderBook(new xdr.ClaimOfferAtom({
    sellerId: key(issuer), offerId: 10n + BigInt(index), assetSold: usd, amountSold: credit * unit,
    assetBought: native, amountBought: debit * unit,
  })));
  const offer = rest ? xdr.ManageOfferSuccessResultOffer.manageOfferCreated(new xdr.OfferEntry({
    sellerId: key(address), offerId: 8n, selling: native, buying: usd, amount: rest * unit,
    price: new xdr.Price({ n: 1, d: 2 }), flags: 0, ext: xdr.OfferEntryExt.v0(),
  })) : xdr.ManageOfferSuccessResultOffer.manageOfferDeleted();
  const success = new xdr.ManageOfferSuccessResult({ offersClaimed: claims, offer });
  const arm = buy ? xdr.OperationResultTr.manageBuyOffer(xdr.ManageBuyOfferResult.manageBuyOfferSuccess(success))
    : passive ? xdr.OperationResultTr.createPassiveSellOffer(xdr.ManageSellOfferResult.manageSellOfferSuccess(success))
    : xdr.OperationResultTr.manageSellOffer(xdr.ManageSellOfferResult.manageSellOfferSuccess(success));
  const result = new xdr.TransactionResult({ feeCharged: 100n,
    result: xdr.TransactionResultResult.txSuccess([xdr.OperationResult.opInner(arm)]),
    ext: xdr.TransactionResultExt.v0() }).toXDR('base64');
  return { id, paging_token: id, created_at: '2026-12-01T00:00:00Z', source_account: address,
    transaction_successful: true, type: buy ? 'manage_buy_offer' : passive ? 'create_passive_sell_offer' : 'manage_sell_offer', transaction_hash: hash,
    amount: buy ? '50' : '100', offer_id: '0', selling_asset_type: 'native', buying_asset_type: 'credit_alphanum4',
    buying_asset_code: 'USD', buying_asset_issuer: issuer, price_r: buy ? { n: 2, d: 1 } : { n: 1, d: 2 },
    transaction: { hash, successful: true, operation_count: 1, ledger: 1, paging_token: String(tx), result_xdr: result } };
};
const live = (amount: string) => ({ id: '8', seller: address, amount, price_r: { n: 1, d: 2 },
  selling: { asset_type: 'native' }, buying: { asset_type: 'credit_alphanum4', asset_code: 'USD', asset_issuer: issuer } });
const trade = (sold: string, received: string, offset = 2n) => ({
  id: String(tx + offset) + '-0', paging_token: String(tx + offset) + '-0',
  base_account: address, base_offer_id: '8', base_amount: sold, base_asset_type: 'native',
  counter_asset_type: 'credit_alphanum4', counter_asset_code: 'USD', counter_asset_issuer: issuer, counter_amount: received,
});
const change = (amount: string) => ({ id: String(tx + 3n), type: 'manage_sell_offer', source_account: address,
  transaction_successful: true, offer_id: '8', amount });
async function lookup(operation: ReturnType<typeof op>, offers: unknown[] = [], trades: unknown[] = [],
  changes: unknown[] = [], offline = false) {
  const http = jest.fn(async (url: string) => {
    const cursor = url.split('&cursor=')[1];
    const start = cursor ? trades.findIndex(item => (item as { id: string }).id === cursor) + 1 : 0;
    const records = url.includes('join=') ? [operation] : url.includes('/trades?') ? trades.slice(start, start + 200)
      : url.includes('/offers?') ? offers : changes;
    if (offline && !url.includes('join=')) throw Error('offline');
    return { ok: true, status: 200, json: async () => url.includes('/operations/') ? operation : { _embedded: { records } } };
  });
  const api = createHorizonPublicReadGateway(http as unknown as typeof fetch);
  const signal = new AbortController().signal;
  const deps = { networkId: account.networkId, gateway: {
    loadAccountOperations: (input: Parameters<typeof api.loadAccountOperations>[1]) => api.loadAccountOperations('https://node.test', input, signal),
    loadOperation: (input: Parameters<typeof api.loadOperation>[1]) => api.loadOperation('https://node.test', input, signal),
  } };
  const page = await loadHistoryPage(deps, account);
  const detail = await loadHistoryOperationDetails(deps, account, operation.id);
  if (page.status !== 'active' || detail.status !== 'ready' || detail.entry.kind !== 'offer') throw Error('offer missing');
  expect(page.entries[0]).toEqual({ ...detail.entry, ...(detail.entry.offerCheck ?
    { offerCheck: { data: detail.entry.offerCheck.data, checkedAt: expect.any(Number) } } : {}) });
  const { t, formatNumber } = createLocalization('en');
  const row = activityRowPresentation(detail.entry, t, formatNumber);
  return { order: detail.entry.order, row, http, deps, page };
}

it('confirms immediate execution for both constrained sides and uses actual proceeds', async () => {
  const sell = await lookup(op(100n, 60n, 0n));
  expect(sell.order?.status).toBe('filled');
  expect(sell.row.reserveMoney?.map(m => m.amount)).toEqual(['−100', '+60']);
  expect(sell.http).toHaveBeenCalledTimes(2);
  expect((await lookup(op(90n, 50n, 0n, true))).order?.status).toBe('filled');
});
it('reads assigned ID from the result and verifies live selling balance', async () => {
  expect((await lookup(op(0n, 0n, 100n), [live('100')])).order)
    .toEqual({ id: '8', status: 'open', remainingSelling: '100.0000000' });
  const partial = await lookup(op(20n, 10n, 80n), [live('50')], [trade('30','15'), trade('20','10',1n)]);
  expect(partial.order).toEqual({ id: '8', status: 'partial', sold: '50.0000000', received: '25.0000000', remainingSelling: '50.0000000' });
  expect((await lookup(op(20n,10n,80n), [], [trade('80','40')])).order?.status).toBe('filled');
});
it.each([['0','cancelled'],['10','replaced']])('stops at the next change %s', async (quantity, status) => {
  const result = await lookup(op(0n,0n,100n), [], [trade('40','20',4n),trade('20','10')], [change(quantity)]);
  expect(result.order).toMatchObject({ status, sold: '20.0000000', received: '10.0000000' });
});
it('does not invent fills for missing, inconsistent, duplicated or failed reads', async () => {
  const original = op(0n,0n,100n);
  for (const result of [
    await lookup(original), await lookup(original,[live('80')]),
    await lookup(original,[],[trade('50','25'),trade('50','25')]),
    await lookup(original,[],[{ ...trade('100','50'), counter_asset_issuer: address }]),
    await lookup(original,[],[],[],true), await lookup(original,[{ ...live('100'),seller:issuer }]),
  ]) {
    expect(result.order?.status).toBe('unknown');
    expect(result.row.reserveMoney).toBeUndefined();
  }
  expect((await lookup({ ...original, transaction_hash: 'b'.repeat(64) })).order).toBeUndefined();
  expect((await lookup({ ...original, id: String(tx+2n), paging_token: String(tx+2n) })).order).toBeUndefined();
});

it('handles passive resting orders and counter-side maker amounts with correct issuers', async () => {
  const counter = { ...trade('10','20'), base_account: issuer, base_offer_id: '5', base_asset_type: 'credit_alphanum4',
    base_asset_code: 'USD', base_asset_issuer: issuer, counter_asset_type: 'native', counter_offer_id: '8', counter_account: address };
  const result = await lookup(op(0n,0n,100n,false,true), [live('80')], [counter]);
  expect(result.order).toMatchObject({ status: 'partial', sold: '20.0000000', received: '10.0000000', remainingSelling: '80.0000000' });
});
it('collects later trades beyond the first page and refuses an incomplete window', async () => {
  const unrelated = Array.from({ length: 600 }, (_, i) => ({
    ...trade('1','1', BigInt(700-i)), base_offer_id: '19',
  }));
  const original = op(0n,0n,100n);
  expect((await lookup(original, [], [...unrelated.slice(0,200),trade('100','50')])).order?.status).toBe('filled');
  expect((await lookup(original, [live('100')], unrelated)).order?.status).toBe('unknown');
});
it('handles a fee-bumped multi-operation result using the exact operation index', async () => {
  const first = op(0n,0n,100n), second = op(100n,55n,0n);
  const results = [first,second].map(row => {
    const decoded = xdr.TransactionResult.fromXDR(row.transaction.result_xdr, 'base64').result;
    if (decoded.type !== 'txSuccess') throw Error('unexpected fixture');
    return decoded.value[0];
  });
  const inner = new xdr.InnerTransactionResult({ feeCharged: 0n,
    result: xdr.InnerTransactionResultResult.txSuccess(results), ext: xdr.InnerTransactionResultExt.v0() });
  const pair = new xdr.InnerTransactionResultPair({ transactionHash: new Uint8Array(32), result: inner });
  const wrapped = new xdr.TransactionResult({ feeCharged: 300n, result: xdr.TransactionResultResult.txFeeBumpInnerSuccess(pair),
    ext: xdr.TransactionResultExt.v0() }).toXDR('base64');
  const target = String(tx + 2n);
  const result = await lookup({ ...second, id: target, paging_token: target,
    transaction: { ...second.transaction, operation_count: 2, result_xdr: wrapped } });
  expect(result.order).toMatchObject({ status: 'filled', received: '55.0000000' });
});

it('round trips scoped offer checks and only repeats followups on expiry or explicit refresh', async () => {
  const offers = [live('100')];
  const trades: ReturnType<typeof trade>[] = [];
  const { deps, page, http } = await lookup(op(0n, 0n, 100n), offers, trades);
  const cache = new InMemoryHistoryCacheRepository();
  const product = { ...deps, cache, now: () => new Date() };
  const scope = { networkId: account.networkId, accountAddress: address };
  expect(cacheHistoryOnlineEntriesBestEffort(product, account, page.entries)).toBe(true);
  expect(cache.getSnapshot(scope)?.entries[0]).toMatchObject({ order: { status: 'open' } });
  expect(cache.getSnapshot({ ...scope, accountAddress: issuer })).toBeUndefined();
  http.mockClear();
  const detail = await loadHistoryOperationDetails(product, account, id);
  expect(detail).toMatchObject({ entry: page.entries[0] });
  expect(http).toHaveBeenCalledTimes(1);
  offers[0] = live('60');
  trades.push(trade('40','20'));
  http.mockClear();
  const refresh = await loadHistoryOperationDetails(product, account, id, true);
  expect(http).toHaveBeenCalledTimes(4);
  if (refresh.status !== 'ready' || refresh.entry.kind !== 'offer') throw Error('missing');
  expect(refresh.entry.order?.status).toBe('partial');
  expect(cacheHistoryReadyDetailBestEffort(product, account, refresh.entry)).toBe(true);
  expect(cache.getSnapshot(scope)?.details[0].entry).toEqual(refresh.entry);
  const { offerCheck, order, ...withoutProof } = refresh.entry;
  expect(cacheHistoryOnlineEntriesBestEffort(product, account, [withoutProof])).toBe(true);
  expect(cache.getSnapshot(scope)?.entries[0]).toEqual(refresh.entry);
  const clock = jest.spyOn(Date, 'now').mockReturnValue(offerCheck!.checkedAt + 60000);
  try {
    http.mockClear();
    offers.length = 0;
    trades.unshift(trade('60','30',3n));
    const expired = await loadHistoryOperationDetails(product, account, id);
    expect(http).toHaveBeenCalledTimes(4);
    expect(expired).toMatchObject({ entry: { order: { status: 'filled' } } });
    if (expired.status !== 'ready') throw Error('missing');
    expect(cacheHistoryReadyDetailBestEffort(product, account, expired.entry)).toBe(true);
    expect(cacheHistoryOnlineEntriesBestEffort(product, account, page.entries)).toBe(true);
    expect(cache.getSnapshot(scope)?.entries[0]).toEqual(expired.entry);
  } finally { clock.mockRestore(); }
  cache.replaceSnapshot(scope, { ...cache.getSnapshot(scope)!, details: [],
    entries: [{ ...refresh.entry, amount: '200', order }] });
  expect(cache.getSnapshot(scope)?.entries[0]).not.toHaveProperty('order');
});

it.each(['filled', 'cancelled'])('reuses %s across list and detail refresh after expiry', async status => {
  const { deps, page, http } = status === 'filled'
    ? await lookup(op(0n,0n,100n), [], [trade('100','50')])
    : await lookup(op(0n,0n,100n), [], [trade('20','10')], [change('0')]);
  const product = { ...deps, cache: new InMemoryHistoryCacheRepository(), now: () => new Date() };
  expect(cacheHistoryOnlineEntriesBestEffort(product, account, page.entries)).toBe(true);
  http.mockClear();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 86400000);
  try {
    for (const manual of [false, true]) {
      const result = await loadHistoryOperationDetails(product, account, id, manual);
      expect(result).toEqual({ status: 'ready', entry: page.entries[0] });
    }
    const invalidated = { ...product, gateway: { ...product.gateway,
      captureHistoryReadLease: () => () => { throw Error('account-changed'); } } };
    await expect(loadHistoryOperationDetails(invalidated, account, id)).rejects.toThrow('account-changed');
    expect(http).not.toHaveBeenCalled();
    const refreshed = await loadHistoryPage(product, account);
    expect(refreshed).toEqual(page);
    expect(http).toHaveBeenCalledTimes(1);
  } finally { clock.mockRestore(); }
});

it.each(['0', '10'])('rejects a change after all resting units traded (%s)', async quantity => {
  const result = await lookup(op(0n,0n,100n), [], [trade('100','50')], [change(quantity)]);
  expect(result.order?.status).toBe('unknown');
  expect(result.page.entries[0]).not.toHaveProperty('offerCheck');
});

it.each([false, true])('rejects below-limit maker trades for buy=%s even with offsetting proceeds', async buy => {
  const original = op(0n,0n,100n,buy);
  for (const trades of [[trade('100','1')], [trade('50','1',3n), trade('50','49')]]) {
    const result = await lookup(original, [], trades);
    expect(result.order?.status).toBe('unknown');
    expect(result.page.entries[0]).not.toHaveProperty('offerCheck');
  }
});

it('allows a fractional stroop to round down at the limit', async () => {
  const result = await lookup(op(0n,0n,100n), [live('99.9999997')], [trade('0.0000003','0.0000001')]);
  expect(result.order?.status).toBe('partial');
});

it.each([false, true])('checks each initial claim before caching a fill (buy=%s)', async buy => {
  const invalid = await lookup(op(100n, 50n, 0n, buy, false, [[50n, 1n], [50n, 49n]]));
  expect(invalid.order).toBeUndefined();
  expect(invalid.page.entries[0]).not.toHaveProperty('offerCheck');
  expect(invalid.row.reserveMoney).toBeUndefined();

  const valid = await lookup(op(100n, 50n, 0n, buy, false, [[40n, 20n], [60n, 30n]]));
  expect(valid.order?.status).toBe('filled');
  expect(valid.page.entries[0]).toHaveProperty('offerCheck');
});
