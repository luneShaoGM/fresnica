import { FeeBumpTransaction, Keypair, Networks, StrKey, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

import {
  readDappFeeBumpDebitCaps,
  type DappFeeBumpReview,
} from '../../capabilities/dapp-interaction/dappFeeBumpReview';
import { dappTransactionReviewExpiryMs } from '../../capabilities/dapp-interaction/dappTransactionIntent';
import { amount } from '../../capabilities/stellar/classicAmounts';
import { readReviewableDappTransaction } from './readReviewableDappTransaction';

function supportedNetwork(network: string) {
  return network === Networks.PUBLIC || network === Networks.TESTNET;
}

function readExactFeeBump(input: string) {
  const envelope = xdr.TransactionEnvelope.fromXDR(input, 'base64');
  return envelope.type === 'envelopeTypeTxFeeBump' && envelope.toXdr('base64') === input ? envelope : undefined;
}

function signedBy(signature: xdr.DecoratedSignature, key: Keypair, transactionHash: Uint8Array) {
  return (
    Buffer.from(signature.hint.value).equals(Buffer.from(key.signatureHint())) &&
    key.verify(transactionHash, signature.signature.value)
  );
}

// Deliberately read-only. No production wallet path offers approval for a Fee Bump yet.
// Inspect a signing-free clone of the inner *body*, never sign or return that projection.
export function readReviewableDappFeeBump(
  original: string,
  network: string,
  expectedFeePayer: string,
  nowMs = Date.now(),
): DappFeeBumpReview | undefined {
  if (!supportedNetwork(network) || !Number.isFinite(nowMs)) return undefined;
  try {
    const envelope = readExactFeeBump(original);
    if (!envelope || envelope.feeBump.signatures.length !== 0) return undefined;
    const outer = new FeeBumpTransaction(envelope, network);
    const inner = outer.innerTransaction;
    const innerV1 = envelope.feeBump.tx.innerTx.v1;
    if (
      outer.feeSource !== expectedFeePayer ||
      !StrKey.isValidEd25519PublicKey(expectedFeePayer) ||
      !StrKey.isValidEd25519PublicKey(inner.source) ||
      innerV1.tx.ext.type !== 'v0' ||
      innerV1.signatures.length !== 1 ||
      !signedBy(innerV1.signatures[0], Keypair.fromPublicKey(inner.source), inner.hash())
    )
      return undefined;
    const unsignedProjection = xdr.TransactionEnvelope.envelopeTypeTx(
      new xdr.TransactionV1Envelope({ tx: innerV1.tx, signatures: [] }),
    );
    const intent = readReviewableDappTransaction(unsignedProjection.toXdr('base64'), network, inner.source);
    if (!intent || intent.hash !== Buffer.from(inner.hash()).toString('hex')) return undefined;
    const count = BigInt(intent.operations.length);
    const bid = BigInt(outer.fee);
    const innerBid = BigInt(intent.fee);
    // CAP-15: outer rate normalized by one additional operation. The 10×
    // replacement rule is queue-specific, not an invariant of every Fee Bump.
    if (innerBid <= 0n || bid * count <= innerBid * (count + 1n)) return undefined;
    const expiry = dappTransactionReviewExpiryMs(intent);
    const minMs = Number(intent.timeBounds?.minTime) * 1_000;
    if (expiry === undefined || nowMs >= expiry || !Number.isSafeInteger(minMs) || nowMs < minMs) return undefined;
    if (intent.operations.some(op => !('destination' in op) || !StrKey.isValidEd25519PublicKey(op.destination))) {
      return undefined;
    }
    const innerDebitCaps = readDappFeeBumpDebitCaps(intent);
    if (!innerDebitCaps?.length || innerDebitCaps.some(cap => cap.asset.issuer === inner.source)) return undefined;
    return Object.freeze({
      feePayer: outer.feeSource,
      maxOuterFeeStroops: outer.fee,
      maxOuterFeeXlm: amount(bid),
      outerHash: Buffer.from(outer.hash()).toString('hex'),
      inner: intent,
      innerSignatureCount: 1,
      innerDebitCaps,
    });
  } catch {
    return undefined;
  }
}

// Compare an already supplied native SDK result. This function does not create a signature.
export function isExactFeeBumpOuterSignatureAppend(
  original: string,
  result: string,
  network: string,
  expectedFeePayer: string,
): boolean {
  if (!supportedNetwork(network)) return false;
  try {
    const before = readExactFeeBump(original);
    const after = readExactFeeBump(result);
    if (!before || !after) return false;
    const transaction = new FeeBumpTransaction(before, network);
    if (transaction.feeSource !== expectedFeePayer || !StrKey.isValidEd25519PublicKey(expectedFeePayer)) return false;
    const prev = before.feeBump.signatures;
    const next = after.feeBump.signatures;
    if (
      before.feeBump.tx.toXdr('base64') !== after.feeBump.tx.toXdr('base64') ||
      next.length !== prev.length + 1 ||
      prev.some((signature, index) => signature.toXdr('base64') !== next[index].toXdr('base64'))
    )
      return false;
    const key = Keypair.fromPublicKey(expectedFeePayer);
    const domain = transaction.hash();
    return prev.every(signature => !signedBy(signature, key, domain)) && signedBy(next[prev.length], key, domain);
  } catch {
    return false;
  }
}
