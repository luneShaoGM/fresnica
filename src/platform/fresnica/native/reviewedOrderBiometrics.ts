import type { ReviewedOrderBiometrics } from '../../../capabilities/application-security/wholeTransactionProtectionGate';
import { normalizeFresnicaNativeError } from './FresnicaNativeError';
import type { NativeFresnicaModule } from './NativeFresnicaModule';

// Exact positional contract of the RN bridge (API 5). Matching this shape does NOT attest biometric policy.
// Only pair this adapter with a reviewed, pinned biometric-only native build. Neither v0.4.0 nor the
// original v0.5.0 qualifies. Never infer eligibility from method presence, arity, or a user preference.
type ExactEnrollmentBridge = Pick<NativeFresnicaModule, 'signWithSystemAuth'> & {
  hasSignerSystemAuth(envelopeJson: string, expectedSignerPublicKey: string): Promise<boolean>;
};

export function createReviewedOrderBiometrics(native: ExactEnrollmentBridge): ReviewedOrderBiometrics {
  return {
    async hasExactEnrollment(envelopeJson, expectedSignerPublicKey) {
      try {
        return await native.hasSignerSystemAuth(envelopeJson, expectedSignerPublicKey);
      } catch (error) {
        throw normalizeFresnicaNativeError(error);
      }
    },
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
