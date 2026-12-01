import { TextDecoder } from '@exodus/bytes/encoding-lite.js';
import { Asset, Networks, Transaction, xdr } from '@stellar/stellar-sdk';

import type {
  DappOperationIntent,
  DappPathAsset,
  DappTransactionIntent,
} from '../../capabilities/dapp-interaction/dappTransactionIntent';
import { readReviewableSorobanOperation } from './readReviewableSorobanOperation';

function describeAsset(asset: Asset): DappPathAsset {
  return asset.isNative()
    ? Object.freeze({ code: 'XLM' })
    : Object.freeze({ code: asset.getCode(), issuer: asset.getIssuer() });
}

function positiveAmount(amount: string): boolean {
  return /^(?!0(?:\.0+)?$)\d+(?:\.\d{1,7})?$/.test(amount);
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
      (second.type === 'manageBuyOffer' || second.type === 'manageSellOffer') &&
      first.line instanceof Asset &&
      first.line.equals(second.buying);
    const operations: DappOperationIntent[] = [];
    for (const operation of transaction.operations) {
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
        if (
          transaction.operations.length !== 1 ||
          !/^(?!0(?:\.0+)?$)\d+(?:\.\d{1,7})?$/.test(operation.startingBalance)
        ) {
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
        if (
          (transaction.operations.length !== 1 && !opensOfferTrustline) ||
          !(operation.line instanceof Asset) ||
          operation.line.isNative() ||
          !/^(?!0(?:\.0+)?$)\d+(?:\.\d{1,7})?$/.test(operation.limit)
        )
          return undefined;
        const assetIssuer = operation.line.getIssuer();
        if (!assetIssuer || assetIssuer === expectedSource) return undefined;
        operations.push(
          Object.freeze({
            type: 'change-trust',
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
          transaction.operations.length !== 1 ||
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
      if (operation.type === 'manageBuyOffer' || operation.type === 'manageSellOffer') {
        const buy = operation.type === 'manageBuyOffer';
        const amount = buy ? operation.buyAmount : operation.amount;
        const offerId = operation.offerId;
        const newOffer = offerId === '0';
        const cancellation = /^0(?:[.]0{1,7})?$/.test(amount);
        if (
          envelope.type !== 'envelopeTypeTx' ||
          (transaction.operations.length !== 1 && !opensOfferTrustline) ||
          (!newOffer && !/^[1-9]\d{0,18}$/.test(offerId)) ||
          (opensOfferTrustline && !newOffer) ||
          (cancellation ? newOffer : !positiveAmount(amount)) ||
          operation.buying.equals(operation.selling)
        )
          return undefined;
        const body = envelope.v1.tx.operations[opensOfferTrustline ? 1 : 0].body;
        const price =
          body.type === 'manageBuyOffer'
            ? body.manageBuyOfferOp.price
            : body.type === 'manageSellOffer'
              ? body.manageSellOfferOp.price
              : undefined;
        if (!price || price.n <= 0 || price.d <= 0) return undefined;
        operations.push(
          Object.freeze({
            type: newOffer ? 'create-offer' : cancellation ? 'cancel-offer' : 'update-offer',
            ...(newOffer ? {} : { offerId }),
            side: buy ? 'buy' : 'sell',
            amount,
            buying: describeAsset(operation.buying),
            selling: describeAsset(operation.selling),
            price: Object.freeze({ n: price.n, d: price.d }),
          }),
        );
        continue;
      }
      if (operation.type !== 'payment') return undefined;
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
        reviewedMemo = Array.from(memoValue, byte => byte.toString(16).padStart(2, '0')).join('');
      }
    } else if (memo.type === 'text') {
      reviewedMemo =
        typeof memoValue === 'string'
          ? memoValue
          : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(memoValue as Uint8Array);
    } else if (memo.type !== 'none') return undefined;

    return Object.freeze({
      // Hash is network-passphrase-bound to the original exact XDR.
      hash: Array.from(transaction.hash(), byte => byte.toString(16).padStart(2, '0')).join(''),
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
