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
const valid = 'android:strong-biometric-reviewed-transaction-v3:0.6.0:5c396777ef9985c221ae52956852f5ccd787cc3a';

it.each(['old-debug-marker', 'wrong-sdk', 'wrong-artifact-revision', undefined])(
  'keeps an unqualified Android build fail closed: %s',
  marker => {
    expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', {
      reviewedTransactionSigningQualification: marker,
    }, () => true)).toBeUndefined();
  },
);

it('accepts the exact qualified development marker only when explicitly enabled', async () => {
  const preview = { reviewedTransactionSigningQualification: valid.replace('transaction-v3', 'transaction-preview-v3') };
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', preview, () => true)).toBeUndefined();
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', preview, () => true, false)).toBeUndefined();
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'ios', preview, () => true, true)).toBeUndefined();
  expect(bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android',
    { reviewedTransactionSigningQualification: preview.reviewedTransactionSigningQualification + '-wrong' }, () => true, true)).toBeUndefined();
  const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', preview, () => true, true);
  await expect(strict?.hasExactEnrollment('exact-envelope', 'signer')).resolves.toBe(true);
  expect(strict?.signReviewedAuthorization).toBeUndefined();
  const revoked = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android', preview, () => false, true);
  await expect(revoked?.hasExactEnrollment('exact-envelope', 'signer')).rejects.toThrow('consent-retired');
});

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

it('cancels the matching native prompt when its exact review retires and rejects late completion', async () => {
  jest.useFakeTimers();
  try {
    let live = true;
    let finish!: (value: string) => void;
    native.signReviewedTransactionWithSystemAuth.mockClear().mockImplementationOnce(() =>
      new Promise(resolve => { finish = resolve; }));
    native.cancelReviewedTransactionSystemAuth.mockClear();
    const strict = bindQualifiedAndroidReviewedTransactionBiometrics(native, 'android',
      { reviewedTransactionSigningQualification: valid }, () => true)!;
    const pending = strict.signReviewedTransaction({
      envelopeJson: 'fixture-envelope', expectedSignerPublicKey: 'fixture-signer',
      transactionXdrBase64: 'fixture-xdr', networkPassphrase: 'fixture-testnet', reason: 'synthetic review',
    }, () => live);
    const rejected = expect(pending).rejects.toThrow('review-retired');
    await jest.advanceTimersByTimeAsync(100);
    expect(native.cancelReviewedTransactionSystemAuth).not.toHaveBeenCalled();
    const [requestId] = native.signReviewedTransactionWithSystemAuth.mock.calls[0] as unknown as [string];
    live = false;
    await jest.advanceTimersByTimeAsync(200);
    expect(native.cancelReviewedTransactionSystemAuth).toHaveBeenCalledTimes(1);
    expect(native.cancelReviewedTransactionSystemAuth).toHaveBeenCalledWith(requestId);
    live = true;
    finish('retired-signature');
    await rejected;
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
