import { isWalletBiometricCancellation, type WalletReviewBinding } from './walletReviewAuthentication';
import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';
import type { TransactionGatewayPort } from './TransactionGateway';
import { resolveLocalSigner } from '../ledger-authorization/resolveLocalSigner';
import type { StellarThresholdLevel } from '../ledger-authorization/types';
import type { SignerRecord } from '../signer/types';
import { signReviewedTransaction } from '../signing/signReviewedTransaction';
import { assertReviewedTransactionFresh } from './assertReviewedTransactionFresh';
import type { ReviewedTransaction } from './ReviewedTransaction';
import {
  pendingSubmissionId,
  type PendingSubmissionDependencies,
  type TransactionIntentIdentity,
} from './pendingSubmission';

export type SubmitReviewedTransactionResult =
  | {
      status: 'submitted';
      authorization: 'system-auth' | 'passphrase';
      hash: string;
      ledger?: number;
    }
  | { status: 'passphrase-required' }
  | { status: 'unsupported-signer' }
  | {
      status: 'authorization-blocked';
      reason: 'watch-only' | 'insufficient-weight' | 'unsupported-multisig';
      requiredWeight: number;
      availableWeight: number;
    }
  | { status: 'rejected'; transactionHash: string; resultCode?: string }
  | {
      status: 'uncertain';
      transactionHash: string;
      reason?: 'pending-reconciliation';
    };

