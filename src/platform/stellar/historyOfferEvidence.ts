import { Asset, StrKey, xdr } from '@stellar/stellar-sdk/axios';
import type { HistoryOperationRecord as RecordDTO } from '../../capabilities/history/HistoryGateway';
import { meetsOfferLimit, resolveOffer, decodeOfferCheck, type OfferCheck, type OfferEvidence } from '../../capabilities/history/offerLifecycle';
import { isOfferType } from '../../capabilities/history/offerPoolHistory';
import { pathAsset, sameAsset } from '../../capabilities/history/pathPaymentHistory';
import { stroops } from '../../capabilities/stellar/classicAmounts';
import { object } from './horizonReadHttp';
import { mapHorizonOffer } from './StellarMarketGateway';

type Raw = Record<string, unknown>;
const pageSize = 200;
const maxPages = 3;
const maxRecords = maxPages * pageSize;
function numericId(value: unknown): bigint {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) throw Error('offer-id');
  return BigInt(value);
}

function initial(raw: Raw, record: RecordDTO): OfferEvidence | undefined {
  const tx = object(raw.transaction_attr ?? raw.transaction);
  if (tx.hash !== record.transactionHash || !/^[0-9a-f]{64}$/.test(record.transactionHash) ||
      tx.successful !== true || typeof tx.result_xdr !== 'string' || tx.result_xdr.length > 256000 ||
      record.id !== record.pagingToken || !record.price || !record.amount || !stroops(record.amount)) return;
  const id = numericId(record.id);
  const offset = Number(id % 4096n);
  if (!offset || numericId(tx.paging_token) !== id - BigInt(offset) || Number(id / 4294967296n) !== tx.ledger) return;
  const outer = xdr.TransactionResult.fromXDR(tx.result_xdr, 'base64').result;
  const result = outer.type === 'txFeeBumpInnerSuccess' ? outer.value.result.result : outer;
  if (result.type !== 'txSuccess' || result.value.length !== tx.operation_count) return;
  const op = result.value[offset - 1];
  if (op?.type !== 'opInner') return;
  const arm = op.value;
  const buy = record.type === 'manage_buy_offer';
  const passive = record.type === 'create_passive_sell_offer';
  const ok = buy && arm.type === 'manageBuyOffer' && arm.value.type === 'manageBuyOfferSuccess' ? arm.value.value :
    ((!buy && !passive && arm.type === 'manageSellOffer') || (passive && arm.type === 'createPassiveSellOffer')) &&
    arm.value.type === 'manageSellOfferSuccess' ? arm.value.value : undefined;
  if (!ok) return;
  const assetXdr = (input: RecordDTO['sellingAsset']) => {
    const asset = pathAsset(input);
    if (!asset) throw Error('offer-asset');
    return (asset.kind === 'native' ? Asset.native() : new Asset(asset.code, asset.issuer)).toXDRObject().toXDR('base64');
  };
  const selling = assetXdr(record.sellingAsset), buying = assetXdr(record.buyingAsset);
  let sold = 0n, received = 0n;
  for (const claim of ok.offersClaimed) {
    const leg = claim.value;
    if (leg.assetSold.toXDR('base64') !== buying || leg.assetBought.toXDR('base64') !== selling ||
        !meetsOfferLimit(record, leg.amountBought, leg.amountSold)) return;
    sold += leg.amountBought;
    received += leg.amountSold;
  }
  const proof = { operation: record.id, hash: record.transactionHash, owner: record.sourceAccount, sold, received };
  const previous = record.offerId && record.offerId !== '0' ? record.offerId : undefined;
  if (ok.offer.type === 'manageOfferDeleted') return { ...proof, id: previous };
  const open = ok.offer.value;
  const seller = xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(record.sourceAccount));
  if ((ok.offer.type === 'manageOfferUpdated') !== Boolean(previous)) return;
  if (open.sellerId.toXDR('base64') !== seller.toXDR('base64') || open.amount <= 0n ||
      open.selling.toXDR('base64') !== selling || open.buying.toXDR('base64') !== buying ||
      (previous && previous !== String(open.offerId)) ||
      !priceMatches(record, open.price)) return;
  return { ...proof, id: String(open.offerId), resting: open.amount };
}

