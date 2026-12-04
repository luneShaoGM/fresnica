import { amount, assetKey, lineFor, nativeAvailable, receivingCapacity, stroops } from '../stellar/classicAmounts';
import { isNextClassicSequence } from '../stellar/classicSequence';
import type { StellarAccountState, StellarLedgerParameters, StellarPaymentAsset } from '../stellar/types';
import type { LoadDappCancellationSnapshot } from './dappCancellationSnapshot';
import { preflightClassicOrderCancellations } from './preflightClassicOrderCancellations';
import type { LoadDappMemoAccount } from './checkDappPaymentMemo';
import type {
  DappClassicCombinationReview,
  DappOperationIntent,
  DappOfferIntent,
  DappPathAsset,
  DappPathPaymentIntent,
  DappPaymentIntent,
  DappTransactionIntent,
} from './dappTransactionIntent';

type CreateAccount = Extract<DappOperationIntent, { type: 'create-account' }>;
type Trustline = Extract<DappOperationIntent, { type: 'change-trust' }>;
type FundingOperation = CreateAccount | DappPaymentIntent;
type CancelOffer = DappOfferIntent & { type: 'cancel-offer'; offerId: string };
type Combination =
  | Readonly<{ kind: 'account-funding'; operations: readonly FundingOperation[] }>
  | Readonly<{ kind: 'new-trustline-swap'; trustline: Trustline; swap: DappPathPaymentIntent }>
  | Readonly<{ kind: 'order-cancel-batch'; orders: readonly CancelOffer[] }>;
const nativeAsset = { kind: 'native' } as const;

function ledgerAsset(asset: DappPathAsset): StellarPaymentAsset {
  return asset.issuer ? { kind: 'credit', code: asset.code, issuer: asset.issuer } : nativeAsset;
}

function isFundingOperation(op: DappOperationIntent): op is FundingOperation {
  return op.type === 'create-account' || (op.type === 'payment' && op.assetCode === 'XLM' && !op.assetIssuer);
}

/** Admitted shapes only; authorization never follows from being individually decodable. */
export function classifyDappClassicCombination(
  source: string,
  operations: readonly DappOperationIntent[],
): Combination | undefined {
  if (operations.length < 2) return undefined;
  if (operations.every((op): op is CancelOffer => op.type === 'cancel-offer' && Boolean(op.offerId))) {
    if (new Set(operations.map(op => op.offerId)).size !== operations.length) return undefined;
    return { kind: 'order-cancel-batch', orders: operations };
  }
  if (operations.every(isFundingOperation)) {
    const creations = operations.filter(op => op.type === 'create-account');
    const newAccounts = new Set(creations.map(op => op.destination));
    if (!creations.length || newAccounts.size !== creations.length) return undefined;
    const createdSoFar = new Set<string>();
    for (const op of operations) {
      if (op.destination === source) return undefined;
      if (op.type === 'create-account') createdSoFar.add(op.destination);
      else if (newAccounts.has(op.destination) && !createdSoFar.has(op.destination)) return undefined;
    }
    return { kind: 'account-funding', operations };
  }
  const [line, swap] = operations;
  if (
    operations.length !== 2 ||
    line?.type !== 'change-trust' ||
    (swap?.type !== 'path-payment-strict-send' && swap?.type !== 'path-payment-strict-receive') ||
    swap.destination !== source ||
    line.assetCode !== swap.destinationAsset.code ||
    line.assetIssuer !== swap.destinationAsset.issuer ||
    stroops(swap.destinationAmount) > stroops(line.limit)
  )
    return undefined;
  const route = [swap.sendAsset, ...swap.path, swap.destinationAsset];
  if (
    route.some(asset => asset.issuer === source) ||
    new Set(route.map(asset => assetKey(ledgerAsset(asset)))).size !== route.length
  ) {
    return undefined;
  }
  return { kind: 'new-trustline-swap', trustline: line, swap };
}

function nativeCapacity(account: StellarAccountState): bigint {
  if (account.balances.filter(line => line.kind === 'native').length !== 1) throw new Error('invalid_request');
  return receivingCapacity(account, nativeAsset);
}

function activeAccount(read: Awaited<ReturnType<LoadDappMemoAccount>>, address: string): StellarAccountState {
  if (read.status !== 'active' || read.account.address !== address) throw new Error('invalid_request');
  return read.account;
}