export async function submitReviewedTransaction(input: {
  gateway: TransactionGatewayPort;
  sdk: FresnicaSdkPort;
  review: ReviewedTransaction;
  accountId: string;
  intent: TransactionIntentIdentity;
  recovery: PendingSubmissionDependencies;
  signer: SignerRecord;
  thresholdLevel: StellarThresholdLevel;
  appPassphrase?: string;
  systemAuthReason?: string;
  walletReview?: WalletReviewBinding;
  networkPassphrase: string;
  // Optional for existing consumers. S11 Claimable always supplies a live
  // route/account lifetime guard before reaching any signing or broadcast.
  isCurrent?: () => boolean;
}): Promise<SubmitReviewedTransactionResult> {
  const binding = input.walletReview?.auth?.bind(input.walletReview.displayed, input.review, input.accountId,
    input.signer, input.networkPassphrase, !input.appPassphrase);
  if (binding && !input.isCurrent) throw new Error('reviewed-transaction-session-retired');
  const current = () => (!input.isCurrent || input.isCurrent()) && (!binding || binding.current());
  const assertCurrent = () => {
    if (!current()) throw new Error('reviewed-transaction-session-retired');
  };
  assertCurrent();
  assertReviewedTransactionFresh(input.review, Math.floor(Date.now() / 1000));

  const blockingSubmission = input.recovery.repository.findBlockingIntent(
    input.review.networkId,
    input.accountId,
    input.intent.key,
  );
  if (blockingSubmission) {
    invalidateLedgerReads(input, blockingSubmission.transactionHash);
    return {
      status: 'uncertain',
      transactionHash: blockingSubmission.transactionHash,
      reason: 'pending-reconciliation',
    };
  }

  const authorization = await input.gateway.loadAccountAuthorization(input.review.source);
  assertCurrent();
  const resolution = resolveLocalSigner(authorization, [input.signer.publicKey], input.thresholdLevel);

  if (resolution.status !== 'ready') {
    return {
      status: 'authorization-blocked',
      reason: resolution.status,
      requiredWeight: resolution.requiredWeight,
      availableWeight: resolution.availableWeight,
    };
  }

  assertReviewedTransactionFresh(input.review, Math.floor(Date.now() / 1000));
  const liveReview = () => current() && (input.review.expiresAtUnixSeconds === undefined || Date.now() < input.review.expiresAtUnixSeconds * 1000);
  const signing = await signReviewedTransaction({
    sdk: input.sdk,
    review: input.review,
    signer: input.signer,
    ...(input.appPassphrase === undefined ? {} : { appPassphrase: input.appPassphrase }),
    systemAuthReason: binding?.reason ?? input.systemAuthReason,
    networkPassphrase: input.networkPassphrase,
    ...(input.isCurrent === undefined ? {} : { isCurrent: liveReview }),
    ...(binding && input.isCurrent
      ? { strictBiometricAttempt: binding.prefers, setBiometricSigningPending: binding.setBiometricSigningPending }
      : {}),
  }).catch((error: unknown) => {
    // A rejected wallet password can be re-entered for the same current review.
    // Neither cancelling a biometric nor an opaque native failure grants fallback.
    if (input.appPassphrase && error && typeof error === 'object' && 'code' in error &&
        error.code === 'invalid-passcode') binding?.allowPassword();
    if (!input.appPassphrase && input.walletReview?.retryOnBiometricCancel &&
        isWalletBiometricCancellation(error) && liveReview()) binding?.allowBiometricRetry();
    throw error;
  });
  // Native authorization/signing may have waited while the route or account
  // changed. Discard signed bytes before computing a hash or persisting intent.
  assertCurrent();
  assertReviewedTransactionFresh(input.review, Math.floor(Date.now() / 1000));
  if (signing.status !== 'signed') {
    if (signing.status === 'passphrase-required') binding?.allowPassword();
    return signing;
  }

  if (signing.authorization === 'system-auth' && !binding?.prefers()) {
    throw new Error('reviewed-transaction-session-retired');
  }
  const transactionHash = input.gateway.transactionHash(signing.signedTransactionXdrBase64);
  const startedAt = input.recovery.now();
  // Last cancellable boundary: after this point the pending intent must
  // remain durable and the existing uncertain/check-only recovery applies.
  assertCurrent();
  try {
    input.recovery.repository.create({
      id: pendingSubmissionId(input.review.networkId, transactionHash),
      networkId: input.review.networkId,
      accountId: input.accountId,
      sourceAddress: input.review.source,
      transactionHash,
      intentKind: input.intent.kind,
      intentKey: input.intent.key,
      state: 'submitting',
      createdAt: startedAt,
      updatedAt: startedAt,
    });
  } catch (error) {
    const concurrentSubmission = input.recovery.repository.findBlockingIntent(
      input.review.networkId,
      input.accountId,
      input.intent.key,
    );
    if (concurrentSubmission) {
      invalidateLedgerReads(input, concurrentSubmission.transactionHash);
      return {
        status: 'uncertain',
        transactionHash: concurrentSubmission.transactionHash,
        reason: 'pending-reconciliation',
      };
    }
    throw error;
  }

  // The original hash is durably stored as 'submitting' before any broadcast.
  // Once this boundary is crossed, even a local Realm write failure is NOT a
  // safe-to-retry error. Preserve the original hash for check-only recovery.
  try {
    const submission = await input.gateway.submitTransaction(signing.signedTransactionXdrBase64);
    const completedAt = input.recovery.now();

    if (submission.status === 'accepted') {
      if (submission.hash !== transactionHash) {
        invalidateLedgerReads(input, transactionHash);
        input.recovery.repository.markUncertain(input.review.networkId, transactionHash, completedAt);
        return { status: 'uncertain', transactionHash };
      }
      invalidateLedgerReads(input, transactionHash);
      input.recovery.repository.markConfirmed(input.review.networkId, transactionHash, completedAt, submission.ledger);
      return {
        status: 'submitted',
        authorization: signing.authorization,
        hash: transactionHash,
        ...(submission.ledger === undefined ? {} : { ledger: submission.ledger }),
      };
    }

    if (submission.transactionHash !== transactionHash) {
      invalidateLedgerReads(input, transactionHash);
      input.recovery.repository.markUncertain(input.review.networkId, transactionHash, completedAt);
      return { status: 'uncertain', transactionHash };
    }

    if (submission.status === 'rejected') {
      input.recovery.repository.markRejected(
        input.review.networkId,
        transactionHash,
        completedAt,
        submission.resultCode,
      );
      return submission;
    }

    invalidateLedgerReads(input, transactionHash);
    input.recovery.repository.markUncertain(input.review.networkId, transactionHash, completedAt);
    return submission;
  } catch {
    // Best effort only: if Realm is unavailable, the original 'submitting'
    // record remains unresolved and continues to block its economic intent.
    try {
      input.recovery.repository.markUncertain(input.review.networkId, transactionHash, input.recovery.now());
    } catch {
      // The persisted 'submitting' record is already a blocking state.
    }
    try {
      invalidateLedgerReads(input, transactionHash);
    } catch {
      // An invalidation error cannot justify broadcasting again.
    }
    return { status: 'uncertain', transactionHash };
  }
}

function invalidateLedgerReads(
  input: Pick<Parameters<typeof submitReviewedTransaction>[0], 'accountId' | 'review' | 'recovery'>,
  transactionHash: string,
): void {
  input.recovery.readInvalidation.invalidate({
    networkId: input.review.networkId,
    accountId: input.accountId,
    transactionHash,
  });
}
