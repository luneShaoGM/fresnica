import type { Offer } from '../markets/types';
import { offerLiabilities } from '../sdex/offerPolicy';
import { amount, assetKey, lineFor, nativeAvailable, stroops } from '../stellar/classicAmounts';
import { isNextClassicSequence } from '../stellar/classicSequence';
import type { StellarLedgerParameters, StellarPaymentAsset } from '../stellar/types';
import type { LoadDappMemoAccount } from './checkDappPaymentMemo';
import type { DappPathAsset } from './dappTransactionIntent';

function assetOf(asset: DappPathAsset): StellarPaymentAsset {
  return asset.issuer ? { kind: 'credit', code: asset.code, issuer: asset.issuer } : { kind: 'native' };
}

export async function preflightClassicOrderCancellations(
  orders: readonly { offerId: string; selling: DappPathAsset; buying: DappPathAsset }[],
  seller: string,
  sequence: string,
  fee: bigint,
  ledger: StellarLedgerParameters,
  loadAccount: LoadDappMemoAccount,
  loadOffer: (id: string) => Promise<Offer>,
) {
  const snapshot = await loadAccount(seller);
  if (
    snapshot.status !== 'active' ||
    snapshot.account.address !== seller ||
    !isNextClassicSequence(snapshot.account.sequence, sequence)
  )
    throw new Error('invalid-offer-owner');
  const account = snapshot.account;
  if (account.balances.filter(line => line.kind === 'native').length !== 1) throw new Error('invalid-offer-owner');
  // Network fees are charged before the canceled offers free liabilities or reserves.
  // Never fund this fee by assuming removal of an order or sponsored reserve first.
  nativeAvailable(account, ledger, fee);
  // Take every exact order snapshot after the last owner balance/sequence lookup.
  // A partially filled order can still fit unrelated aggregate liabilities.
  const offers = await Promise.all(
    orders.map(async requested => {
      const offer = await loadOffer(requested.offerId);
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
    }),
  );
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
    const line = lineFor(account, entry.asset);
    if (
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
    canceledOffers: Object.freeze(offers),
  });
}
