import { TextDecoder } from '@exodus/bytes/encoding-lite.js';
import { Asset, type Claimant, LiquidityPoolAsset, Networks, StrKey, Transaction, xdr } from '@stellar/stellar-sdk';

import type {
  DappOperationIntent,
  DappPathAsset,
  DappTransactionIntent,
} from '../../capabilities/dapp-interaction/dappTransactionIntent';
import { classifyDappClassicCombination } from '../../capabilities/dapp-interaction/dappClassicCombination';
import { liquidityPoolId, readPoolTrade } from './readDappPool';
import { readReviewableSorobanOperation } from './readReviewableSorobanOperation';

function describeAsset(asset: Asset): DappPathAsset {
  return asset.isNative()
    ? Object.freeze({ code: 'XLM' })
    : Object.freeze({ code: asset.getCode(), issuer: asset.getIssuer() });
}

// A common two-claimant escrow shape: one recipient before an absolute cutoff,
// and the original source at/after exactly the same cutoff, in either XDR order.
function claimRefundWindow(claimants: readonly Claimant[], source: string, maxTime: string | undefined) {
  if (claimants.length !== 2 || !maxTime) return undefined;
  const before = claimants.find(c => c.predicate.type === 'claimPredicateBeforeAbsoluteTime');
  const after = claimants.find(c => c.predicate.type === 'claimPredicateNot');
  if (before?.predicate.type !== 'claimPredicateBeforeAbsoluteTime' ||
      after?.predicate.type !== 'claimPredicateNot' ||
      after.predicate.notPredicate?.type !== 'claimPredicateBeforeAbsoluteTime' ||
      after.destination !== source) return undefined;
  const cutoff = before.predicate.absBefore;
  // In particular, don't return a signature the site could first submit after
  // the recipient's entire claiming window has elapsed.
  if (cutoff !== after.predicate.notPredicate.absBefore || cutoff <= 0n ||
      cutoff > 253402300799n || BigInt(maxTime) <= 0n || BigInt(maxTime) >= cutoff) return undefined;
  return Object.freeze({
    recipient: before.destination,
    refundAccount: after.destination,
    cutoffUtc: new Date(Number(cutoff) * 1000).toISOString(),
  });
}

function positiveAmount(amount: string): boolean {
  return /^(?!0(?:\.0+)?$)\d+(?:\.\d{1,7})?$/.test(amount);
}

