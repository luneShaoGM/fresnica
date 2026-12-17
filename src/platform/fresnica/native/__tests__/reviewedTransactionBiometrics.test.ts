import { bindQualifiedAndroidReviewedTransactionBiometrics } from '../reviewedTransactionBiometrics';

const native = {
  hasSignerSystemAuth: jest.fn(async () => true),
  signWithSystemAuth: jest.fn(async () => 'legacy-not-used'),
  registerSignersSystemAuth: jest.fn(async () => true),
  initializeReviewedSigningDomainIfAbsent: jest.fn(async () => true),
  getReviewedSigningEnrollmentReceipt: jest.fn(async () => 'a'.repeat(64)),
  signReviewedTransactionWithSystemAuth: jest.fn(async () => 'synthetic-signed'),
  cancelReviewedTransactionSystemAuth: jest.fn(async () => true),
  signSorobanAuthorizationXdrWithSystemAuth: jest.fn(async () => 'not-promoted'),
};
const valid = 'android:strong-biometric-reviewed-transaction-v3:0.5.2:5c5d52e53212fa269cf9de55895b517fb7aa605e';

it.each(['old-debug-marker', 'wrong-sdk', 'wrong-artifact-revision', undefined])(
  'keeps an unqualified Android build fail closed: %s',
  marker => {
    expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', {
      reviewedTransactionSigningQualification: marker,
    }, () => true)).toBeUndefined();
  },
);

it('requires Android and never promotes detached authorization', async () => {
  const marker = { reviewedTransactionSigningQualification: valid };
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'ios', marker, () => true)).toBeUndefined();
  const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', marker, () => true);
  await expect(strict?.hasExactEnrollment('exact-envelope', 'signer')).resolves.toBe(true);
  expect(native.hasSignerSystemAuth).toHaveBeenCalledWith('exact-envelope', 'signer');
  expect(strict?.signReviewedAuthorization).toBeUndefined();
  expect(native.signSorobanAuthorizationXdrWithSystemAuth).not.toHaveBeenCalled();
});

it('does not consult existing device enrollment until the new explicit consent exists', async () => {
  native.hasSignerSystemAuth.mockClear();
  const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android',
    { reviewedTransactionSigningQualification: valid }, () => false);
  await expect(strict?.hasExactEnrollment('exact-envelope', 'signer')).rejects.toThrow('consent-retired');
  expect(native.hasSignerSystemAuth).not.toHaveBeenCalled();
});

it('does not return a late native signature if consent retired while the prompt was open', async () => {
  let consent = true;
  native.signReviewedTransactionWithSystemAuth.mockImplementationOnce(async () => {
    consent = false;
    return 'synthetic-signed';
  });
  const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android',
    { reviewedTransactionSigningQualification: valid }, () => consent);
  await expect(strict?.signReviewedTransaction({
    envelopeJson: 'fixture-envelope', expectedSignerPublicKey: 'fixture-signer', transactionXdrBase64: 'fixture-xdr',
    networkPassphrase: 'fixture-testnet', reason: 'synthetic review',
  })).rejects.toThrow('consent-retired');
});

it('keeps a legacy bridge disabled even with a matching qualification string', () => {
  const legacy = { hasSignerSystemAuth: native.hasSignerSystemAuth, signWithSystemAuth: native.signWithSystemAuth };
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(legacy, 'android',
    { reviewedTransactionSigningQualification: valid }, () => true)).toBeUndefined();
  expect(native.signWithSystemAuth).not.toHaveBeenCalled();
});

it('does not open a native prompt if the exact review retires while consent is checked', async () => {
  native.signReviewedTransactionWithSystemAuth.mockClear();
  let finish!: (value: boolean) => void;
  const inFlight = new Promise<boolean>(resolve => { finish = resolve; });
  const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android',
    { reviewedTransactionSigningQualification: valid }, () => inFlight);
  const request = strict!.signReviewedTransaction({
    envelopeJson: 'fixture-envelope', expectedSignerPublicKey: 'fixture-signer', transactionXdrBase64: 'fixture-xdr',
    networkPassphrase: 'fixture-testnet', reason: 'synthetic review',
  }, () => false);
  finish(true);
  await expect(request).rejects.toThrow('review-retired');
  expect(native.signReviewedTransactionWithSystemAuth).not.toHaveBeenCalled();
});
