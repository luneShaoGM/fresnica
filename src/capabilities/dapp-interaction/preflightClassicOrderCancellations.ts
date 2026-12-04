import { offerLiabilities } from '../sdex/offerPolicy';
import { amount, assetKey, nativeAvailable, stroops } from '../stellar/classicAmounts';
import { isNextClassicSequence } from '../stellar/classicSequence';
import type { StellarPaymentAsset } from '../stellar/types';
import type { DappCancellationSnapshot } from './dappCancellationSnapshot';
import type { DappPathAsset } from './dappTransactionIntent';

function assetOf(asset: DappPathAsset): StellarPaymentAsset {
  return asset.issuer ? { kind: 'credit', code: asset.code, issuer: asset.issuer } : { kind: 'native' };
}

export function preflightClassicOrderCancellations(
  orders: readonly { offerId: string; selling: DappPathAsset; buying: DappPathAsset }[],
  seller: string,
  sequence: string,
  fee: bigint,
  snapshot: DappCancellationSnapshot,
) {
  const { owner: account, parameters: ledger, latestLedger } = snapshot;
  if (
    account.address !== seller ||
    !isNextClassicSequence(account.sequence, sequence) ||
    !Number.isInteger(latestLedger) ||
    latestLedger <= 0 ||
    latestLedger > 4_294_967_295 ||
    !Number.isSafeInteger(ledger.baseFeeStroops) ||
    ledger.baseFeeStroops <= 0 ||
    !Number.isSafeInteger(ledger.baseReserveStroops) ||
    ledger.baseReserveStroops <= 0 ||
    fee < BigInt(ledger.baseFeeStroops) * BigInt(orders.length) ||
    snapshot.offers.length !== orders.length ||
    account.balances.filter(line => line.kind === 'native').length !== 1
  )
    throw new Error('invalid-order-cancellation-snapshot');
  // The fee must be affordable before any release. Every fact below is
  // derived from the same observed ledger, not from a mix of mutable reads.
  nativeAvailable(account, ledger, fee);
  const offers = orders.map((requested, index) => {
    const offer = snapshot.offers[index];
    if (
      offer.id !== requested.offerId ||
      offer.seller !== seller ||
      assetKey(offer.selling) !== assetKey(assetOf(requested.selling)) ||
      assetKey(offer.buying) !== assetKey(assetOf(requested.buying)) ||
      [offer.selling, offer.buying].some(asset => asset.kind === 'credit' && asset.issuer === seller) ||
      stroops(offer.amount) <= 0n
    )
      throw new Error('invalid-offer');
    return Object.freeze({
      id: offer.id,
      seller: offer.seller,
      amount: offer.amount,
      selling: Object.freeze({ ...offer.selling }),
      buying: Object.freeze({ ...offer.buying }),
      price: Object.freeze({ n: offer.price.n, d: offer.price.d }),
    });
  });
  const releases = new Map<string, { asset: StellarPaymentAsset; selling: bigint; buying: bigint }>();
  for (const offer of offers) {
    const liabilities = offerLiabilities('sell', offer.amount, offer.price);
    for (const direction of ['selling', 'buying'] as const) {
      const asset = offer[direction];
      const key = assetKey(asset);
      const effect = releases.get(key) ?? { asset, selling: 0n, buying: 0n };
      effect[direction] += liabilities[direction];
      releases.set(key, effect);
    }
  }
  for (const entry of releases.values()) {
    const lines = account.balances.filter(line =>
      line.kind === 'native'
        ? entry.asset.kind === 'native'
        : line.kind === 'credit' &&
          entry.asset.kind === 'credit' &&
          line.code === entry.asset.code &&
          line.issuer === entry.asset.issuer,
    );
    const [line] = lines;
    if (
      lines.length !== 1 ||
      !line ||
      line.kind === 'liquidity-pool-share' ||
      entry.selling > stroops(line.sellingLiabilities) ||
      entry.buying > stroops(line.buyingLiabilities ?? '0')
    )
      throw new Error('inconsistent-order-liabilities');
  }
  return Object.freeze({
    kind: 'order-cancel-batch' as const,
    maxDebitedXlm: amount(fee),
    latestLedger,
    canceledOffers: Object.freeze(offers),
  });
}
