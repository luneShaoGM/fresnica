import { createWalletReviewAuthentication } from "../walletReviewAuthentication";
import type { FresnicaSdkPort } from '../../ports/FresnicaSdkPort';
import type { SignerRecord } from '../../signer/types';
import { InMemoryPendingSubmissionRepository } from '../../../platform/persistence/memory/InMemoryPendingSubmissionRepository';
import { submitReviewedTransaction } from '../submitReviewedTransaction';
import type { TransactionGatewayPort } from '../TransactionGateway';

const networkId = 'stellar-testnet';
const networkPassphrase = 'Test SDF Network ; September 2015';
const signer: SignerRecord = {
  id: 'wallet-A-signer',
  publicKey: 'GSIGNER',
  kind: 'protected-software',
  envelopeJson: '{"protected":true}',
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const review = {
  transactionXdrBase64: 'original-reviewed-xdr',
  networkId,
  source: 'GACCOUNT_A',
  fee: '100',
};
const intent = { kind: 'claimable', key: 'claimable-A' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture() {
  const repository = new InMemoryPendingSubmissionRepository();
  const gateway = {
    loadAccountAuthorization: jest.fn(async (source: string) => ({
      address: source,
      thresholds: { low: 1, medium: 1, high: 2 },
      signers: [{ kind: 'ed25519' as const, publicKey: signer.publicKey, weight: 1 }],
    })),
    transactionHash: jest.fn(() => 'ORIGINAL_HASH'),
    submitTransaction: jest.fn(async () => ({ status: 'accepted' as const, hash: 'ORIGINAL_HASH', ledger: 123 })),
    loadTransactionOutcome: jest.fn(),
  } satisfies TransactionGatewayPort;
  const sdk = {
    hasSignerSystemAuth: jest.fn(async () => true),
    signWithSystemAuth: jest.fn(async () => 'signed-original-xdr'),
    signWithPassphrase: jest.fn(async () => 'signed-original-xdr'),
  };
  const recovery = {
    repository,
    readInvalidation: { invalidate: jest.fn() },
    now: () => new Date(),
  };
  const submit = (isCurrent: () => boolean, appPassphrase = 'test app passphrase') =>
    submitReviewedTransaction({
      gateway,
      sdk: sdk as unknown as FresnicaSdkPort,
      recovery,
      review,
      accountId: 'wallet-A',
      signer,
      thresholdLevel: 'medium',
      intent,
      networkPassphrase,
      ...(appPassphrase === undefined ? {} : { appPassphrase }),
      isCurrent,
    });
  return { repository, gateway, sdk, submit };
}

function expectNoBroadcast(f: ReturnType<typeof fixture>) {
  expect(f.gateway.submitTransaction).not.toHaveBeenCalled();
  expect(f.gateway.transactionHash).not.toHaveBeenCalled();
  expect(f.repository.findBlockingIntent(networkId, 'wallet-A', intent.key)).toBeUndefined();
}

describe('Claimable lifetime guard through shared authorization / signing / submission', () => {
  it('retiring account A during deferred ledger authorization never initiates signing or broadcast', async () => {
    const f = fixture();
    const authorization = deferred<Awaited<ReturnType<typeof f.gateway.loadAccountAuthorization>>>();
    f.gateway.loadAccountAuthorization.mockReturnValueOnce(authorization.promise);
    let selectedAccountId = 'wallet-A';
    const submitted = f.submit(() => selectedAccountId === 'wallet-A');
    expect(f.gateway.loadAccountAuthorization).toHaveBeenCalledTimes(1);

    selectedAccountId = 'wallet-B';
    authorization.resolve({
      address: review.source,
      thresholds: { low: 1, medium: 1, high: 2 },
      signers: [{ kind: 'ed25519', publicKey: signer.publicKey, weight: 1 }],
    });
    await expect(submitted).rejects.toThrow('reviewed-transaction-session-retired');
    expect(f.sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
    expect(f.sdk.signWithPassphrase).not.toHaveBeenCalled();
    expectNoBroadcast(f);
  });

  it('an enrolled signer cannot sign without an explicitly supplied passphrase', async () => {
    const f = fixture();
    await expect(f.submit(() => true, '')).resolves.toEqual({ status: 'passphrase-required' });
    expect(f.sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
    expect(f.sdk.signWithPassphrase).not.toHaveBeenCalled();
    expectNoBroadcast(f);
  });

  it('leaving the route during pending native passphrase signing discards the signed envelope before a pending row or broadcast', async () => {
    const f = fixture();
    const nativeAuth = deferred<string>();
    f.sdk.signWithPassphrase.mockReturnValueOnce(nativeAuth.promise);
    let focusEpoch = 1;
    const capturedFocusEpoch = focusEpoch;
    const submitted = f.submit(() => focusEpoch === capturedFocusEpoch);
    await Promise.resolve();
    await Promise.resolve();
    expect(f.sdk.signWithPassphrase).toHaveBeenCalledTimes(1);

    // The user navigates away, then rapidly returns. A boolean focused flag
    // would become true again; the captured epoch must remain retired.
    focusEpoch += 1;
    nativeAuth.resolve('signed-old-account-xdr');
    await expect(submitted).rejects.toThrow('reviewed-transaction-session-retired');
    expectNoBroadcast(f);
  });

  it('switching accounts while passphrase signing is pending never persists or broadcasts the retired account', async () => {
    const f = fixture();
    f.sdk.hasSignerSystemAuth.mockResolvedValue(false);
    const passphraseSigning = deferred<string>();
    f.sdk.signWithPassphrase.mockReturnValueOnce(passphraseSigning.promise);
    let selectedAccountId = 'wallet-A';
    const submitted = f.submit(() => selectedAccountId === 'wallet-A', 'app-passphrase');
    await Promise.resolve();
    await Promise.resolve();
    expect(f.sdk.signWithPassphrase).toHaveBeenCalledTimes(1);

    selectedAccountId = 'wallet-B';
    passphraseSigning.resolve('passphrase-signed-old-account-xdr');
    await expect(submitted).rejects.toThrow('reviewed-transaction-session-retired');
    expectNoBroadcast(f);
  });

  it('a callback throwing an exception also fails closed before the ledger request', async () => {
    const f = fixture();
    await expect(
      f.submit(() => {
        throw new Error('navigation-disposed');
      }),
    ).rejects.toThrow('navigation-disposed');
    expect(f.gateway.loadAccountAuthorization).not.toHaveBeenCalled();
    expectNoBroadcast(f);
  });

  it('rechecks once more immediately before writing pending even if session retires while hashing', async () => {
    const f = fixture();
    let active = true;
    f.gateway.transactionHash.mockImplementation(() => {
      active = false;
      return 'ORIGINAL_HASH';
    });
    await expect(f.submit(() => active)).rejects.toThrow('reviewed-transaction-session-retired');
    expect(f.gateway.submitTransaction).not.toHaveBeenCalled();
    expect(f.repository.findBlockingIntent(networkId, 'wallet-A', intent.key)).toBeUndefined();
  });

  it('does not silently cancel the original broadcast after a durable pending record has been written', async () => {
    const f = fixture();
    let focused = true;
    const originalCreate = f.repository.create.bind(f.repository);
    jest.spyOn(f.repository, 'create').mockImplementation(record => {
      originalCreate(record);
      focused = false;
    });
    await expect(f.submit(() => focused)).resolves.toEqual({
      status: 'submitted',
      authorization: 'passphrase',
      hash: 'ORIGINAL_HASH',
      ledger: 123,
    });
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
    expect(f.repository.get(networkId, 'ORIGINAL_HASH')?.state).toBe('confirmed');
  });

  it('a continuously valid route uses the exact signed review once', async () => {
    const f = fixture();
    await expect(f.submit(() => true)).resolves.toMatchObject({ status: 'submitted', hash: 'ORIGINAL_HASH' });
    expect(f.sdk.signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({ transactionXdrBase64: review.transactionXdrBase64 }),
    );
    expect(f.gateway.submitTransaction).toHaveBeenCalledWith('signed-original-xdr');
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });
});

describe('native wallet: reviewed, preference-bound biometrics', () => {
  function approved() {
    const f = fixture();
    const strict = jest.fn(async (_input: unknown, _valid: () => boolean) => 'strict-signed');
    const sdk = { ...f.sdk, signReviewedWithStrictBiometrics: strict } as unknown as FresnicaSdkPort;
    const attached = jest.fn(() => [signer]);
    let enabled = true;
    const wallet = createWalletReviewAuthentication(sdk, { listSignersForAccount: attached },
      { id: networkId, networkPassphrase }, () => enabled);
    const displayed = { ...review };
    wallet.prepare(displayed, 'wallet-A');
    const run = (password?: string, live: () => boolean = () => true, exact = displayed, retryOnBiometricCancel = false,
      onSubmissionHandoff?: () => void) =>
      submitReviewedTransaction({ gateway: f.gateway, sdk, recovery: { repository: f.repository,
        readInvalidation: { invalidate: jest.fn() }, now: () => new Date() }, review: exact, accountId: 'wallet-A',
        signer, thresholdLevel: 'medium', intent, networkPassphrase, walletReview: { auth: wallet, displayed, retryOnBiometricCancel },
        systemAuthReason: 'Approve this test transaction', isCurrent: live, appPassphrase: password, onSubmissionHandoff });
    return { ...f, strict, attached, run, wallet, displayed, disable: () => { enabled = false; } };
  }

  it('keeps the resumption available while awaiting biometrics but retires it before possible broadcast', async () => {
    const f = approved();
    const entered = deferred<void>();
    const signed = deferred<string>();
    const response = deferred<Awaited<ReturnType<typeof f.gateway.submitTransaction>>>();
    let captured = true;
    let foreground = true;
    f.strict.mockImplementationOnce(async () => { entered.resolve(undefined); return signed.promise; });
    f.gateway.submitTransaction.mockImplementationOnce(() => {
      expect(captured).toBe(false);
      foreground = false;
      return response.promise;
    });
    const handoff = jest.fn(() => {
      expect(f.repository.findBlockingIntent(networkId, 'wallet-A', intent.key)).toBeUndefined();
      captured = false;
    });
    const pending = f.run(undefined, () => foreground, undefined, true, handoff);
    await entered.promise;
    expect(captured).toBe(true);
    expect(handoff).not.toHaveBeenCalled();
    signed.resolve('strict-signed');
    response.resolve({ status: 'accepted', hash: 'ORIGINAL_HASH', ledger: 123 });
    await expect(pending).resolves.toMatchObject({ status: 'submitted' });
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(f.repository.get(networkId, 'ORIGINAL_HASH')?.state).toBe('confirmed');
  });

  it('signs the displayed XDR with the attested bridge, never generic system auth or wallet password', async () => {
    const f = approved();
    await expect(f.run()).resolves.toMatchObject({ status: 'submitted', authorization: 'system-auth' });
    expect(f.strict).toHaveBeenCalledWith(expect.objectContaining({ expectedSignerPublicKey: signer.publicKey,
      envelopeJson: signer.envelopeJson, transactionXdrBase64: review.transactionXdrBase64, networkPassphrase }), expect.any(Function));
    expect(f.sdk.signWithPassphrase).not.toHaveBeenCalled();
    expect(f.sdk.signWithSystemAuth).not.toHaveBeenCalled();
    await expect(f.run()).rejects.toThrow('retired');
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it.each(['system-auth-locked-out', 'system-auth-not-enrolled', 'system-auth-unavailable'])(
    '%s only requests fallback; an explicit wallet password is a separate submit', async code => {
      const f = approved();
      f.strict.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      await expect(f.run()).resolves.toEqual({ status: 'passphrase-required' });
      expectNoBroadcast(f);
      await expect(f.run('explicit')).resolves.toMatchObject({ authorization: 'passphrase' });
      expect(f.strict).toHaveBeenCalledTimes(1);
    });

  it.each(['user-cancel', 'system-auth-failed', 'system-auth-invalidated'])(
    '%s does not authorize fallback, persist or broadcast', async code => {
      const f = approved();
      f.strict.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      await expect(f.run()).rejects.toThrow(code);
      await expect(f.run('explicit-late')).rejects.toThrow('retired');
      expectNoBroadcast(f);
      expect(f.sdk.signWithPassphrase).not.toHaveBeenCalled();
    });

  it('allows a fresh explicit biometric attempt after cancellation only when the review opts in', async () => {
    const f = approved();
    f.strict.mockRejectedValueOnce(Object.assign(new Error('user-cancel'), { code: 'user-cancel' }));
    await expect(f.run(undefined, undefined, undefined, true)).rejects.toThrow('user-cancel');
    expectNoBroadcast(f);
    await expect(f.run('not-authorized')).rejects.toThrow('retired');
    expect(f.sdk.signWithPassphrase).not.toHaveBeenCalled();

    await expect(f.run(undefined, undefined, undefined, true)).resolves.toMatchObject({
      status: 'submitted',
      authorization: 'system-auth',
    });
    expect(f.strict).toHaveBeenCalledTimes(2);
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
    await expect(f.run(undefined, undefined, undefined, true)).rejects.toThrow('retired');
  });

  it.each(['active', 'retired'] as const)('tracks only the exact pending strict signing call: %s', async outcome => {
    const f = approved();
    const entered = deferred<void>();
    const signed = deferred<string>();
    let current = true;
    f.strict.mockImplementationOnce(async () => {
      entered.resolve(undefined);
      return signed.promise;
    });
    const running = f.run(undefined, () => current);
    // Ledger preflight is outside the native biometric signing interval.
    expect(f.wallet.hasBiometricSigning()).toBe(false);
    await entered.promise;
    expect(f.wallet.hasBiometricSigning()).toBe(true);
    expect(f.wallet.isBiometricSigning(f.displayed)).toBe(true);
    expect(f.wallet.isBiometricSigning({ ...f.displayed })).toBe(false);
    current = outcome === 'active';
    signed.resolve('strict-signed');
    if (current) await expect(running).resolves.toMatchObject({ status: 'submitted' });
    else {
      await expect(running).rejects.toThrow('retired');
      expectNoBroadcast(f);
    }
    expect(f.wallet.hasBiometricSigning()).toBe(false);
  });

  it('rejects an XDR substitution before calling a signer', async () => {
    const f = approved();
    await expect(f.run(undefined, () => true, { ...review, transactionXdrBase64: 'different' })).rejects.toThrow('retired');
    expect(f.strict).not.toHaveBeenCalled();
    expectNoBroadcast(f);
  });

  it('discards an in-flight signed result after the account signer is rotated', async () => {
    const f = approved();
    f.strict.mockImplementationOnce(async () => {
      f.attached.mockReturnValue([{ ...signer, envelopeJson: 'new' }]);
      return 'old';
    });
    await expect(f.run()).rejects.toThrow('retired');
    expectNoBroadcast(f);
  });

  it('honors disabling biometrics before approval', async () => {
    const f = approved(); f.disable();
    await expect(f.run()).resolves.toEqual({ status: 'passphrase-required' });
    expect(f.strict).not.toHaveBeenCalled();
    expectNoBroadcast(f);
  });
});
