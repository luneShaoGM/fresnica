import type { ReviewedTransactionBiometrics } from '../../../capabilities/application-security/wholeTransactionProtectionGate';
import { FRESNICA_SDK_COMPATIBILITY } from '../compatibility';
import { normalizeFresnicaNativeError } from './FresnicaNativeError';
import type { NativeFresnicaModule } from './NativeFresnicaModule';

// Exact positional contract of the RN bridge (API 5). Matching this shape does NOT attest biometric policy.
// Only pair this adapter with a reviewed, pinned biometric-only native build. Neither v0.4.0 nor the
// original v0.5.0 qualifies. Never infer eligibility from method presence, arity, or a user preference.
type ExactEnrollmentBridge = Pick<NativeFresnicaModule, 'signWithSystemAuth' | 'hasSignerSystemAuth'> &
  Partial<Pick<NativeFresnicaModule, 'signSorobanAuthorizationXdrWithSystemAuth'>>;

type ReviewedAndroidBridge = ExactEnrollmentBridge & Partial<Pick<NativeFresnicaModule,
  'registerSignersSystemAuth' | 'initializeReviewedSigningDomainIfAbsent' | 'getReviewedSigningEnrollmentReceipt' | 'signReviewedTransactionWithSystemAuth' | 'cancelReviewedTransactionSystemAuth'
>>;

let reviewedRequestId = 0;
const reviewLivenessIntervalMs = 100;

// The Android native build must emit this marker only after independently verifying a qualified artifact pair.
export function bindQualifiedAndroidReviewedTransactionBiometrics(
  native: ReviewedAndroidBridge,
  platform: string,
  nativeBuild: { reviewedTransactionSigningQualification?: unknown } | undefined,
  isAuthorized: () => boolean | Promise<boolean>,
  allowQualifiedDevelopmentPreview = false,
): ReviewedTransactionBiometrics | undefined {
  const qualification = nativeBuild?.reviewedTransactionSigningQualification;
  const expected = `android:strong-biometric-reviewed-transaction-v3:${FRESNICA_SDK_COMPATIBILITY.nativeSdkVersion}:${FRESNICA_SDK_COMPATIBILITY.adapterSourceRevision}`;
  // Only a separately qualified native development build may emit this preview marker.
  const preview = `android:strong-biometric-reviewed-transaction-preview-v3:${FRESNICA_SDK_COMPATIBILITY.nativeSdkVersion}:${FRESNICA_SDK_COMPATIBILITY.adapterSourceRevision}`;
  const qualified = qualification === expected || (allowQualifiedDevelopmentPreview && qualification === preview);
  const sign = native.signReviewedTransactionWithSystemAuth;
  const cancel = native.cancelReviewedTransactionSystemAuth;
  if (platform !== 'android' || !qualified || typeof sign !== 'function' ||
      typeof native.registerSignersSystemAuth !== 'function' ||
      typeof native.getReviewedSigningEnrollmentReceipt !== 'function' ||
      typeof native.initializeReviewedSigningDomainIfAbsent !== 'function' ||
      typeof cancel !== 'function') return undefined;
  const strict = createReviewedTransactionBiometrics(native);
  const check = async () => {
    if (!(await isAuthorized())) {
      throw Object.assign(new Error('reviewed-signing-consent-retired'), { code: 'system-auth-not-enrolled' });
    }
  };
  return {
    async hasExactEnrollment(envelopeJson, expectedSignerPublicKey) {
      await check();
      const enrolled = await strict.hasExactEnrollment(envelopeJson, expectedSignerPublicKey);
      await check();
      return enrolled;
    },
    async signReviewedTransaction(input, isCurrent) {
      await check();
      const current = () => {
        try {
          return isCurrent?.() !== false;
        } catch {
          return false;
        }
      };
      if (!current()) throw new Error('review-retired');
      const requestId = String(++reviewedRequestId);
      let retired = false;
      // The owner supplies a liveness predicate rather than a subscription. Watch it only
      // while Android owns a prompt; retain the signing lease until the native promise settles.
      const timer = setInterval(() => {
        if (current()) return;
        retired = true;
        clearInterval(timer);
        void Promise.resolve().then(() => cancel.call(native, requestId)).catch(() => {});
      }, reviewLivenessIntervalMs);
      let signed: string;
      try {
        signed = await sign.call(native, requestId, input.envelopeJson,
          input.expectedSignerPublicKey, input.transactionXdrBase64, input.networkPassphrase, input.reason);
      } catch (error) {
        throw normalizeFresnicaNativeError(error);
      } finally {
        clearInterval(timer);
      }
      await check();
      if (retired || !current()) throw new Error('review-retired');
      return signed;
    },
  };
}

export function createReviewedTransactionBiometrics(
  native: ExactEnrollmentBridge,
  verified?: Readonly<{ detachedAuthorization: true }>,
): ReviewedTransactionBiometrics {
  const signDetached = verified?.detachedAuthorization ? native.signSorobanAuthorizationXdrWithSystemAuth : undefined;
  return {
    async hasExactEnrollment(envelopeJson, expectedSignerPublicKey) {
      try {
        return await native.hasSignerSystemAuth(envelopeJson, expectedSignerPublicKey);
      } catch (error) {
        throw normalizeFresnicaNativeError(error);
      }
    },
    signReviewedAuthorization: signDetached
      ? async input => {
          try {
            return await signDetached.call(
              native,
              input.envelopeJson,
              input.expectedSignerPublicKey,
              input.authorizationEntryXdrBase64,
              input.networkPassphrase,
              input.reason,
            );
          } catch (error) {
            throw normalizeFresnicaNativeError(error);
          }
        }
      : undefined,
    async signReviewedTransaction(input) {
      try {
        return await native.signWithSystemAuth(
          input.envelopeJson,
          input.expectedSignerPublicKey,
          input.transactionXdrBase64,
          input.networkPassphrase,
          input.reason,
        );
      } catch (error) {
        throw normalizeFresnicaNativeError(error);
      }
    },
  };
}