function nonnegativeAmount(amount: string): boolean {
  return /^\d+(?:\.\d{1,7})?$/.test(amount);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function readReviewableDappTransaction(
  transactionXdrBase64: string,
  networkPassphrase: string,
  expectedSource: string,
): DappTransactionIntent | undefined {
  try {
    // Deliberately do not unwrap fee-bump envelopes: an inner transaction
    // summary does not describe the fee source or the entire signed envelope.
    const envelope = xdr.TransactionEnvelope.fromXDR(transactionXdrBase64, 'base64');
    if (envelope.type !== 'envelopeTypeTx' && envelope.type !== 'envelopeTypeTxV0') return undefined;
    const soroban = envelope.type === 'envelopeTypeTx' && envelope.v1.tx.ext.type === 'sorobanData';
    const transaction = new Transaction(envelope, networkPassphrase);
    if (
      transaction.source !== expectedSource ||
      transaction.operations.length === 0 ||
      transaction.operations.length > 10 ||
      transaction.signatures.length !== 0 ||
      transaction.ledgerBounds !== undefined ||
      transaction.minAccountSequence !== undefined ||
      transaction.minAccountSequenceAge !== undefined ||
      transaction.minAccountSequenceLedgerGap !== undefined ||
      (transaction.extraSigners !== undefined && transaction.extraSigners.length > 0)
    ) {
      return undefined;
    }

    const memo = transaction.memo;
    const memoValue = memo.value;
    const [first, second] = transaction.operations;
    const opensOfferTrustline =
      envelope.type === 'envelopeTypeTx' &&
      !soroban &&
      transaction.operations.length === 2 &&
      first?.type === 'changeTrust' &&
      second !== undefined &&
      (second.type === 'manageBuyOffer' ||
        second.type === 'manageSellOffer' ||
        second.type === 'createPassiveSellOffer') &&
      first.line instanceof Asset &&
      first.line.equals(second.buying);
    const onlyPayments = transaction.operations.every(
      op => op.type === 'payment' || op.type === 'pathPaymentStrictSend' || op.type === 'pathPaymentStrictReceive',
    );
    const operations: DappOperationIntent[] = [];
    for (const [index, operation] of transaction.operations.entries()) {
      if (soroban) {
        const expires = Number(transaction.timeBounds?.maxTime);
        if (
          (networkPassphrase !== Networks.TESTNET && networkPassphrase !== Networks.PUBLIC) ||
          transaction.operations.length !== 1 ||
          operation.source !== undefined ||
          memo.type !== 'none' ||
          !Number.isSafeInteger(expires) ||
          expires <= Math.floor(Date.now() / 1000)
        ) {
          return undefined;
        }
        const review = readReviewableSorobanOperation(
          envelope.v1.tx.operations[0],
          expectedSource,
          networkPassphrase,
          envelope.v1.tx.ext.sorobanData.resources.footprint.readWrite,
        );
        if (!review) return undefined;
        operations.push(review);
        continue;
      }
      if (operation.source !== undefined && operation.source !== expectedSource) return undefined;
      if (operation.type === 'createAccount') {
        if (!positiveAmount(operation.startingBalance) || !StrKey.isValidEd25519PublicKey(operation.destination)) {
          return undefined;
        }
        operations.push(
          Object.freeze({
            type: 'create-account',
            destination: operation.destination,
            amount: operation.startingBalance,
            assetCode: 'XLM',
          }),
        );
        continue;
      }
      if (operation.type === 'changeTrust') {
        if (operation.line instanceof LiquidityPoolAsset) {
          if (transaction.operations.length !== 1 || !nonnegativeAmount(operation.limit)) return undefined;
          const { assetA, assetB } = operation.line.getLiquidityPoolParameters();
          operations.push(
            Object.freeze({
              type: 'pool-trustline',
              poolId: liquidityPoolId(operation.line),
              assets: Object.freeze([describeAsset(assetA), describeAsset(assetB)] as const),
              removing: !positiveAmount(operation.limit),
              limit: operation.limit,
            }),
          );
          continue;
        }
        if (
          !(operation.line instanceof Asset) ||
          operation.line.isNative() ||
          !nonnegativeAmount(operation.limit) ||
          (opensOfferTrustline && !positiveAmount(operation.limit))
        )
          return undefined;
        const assetIssuer = operation.line.getIssuer();
        if (!assetIssuer || assetIssuer === expectedSource) return undefined;
        operations.push(
          Object.freeze({
            type: positiveAmount(operation.limit) ? 'change-trust' : 'remove-trust',
            assetCode: operation.line.getCode(),
            assetIssuer,
            limit: operation.limit,
          }),
        );
        continue;
      }
      if (operation.type === 'pathPaymentStrictSend' || operation.type === 'pathPaymentStrictReceive') {
        const strictSend = operation.type === 'pathPaymentStrictSend';
        const sendAmount = strictSend ? operation.sendAmount : operation.sendMax;
        const destinationAmount = strictSend ? operation.destMin : operation.destAmount;
        if (
          operation.path.length > 5 ||
          !positiveAmount(sendAmount) ||
          !positiveAmount(destinationAmount)
        )
          return undefined;
        operations.push(
          Object.freeze({
            type: strictSend ? 'path-payment-strict-send' : 'path-payment-strict-receive',
            destination: operation.destination,
            sendAsset: describeAsset(operation.sendAsset),
            destinationAsset: describeAsset(operation.destAsset),
            sendAmount,
            destinationAmount,
            path: Object.freeze(operation.path.map(describeAsset)),
          }),
        );
        continue;
      }
      if (
        operation.type === 'manageBuyOffer' ||
        operation.type === 'manageSellOffer' ||
        operation.type === 'createPassiveSellOffer'
      ) {
        const buy = operation.type === 'manageBuyOffer';
        const amount = buy ? operation.buyAmount : operation.amount;
        const passive = operation.type === 'createPassiveSellOffer';
        const offerId = passive ? '0' : operation.offerId;
        const newOffer = offerId === '0';
        const cancellation = /^0(?:[.]0{1,7})?$/.test(amount);
        if (
          envelope.type !== 'envelopeTypeTx' ||
          (transaction.operations.length !== 1 && !opensOfferTrustline && !cancellation) ||
          (!newOffer && !/^[1-9]\d{0,18}$/.test(offerId)) ||
          (opensOfferTrustline && !newOffer) ||
          (cancellation ? newOffer : !positiveAmount(amount)) ||
          operation.buying.equals(operation.selling)
        )
          return undefined;
        const body = envelope.v1.tx.operations[index].body;
        const price =
          body.type === 'manageBuyOffer'
            ? body.manageBuyOfferOp.price
            : body.type === 'manageSellOffer'
              ? body.manageSellOfferOp.price
              : body.type === 'createPassiveSellOffer'
                ? body.createPassiveSellOfferOp.price
                : undefined;
        if (!price || price.n <= 0 || price.d <= 0) return undefined;
        operations.push(
          Object.freeze({
            type: newOffer ? 'create-offer' : cancellation ? 'cancel-offer' : 'update-offer',
            ...(newOffer ? {} : { offerId }),
            side: buy ? 'buy' : 'sell',
            ...(passive ? { passive: true as const } : {}),
            amount,
            buying: describeAsset(operation.buying),
            selling: describeAsset(operation.selling),
            price: Object.freeze({ n: price.n, d: price.d }),
          }),
        );
        continue;
      }
      if (operation.type === 'liquidityPoolDeposit' || operation.type === 'liquidityPoolWithdraw') {
        if (transaction.operations.length !== 1 || envelope.type !== 'envelopeTypeTx') return undefined;
        const pool = readPoolTrade(operation, envelope.v1.tx.operations[0].body);
        if (!pool) return undefined;
        operations.push(pool);
        continue;
      }
      if (operation.type === 'claimClaimableBalance') {
        if (transaction.operations.length !== 1 || !/^00000000[0-9a-f]{64}$/.test(operation.balanceId))
          return undefined;
        operations.push(Object.freeze({ type: 'claim-balance', balanceId: operation.balanceId }));
        continue;
      }
      if (operation.type === 'createClaimableBalance') {
        if (
          transaction.operations.length !== 1 ||
          !positiveAmount(operation.amount) ||
          operation.claimants.length === 0 ||
          operation.claimants.length > 10 ||
          operation.claimants.some(c => !StrKey.isValidEd25519PublicKey(c.destination)) ||
          new Set(operation.claimants.map(c => c.destination)).size !== operation.claimants.length
        )
          return undefined;
        const unconditional = operation.claimants.every(c => c.predicate.type === 'claimPredicateUnconditional');
        const refundWindow = unconditional
          ? undefined
          : claimRefundWindow(operation.claimants, expectedSource, transaction.timeBounds?.maxTime);
        if (!unconditional && !refundWindow) return undefined;
        operations.push(
          Object.freeze({
            type: 'create-claimable-balance',
            ...(refundWindow ? { refundWindow } : {}),
            amount: operation.amount,
            asset: describeAsset(operation.asset),
            claimants: Object.freeze(operation.claimants.map(c => c.destination)),
          }),
        );
        continue;
      }
      if (operation.type === 'manageData') {
        // Keep data keys display-safe; show the complete value as bytes, not arbitrary text.
        if (transaction.operations.length !== 1 || !/^[!-~]{1,64}$/.test(operation.name)) return undefined;
        operations.push(
          Object.freeze({
            type: 'manage-data',
            name: operation.name,
            valueHex: operation.value === undefined ? null : hex(operation.value),
          }),
        );
        continue;
      }
      if (operation.type === 'bumpSequence') {
        if (
          transaction.operations.length !== 1 ||
          !/^[1-9]\d*$/.test(operation.bumpTo) ||
          BigInt(operation.bumpTo) <= BigInt(transaction.sequence)
        )
          return undefined;
        operations.push(Object.freeze({ type: 'bump-sequence', nextSequence: operation.bumpTo }));
        continue;
      }
      if (operation.type !== 'payment' || !positiveAmount(operation.amount)) return undefined;
      const assetCode = operation.asset.isNative() ? 'XLM' : operation.asset.getCode();
      const assetIssuer = operation.asset.isNative() ? undefined : operation.asset.getIssuer();
      if (!assetCode || (!operation.asset.isNative() && !assetIssuer)) return undefined;
      operations.push(
        Object.freeze({
          type: 'payment',
          source: operation.source ?? expectedSource,
          destination: operation.destination,
          amount: operation.amount,
          assetCode,
          ...(assetIssuer === undefined ? {} : { assetIssuer }),
        }),
      );
    }

    if (operations.length > 1 && !onlyPayments && !opensOfferTrustline) {
      if (
        envelope.type !== 'envelopeTypeTx' ||
        !StrKey.isValidEd25519PublicKey(expectedSource) ||
        !classifyDappClassicCombination(expectedSource, operations) ||
        operations.some(op => 'destination' in op && !StrKey.isValidEd25519PublicKey(op.destination))
      ) {
        return undefined;
      }
      // No open-ended or deliberately delayed envelope for review-time ledger evidence.
      const now = Date.now();
      const start = Number(transaction.timeBounds?.minTime) * 1_000;
      const end = Number(transaction.timeBounds?.maxTime) * 1_000;
      if (!Number.isSafeInteger(start) || start > now || !Number.isSafeInteger(end) || end <= now) {
        return undefined;
      }
    }

    const memoType = memo.type === 'id' || memo.type === 'hash' || memo.type === 'return' ? memo.type : undefined;
    let reviewedMemo: string | null = null;
    if (memoType) {
      // Expand the existing payment surface, not the allowable combinations.
      if (
        !operations.every(
          op =>
            op.type === 'payment' ||
            op.type === 'path-payment-strict-send' ||
            op.type === 'path-payment-strict-receive',
        )
      )
        return undefined;
      if (memoType === 'id') {
        if (
          typeof memoValue !== 'string' ||
          !/^(?:0|[1-9]\d{0,19})$/.test(memoValue) ||
          BigInt(memoValue) > 18446744073709551615n
        )
          return undefined;
        reviewedMemo = memoValue;
      } else {
        if (!(memoValue instanceof Uint8Array) || memoValue.length !== 32) return undefined;
        reviewedMemo = hex(memoValue);
      }
    } else if (memo.type === 'text') {
      reviewedMemo =
        typeof memoValue === 'string'
          ? memoValue
          : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(memoValue as Uint8Array);
    } else if (memo.type !== 'none') return undefined;

    return Object.freeze({
      // Hash is network-passphrase-bound to the original exact XDR.
      hash: hex(transaction.hash()),
      source: transaction.source,
      sequence: transaction.sequence,
      fee: transaction.fee,
      memo: reviewedMemo,
      ...(memoType ? { memoType } : {}),
      ...(transaction.timeBounds === undefined
        ? {}
        : {
            timeBounds: Object.freeze({
              minTime: transaction.timeBounds.minTime,
              maxTime: transaction.timeBounds.maxTime,
            }),
          }),
      operations: Object.freeze(operations),
    });
  } catch {
    return undefined;
  }
}
