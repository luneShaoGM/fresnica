import type { FresnicaSdkPort } from '../../ports/FresnicaSdkPort';
import type { SignerRecord } from '../../signer/types';
import { createWholeTransactionProtectionGate } from '../wholeTransactionProtectionGate';

const exact = {
  envelopeJson: '{"envelope":"original"}',
  expectedSignerPublicKey: 'GFIXTURE',
  transactionXdrBase64: 'AAAA',
  networkPassphrase: 'Test SDF Network ; September 2015',
};
const requests = {
  passphrase: { ...exact, appPassphrase: 'fixture only' },
  biometric: { ...exact, reason: 'Confirm reviewed transfer' },
};

function fixture() {
  const signer = {
    id: 'signer',
    kind: 'protected-software',
    publicKey: exact.expectedSignerPublicKey,
    envelopeJson: exact.envelopeJson,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  } satisfies SignerRecord;
  const listSigners = jest.fn(() => [signer]);
  const signWithPassphrase = jest.fn(async (_: typeof requests.passphrase) => 'signed');
  const signWithSystemAuth = jest.fn(async (_: typeof requests.biometric) => 'signed');
  const native = { signWithPassphrase, signWithSystemAuth };
  const gate = createWholeTransactionProtectionGate();
  const sdk = gate.bind(native as unknown as FresnicaSdkPort, { listSigners });
  return { signer, listSigners, native, sdk, gate };
}

it('holds the lease until an exact native whole-transaction attempt settles across bound runtimes', async () => {
  const { gate, sdk, native, listSigners } = fixture();
  let ready!: (result: string) => void;
  native.signWithSystemAuth.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        ready = resolve;
      }),
  );
  const inFlight = sdk.signWithSystemAuth(requests.biometric);
  expect(native.signWithSystemAuth).toHaveBeenCalledWith(requests.biometric);
  const update = jest.fn(async () => undefined);
  const other = gate.bind(native as unknown as FresnicaSdkPort, { listSigners });
  await expect(gate.runExclusive(update)).rejects.toThrow('protection-busy');
  expect(update).not.toHaveBeenCalled();
  ready('signed');
  await expect(inFlight).resolves.toBe('signed');
  await expect(gate.runExclusive(update)).resolves.toBeUndefined();
  await expect(other.signWithPassphrase(requests.passphrase)).resolves.toBe('signed');
});

it('never invokes the native signer during protection updates and rejects an old ciphertext after commit', async () => {
  const { gate, sdk, native, signer, listSigners } = fixture();
  const newEnvelope = '{"envelope":"updated"}';
  await gate.runExclusive(async () => {
    await expect(sdk.signWithPassphrase(requests.passphrase)).rejects.toThrow('protection-busy');
    await expect(sdk.signWithSystemAuth(requests.biometric)).rejects.toThrow('protection-busy');
    listSigners.mockReturnValue([{ ...signer, envelopeJson: newEnvelope }]);
  });
  await expect(sdk.signWithPassphrase(requests.passphrase)).rejects.toThrow('signing-protection-changed');
  await expect(sdk.signWithSystemAuth(requests.biometric)).rejects.toThrow('signing-protection-changed');
  expect(native.signWithPassphrase).not.toHaveBeenCalled();
  expect(native.signWithSystemAuth).not.toHaveBeenCalled();
  await expect(sdk.signWithPassphrase({ ...requests.passphrase, envelopeJson: newEnvelope })).resolves.toBe('signed');
});

it('discards the result if the exact protected signer has changed while signing; the gate is then freed', async () => {
  const { gate, sdk, native, listSigners } = fixture();
  native.signWithPassphrase.mockImplementationOnce(async () => {
    listSigners.mockReturnValue([]);
    return 'signed';
  });
  await expect(sdk.signWithPassphrase(requests.passphrase)).rejects.toThrow('signing-protection-changed');
  await expect(gate.runExclusive(async () => 'ready')).resolves.toBe('ready');
});

it('releases the lease on cancellation and never falls through to password', async () => {
  const { gate, sdk, native } = fixture();
  native.signWithSystemAuth.mockRejectedValueOnce(new Error('system-auth-cancelled'));
  await expect(sdk.signWithSystemAuth(requests.biometric)).rejects.toThrow('system-auth-cancelled');
  expect(native.signWithPassphrase).not.toHaveBeenCalled();
  await expect(gate.runExclusive(async () => 'ready')).resolves.toBe('ready');
});

it('rejects a second biometric request until the old native prompt finishes and requires a fresh retry', async () => {
  const { sdk, gate, native, listSigners } = fixture();
  let settle!: (error: Error) => void;
  native.signWithSystemAuth.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        settle = reject;
      }),
  );
  const retired = sdk.signWithSystemAuth(requests.biometric);
  const other = gate.bind(native as unknown as FresnicaSdkPort, { listSigners });
  const newer = { ...requests.biometric, transactionXdrBase64: 'BBBB' };
  await expect(other.signWithSystemAuth(newer)).rejects.toThrow('authentication-in-progress');
  expect(native.signWithSystemAuth).toHaveBeenCalledTimes(1);
  expect(native.signWithPassphrase).not.toHaveBeenCalled();
  const retirement = expect(retired).rejects.toThrow('system-auth-cancelled');
  settle(new Error('system-auth-cancelled'));
  await retirement;
  expect(native.signWithSystemAuth).toHaveBeenCalledTimes(1);
  await expect(other.signWithSystemAuth(newer)).resolves.toBe('signed');
  expect(native.signWithSystemAuth).toHaveBeenLastCalledWith(newer);
});

it('holds one non-queued biometric lease starting with exact enrollment, including across network runtimes', async () => {
  const { native, gate, listSigners } = fixture();
  let settle!: (enrolled: boolean) => void;
  const strict = {
    signReviewedTransaction: native.signWithSystemAuth,
    hasExactEnrollment: jest.fn(
      () =>
        new Promise<boolean>(resolve => {
          settle = resolve;
        }),
    ),
  };
  const one = gate.bind(native as unknown as FresnicaSdkPort, { listSigners }, strict);
  const two = gate.bind(native as unknown as FresnicaSdkPort, { listSigners }, strict);
  const first = one.signReviewedWithStrictBiometrics!(requests.biometric, () => true);
  await expect(two.signReviewedWithStrictBiometrics!(requests.biometric, () => true)).rejects.toThrow(
    'authentication-in-progress',
  );
  await expect(gate.runExclusive(async () => {})).rejects.toThrow('protection-busy');
  expect(strict.hasExactEnrollment).toHaveBeenCalledTimes(1);
  expect(strict.hasExactEnrollment).toHaveBeenCalledWith(exact.envelopeJson, exact.expectedSignerPublicKey);
  expect(native.signWithSystemAuth).not.toHaveBeenCalled();
  settle(false);
  await expect(first).rejects.toMatchObject({ code: 'system-auth-not-enrolled' });
  expect(native.signWithSystemAuth).not.toHaveBeenCalled();
  await expect(gate.runExclusive(async () => 'ready')).resolves.toBe('ready');
});
