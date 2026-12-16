import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';
import type { SignerRecord } from '../signer/types';
import type { ReviewedTransaction } from '../transaction/ReviewedTransaction';

export function mayOfferWalletPassphrase(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  return code === 'system-auth-unavailable' || code === 'system-auth-not-enrolled' || code === 'system-auth-locked-out';
}

export type SigningAuthorizationPolicy = 'routine' | 'passphrase-required';

export type ReviewedTransactionSigningResult =
  | {
      status: 'signed';
      authorization: 'system-auth' | 'passphrase';
      signedTransactionXdrBase64: string;
    }
  | { status: 'passphrase-required' }
  | { status: 'unsupported-signer' };

export async function signReviewedTransaction(input: {
  sdk: FresnicaSdkPort;
  review: ReviewedTransaction;
  signer: SignerRecord;
  appPassphrase?: string;
  systemAuthReason?: string;
  authorizationPolicy?: SigningAuthorizationPolicy;
  // Only the consumer holding the exact biometric review may opt in.
  strictBiometricAttempt?: () => boolean;
  setBiometricSigningPending?: (pending: boolean) => void;
  networkPassphrase: string;
  isCurrent?: () => boolean;
}): Promise<ReviewedTransactionSigningResult> {
  const { sdk, review, signer } = input;

  if (signer.kind !== 'protected-software' || !signer.envelopeJson) {
    return { status: 'unsupported-signer' };
  }

  const current = () => {
    try {
      return input.isCurrent?.() !== false;
    } catch {
      return false;
    }
  };
  if (!current()) return { status: 'unsupported-signer' };

  if (
    !input.appPassphrase &&
    input.authorizationPolicy !== 'passphrase-required' &&
    input.systemAuthReason &&
    input.isCurrent &&
    input.strictBiometricAttempt?.() &&
    sdk.signReviewedWithStrictBiometrics
  ) {
    const live = () => current() && input.strictBiometricAttempt?.() === true;
    try {
      input.setBiometricSigningPending?.(true);
      const signedTransactionXdrBase64 = await sdk.signReviewedWithStrictBiometrics(
        {
          envelopeJson: signer.envelopeJson,
          expectedSignerPublicKey: signer.publicKey,
          transactionXdrBase64: review.transactionXdrBase64,
          networkPassphrase: input.networkPassphrase,
          reason: input.systemAuthReason,
        },
        live,
      );
      return live()
        ? { status: 'signed', authorization: 'system-auth', signedTransactionXdrBase64 }
        : { status: 'unsupported-signer' };
    } catch (error) {
      if (!live()) return { status: 'unsupported-signer' };
      if (mayOfferWalletPassphrase(error)) {
        return { status: 'passphrase-required' };
      }
      throw error;
    } finally {
      input.setBiometricSigningPending?.(false);
    }
  }
  if (!input.appPassphrase) {
    return { status: 'passphrase-required' };
  }

  if (!current()) return { status: 'unsupported-signer' };
  const signedTransactionXdrBase64 = await sdk.signWithPassphrase({
    envelopeJson: signer.envelopeJson,
    appPassphrase: input.appPassphrase,
    expectedSignerPublicKey: signer.publicKey,
    transactionXdrBase64: review.transactionXdrBase64,
    networkPassphrase: input.networkPassphrase,
  });

  return {
    status: 'signed',
    authorization: 'passphrase',
    signedTransactionXdrBase64,
  };
}