function priceMatches(record: RecordDTO, price: { n: number; d: number }) {
  const buy = record.type === 'manage_buy_offer';
  return record.price && BigInt(price.n) * BigInt(buy ? record.price.n : record.price.d) ===
    BigInt(price.d) * BigInt(buy ? record.price.d : record.price.n);
}

function tradeAsset(row: Raw, side: string) {
  const type = row[side + '_asset_type'];
  if (type === 'native') return { kind: 'native' as const, code: 'XLM' as const };
  if (type !== 'credit_alphanum4' && type !== 'credit_alphanum12') throw Error('trade-asset');
  const asset = pathAsset({ kind: 'credit', code: row[side + '_asset_code'] as string, issuer: row[side + '_asset_issuer'] as string });
  if (!asset) throw Error('trade-asset');
  return asset;
}

export function followOffer(record: RecordDTO, proof: OfferEvidence, changes: Raw[], trades: Raw[], offers: Raw[]): OfferEvidence {
  const start = numericId(proof.operation);
  const selling = pathAsset(record.sellingAsset), buying = pathAsset(record.buyingAsset);
  if (!selling || !buying || !proof.id) return proof;
  let end: bigint | undefined, ending: 'cancelled' | 'replaced' | undefined;
  let previous = 0n;
  for (const op of changes) {
    const id = numericId(op.id);
    if (id <= previous) return proof;
    previous = id;
    if (id <= start) continue;
    if (typeof op.type !== 'string' || typeof op.source_account !== 'string') return proof;
    if (op.source_account !== proof.owner || !isOfferType(op.type)) continue;
    if (op.type === 'create_passive_sell_offer' || op.transaction_successful === false) continue;
    if (typeof op.offer_id !== 'string' || !/^(0|[1-9]\d{0,18})$/.test(op.offer_id) ||
        op.transaction_successful !== true) return proof;
    if (op.offer_id !== proof.id) continue;
    end = id;
    ending = stroops(op.amount as string) === 0n ? 'cancelled' : 'replaced';
    break;
  }
  if (!ending && changes.length === maxRecords) return proof;
  let sold = 0n, received = 0n;
  const seen = new Set<string>();
  let previousTrade: bigint | undefined;
  for (const trade of trades) {
    if (typeof trade.id !== 'string' || !/^[1-9]\d{0,18}-\d+$/.test(trade.id) ||
        trade.paging_token !== trade.id || seen.has(trade.id)) return proof;
    seen.add(trade.id);
    const id = numericId(trade.id.split('-')[0]);
    if (previousTrade !== undefined && id > previousTrade) return proof;
    previousTrade = id;
    if (id <= start || (end !== undefined && id >= end)) continue;
    if ((trade.base_account === proof.owner && typeof trade.base_offer_id !== 'string' && trade.trade_type !== 'liquidity_pool') ||
        (trade.counter_account === proof.owner && typeof trade.counter_offer_id !== 'string' && trade.trade_type !== 'liquidity_pool')) return proof;
    const base: boolean = trade.base_offer_id === proof.id;
    if (!base && trade.counter_offer_id !== proof.id) continue;
    const side: string = base ? 'base' : 'counter', peer: string = base ? 'counter' : 'base';
    if (trade[side + '_account'] !== proof.owner || trade[peer + '_offer_id'] === proof.id ||
        !sameAsset(tradeAsset(trade, side), selling) || !sameAsset(tradeAsset(trade, peer), buying)) return proof;
    const debit = stroops(trade[side + '_amount'] as string);
    const credit = stroops(trade[peer + '_amount'] as string);
    if (!debit || !credit || !meetsOfferLimit(record, debit, credit)) return proof;
    sold += debit;
    received += credit;
  }
  if (trades.length === maxRecords && previousTrade !== undefined && previousTrade > start) return proof;
  if (offers.some(o => typeof o.id !== 'string' || o.seller !== proof.owner)) return proof;
  const matching = offers.filter(o => o.id === proof.id);
  if (matching.length > 1 || (!matching.length && offers.length === maxRecords && !ending)) return proof;
  const live = matching.length ? mapHorizonOffer(matching[0]) : undefined;
  if (live && (live.seller !== proof.owner || ending === 'cancelled')) return proof;
  let liveSelling: bigint | undefined;
  if (live && !ending) {
    const a = pathAsset(live.selling), b = pathAsset(live.buying);
    if (!a || !b || !sameAsset(a, selling) || !sameAsset(b, buying) || !priceMatches(record, live.price)) return proof;
    liveSelling = stroops(live.amount);
  }
  return { ...proof, followup: { sold, received, ending, liveSelling } };
}

