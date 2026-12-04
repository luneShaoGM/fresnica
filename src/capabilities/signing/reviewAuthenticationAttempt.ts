// One instance is held privately by the exact review; it carries no proof across requests.
export function createReviewAuthenticationAttempt() {
  let state: 'fresh' | 'biometric' | 'fallback' | 'password' = 'fresh';
  return {
    beginBiometrics() {
      if (state !== 'fresh') return false;
      state = 'biometric';
      return true;
    },
    offerPassword() {
      if (state === 'biometric') state = 'fallback';
    },
    beginPassword() {
      if (state !== 'fallback') return false;
      state = 'password';
      return true;
    },
    passwordRejected(error: unknown) {
      if (state === 'password' && error && typeof error === 'object' && 'code' in error && error.code === 'invalid-passcode') state = 'fallback';
    },
  };
}