export async function preflightDappClassicCombination(
  combo: Combination,
  intent: DappTransactionIntent,
  loadAccount: LoadDappMemoAccount,
  loadLedger: (() => Promise<StellarLedgerParameters>) | undefined,
  verifyFreshMemo: boolean,
  loadCancellationSnapshot?: LoadDappCancellationSnapshot,
  signal?: AbortSignal,
): Promise<DappClassicCombinationReview> {
  const fee = BigInt(intent.fee);
  if (combo.kind === 'order-cancel-batch') {
    if (!loadCancellationSnapshot) throw new Error('cancellation-snapshot-unavailable');
    const snapshot = await loadCancellationSnapshot(
      intent.source,
      combo.orders.map(order => order.offerId),
      signal,
    );
    if (signal?.aborted) throw new Error('request-expired');
    return preflightClassicOrderCancellations(combo.orders, intent.source, intent.sequence, fee, snapshot);
  }
  const ledger = await loadLedger?.();
  if (!ledger || !Number.isSafeInteger(ledger.baseReserveStroops) || ledger.baseReserveStroops < 1) {
    throw new Error('invalid_request');
  }
  if (fee < BigInt(ledger.baseFeeStroops) * BigInt(intent.operations.length)) throw new Error('invalid_request');
  const reserve = BigInt(ledger.baseReserveStroops);
  if (combo.kind === 'account-funding') {
    const credits = new Map<string, { total: bigint; creates: boolean }>();
    let send = 0n;
    for (const op of combo.operations) {
      const current = credits.get(op.destination);
      const value = stroops(op.amount);
      if (op.type === 'create-account' && value < 2n * reserve) throw new Error('invalid_request');
      credits.set(op.destination, {
        total: (current?.total ?? 0n) + value,
        creates: op.type === 'create-account' || Boolean(current?.creates),
      });
      send += value;
    }
    await Promise.all(
      [...credits].map(async ([address, credit]) => {
        const state = await loadAccount(address);
        if (credit.creates) {
          if (state.status !== 'inactive' || state.address !== address) throw new Error('invalid_request');
          // No existing balance or liabilities on an account created earlier in this envelope.
          amount(credit.total);
        } else {
          const recipient = activeAccount(state, address);
          if (
            credit.total > nativeCapacity(recipient) ||
            (verifyFreshMemo && recipient.memoRequired && !intent.memo?.trim())
          ) {
            throw new Error('invalid_request');
          }
        }
      }),
    );
    // Read the selected payer after recipients so spendable balance is checked last.
    const payer = activeAccount(await loadAccount(intent.source), intent.source);
    if (!isNextClassicSequence(payer.sequence, intent.sequence)) throw new Error('invalid-source-sequence');
    nativeCapacity(payer);
    if (send > nativeAvailable(payer, ledger, fee)) throw new Error('invalid_request');
    return Object.freeze({
      kind: combo.kind,
      maxDebitedXlm: amount(send + fee),
      fundingReservePerAccountXlm: amount(2n * reserve),
    });
  }

  const { trustline, swap } = combo;
  const issuer = activeAccount(await loadAccount(trustline.assetIssuer), trustline.assetIssuer);
  if (issuer.flags.authRequired !== false) throw new Error('invalid_request');
  // Existing lines are updates, not the new reserve entry this review describes.
  // Read the source after the issuer so a line opened during that read is rejected.
  const source = activeAccount(await loadAccount(intent.source), intent.source);
  if (!isNextClassicSequence(source.sequence, intent.sequence)) throw new Error('invalid-source-sequence');
  nativeCapacity(source);
  if (verifyFreshMemo && source.memoRequired && !intent.memo?.trim()) throw new Error('invalid_request');
  if (lineFor(source, ledgerAsset(swap.destinationAsset))) throw new Error('invalid_request');
  const send = stroops(swap.sendAmount);
  const sendAsset = ledgerAsset(swap.sendAsset);
  const freeXlm = nativeAvailable(source, ledger, fee);
  if (freeXlm < reserve + (sendAsset.kind === 'native' ? send : 0n)) throw new Error('invalid_request');
  if (sendAsset.kind === 'credit') {
    const matches = source.balances.filter(
      line => line.kind === 'credit' && line.code === sendAsset.code && line.issuer === sendAsset.issuer,
    );
    const [line] = matches;
    if (
      matches.length !== 1 ||
      line.kind !== 'credit' ||
      !line.isAuthorized ||
      stroops(line.balance) - stroops(line.sellingLiabilities) < send
    )
      throw new Error('invalid_request');
  }
  return Object.freeze({
    kind: combo.kind,
    maxDebitedXlm: amount(fee + (sendAsset.kind === 'native' ? send : 0n)),
    lockedReserveXlm: amount(reserve),
    issuerCanClawBack: issuer.flags.authClawbackEnabled === true,
  });
}

export function matchesDappClassicReview(
  latest: DappClassicCombinationReview,
  reviewed: DappClassicCombinationReview | undefined,
): boolean {
  if (!reviewed || latest.kind !== reviewed.kind) return false;
  if (latest.kind === 'order-cancel-batch' && reviewed.kind === 'order-cancel-batch') {
    return (
      Number.isInteger(reviewed.latestLedger) &&
      reviewed.latestLedger > 0 &&
      latest.latestLedger >= reviewed.latestLedger &&
      latest.maxDebitedXlm === reviewed.maxDebitedXlm &&
      JSON.stringify(latest.canceledOffers) === JSON.stringify(reviewed.canceledOffers)
    );
  }
  return JSON.stringify(latest) === JSON.stringify(reviewed);
}