// Three bounded account queries shared by all rows, following only necessary pages.
// Resolve unknown on incomplete snapshots. Optional reads cannot fail Activity.
export async function withOfferEvidence(raw: unknown[], records: RecordDTO[], address: string,
  get: (path: string, signal: AbortSignal) => Promise<unknown>, signal: AbortSignal, recent?: OfferCheck,
  finalOffers?: ReadonlyMap<string, OfferCheck>): Promise<RecordDTO[]> {
  const checkedAt = Date.now();
  const mapped = records.map((record, index) => {
    if (record.sourceAccount !== address || !record.successful || !isOfferType(record.type)) return record;
    try {
      const evidence = initial(object(raw[index]), record);
      if (!evidence) return record;
      const check = finalOffers?.get(record.id) ?? recent;
      if (evidence.resting && check) {
        const prior = decodeOfferCheck(record, check);
        const status = prior && resolveOffer({ ...record, offerEvidence: prior }, record.amount ?? '')?.status;
        const fresh = recent && check.checkedAt <= checkedAt && checkedAt - check.checkedAt < 60000;
        if (!fresh && status !== 'filled' && status !== 'cancelled')
          return { ...record, offerEvidence: { ...evidence, checkedAt } };
        if (prior?.followup && prior.id === evidence.id && prior.resting === evidence.resting &&
            prior.sold === evidence.sold && prior.received === evidence.received)
          return { ...record, offerEvidence: prior };
      }
      return { ...record, offerEvidence: { ...evidence, checkedAt } };
    } catch { return record; }
  });
  const pending = mapped.filter(item => item.offerEvidence?.resting !== undefined && !item.offerEvidence.followup);
  if (!pending.length || signal.aborted) return mapped;
  const oldest = pending.reduce((a, b) => BigInt(a.id) < BigInt(b.id) ? a : b);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 3000);
  try {
    const read = async (resource: 'operations' | 'trades' | 'offers') => {
      const all: Raw[] = [];
      let cursor = resource === 'operations' ? oldest.id : '';
      for (let i = 0; i < maxPages; i++) {
        if (controller.signal.aborted) throw Error('offer-aborted');
        const order = resource === 'trades' ? 'desc' : 'asc';
        const path = resource + '?order=' + order + '&limit=' + pageSize + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
        const data = await get('/accounts/' + encodeURIComponent(address) + '/' + path, controller.signal);
        const rows = object(object(data)._embedded).records;
        if (!Array.isArray(rows) || rows.length > pageSize) throw Error('offer-page');
        all.push(...rows.map(object));
        if (rows.length < pageSize) break;
        const last = all[all.length - 1];
        if (typeof last.paging_token !== 'string' || !/^\d{1,20}(-\d{1,10})?$/.test(last.paging_token) ||
            last.paging_token === cursor) throw Error('offer-cursor');
        cursor = last.paging_token;
        if (resource === 'trades' && numericId(cursor.split('-')[0]) <= BigInt(oldest.id)) break;
        if (resource === 'offers' && pending.every(r => all.some(o => o.id === r.offerEvidence?.id))) break;
      }
      return all;
    };
    const [changes, trades, offers] = await Promise.all([read('operations'), read('trades'), read('offers')]);
    if (controller.signal.aborted) return mapped;
    return mapped.map(record => {
      const proof = record.offerEvidence;
      if (!proof?.resting || proof.followup) return record;
      try { return { ...record, offerEvidence: followOffer(record, proof, changes, trades, offers) }; }
      catch { return record; }
    });
  } catch { return mapped; }
  finally { clearTimeout(timer); signal.removeEventListener('abort', abort); abort(); }
}
