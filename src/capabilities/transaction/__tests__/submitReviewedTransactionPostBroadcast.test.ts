import type { FresnicaSdkPort } from '../../ports/FresnicaSdkPort';
import type { SignerRecord } from '../../signer/types';
import { InMemoryPendingSubmissionRepository } from '../../../platform/persistence/memory/InMemoryPendingSubmissionRepository';
import { reconcilePendingSubmissions } from '../reconcilePendingSubmissions';
import type { TransactionReconciliationResult, TransactionSubmissionResult } from '../submission';
import { submitReviewedTransaction } from '../submitReviewedTransaction';
import type { TransactionGatewayPort } from '../TransactionGateway';

const network = { id: 'stellar-testnet', networkPassphrase: 'Test SDF Network ; September 2015' };
const signer: SignerRecord = {
  id: 'one',
  publicKey: 'GSIGNER',
  kind: 'protected-software',
  envelopeJson: '{"protected":true}',
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const review = {
  transactionXdrBase64: 'reviewed-xdr',
  networkId: network.id,
  source: 'GSOURCE',
  fee: '100',
};
const intent = { kind: 'path-payment', key: '["path-payment","intent"]' };

function fixture() {
  const repository = new InMemoryPendingSubmissionRepository();
  const readInvalidation = { invalidate: jest.fn() };
  const gateway = {
    loadAccountAuthorization: jest.fn(async (address: string) => ({
      address,
      thresholds: { low: 1, medium: 1, high: 2 },
      signers: [{ kind: 'ed25519' as const, publicKey: signer.publicKey, weight: 1 }],
    })),
    transactionHash: jest.fn(() => 'ORIGINAL_HASH'),
    submitTransaction: jest.fn(async (): Promise<TransactionSubmissionResult> => ({
      status: 'accepted',
      hash: 'ORIGINAL_HASH',
      ledger: 123,
    })),
    loadTransactionOutcome: jest.fn(async (): Promise<TransactionReconciliationResult> => ({
      status: 'confirmed' as const,
      transactionHash: 'ORIGINAL_HASH',
      ledger: 123,
    })),
  } satisfies TransactionGatewayPort;
  const sdk = {
    hasSignerSystemAuth: jest.fn(async () => true),
    signWithPassphrase: jest.fn(async () => 'signed-xdr'),
  } as unknown as FresnicaSdkPort;
  const recovery = { repository, readInvalidation, now: () => new Date(), onTerminalConflict: jest.fn() };
  const submit = () =>
    submitReviewedTransaction({
      appPassphrase: 'test app passphrase',
      gateway,
      sdk,
      review,
      accountId: 'wallet-one',
      intent,
      recovery,
      signer,
      thresholdLevel: 'medium',
      networkPassphrase: network.networkPassphrase,
    });
  return { repository, readInvalidation, gateway, submit, recovery };
}

describe('shared submission when the network already returned but local persistence fails', () => {
  it('keeps the original accepted hash uncertain (check-only) when the confirmation write fails', async () => {
    const { repository, gateway, submit, recovery } = fixture();
    const failingWrite = jest.spyOn(repository, 'recordOutcome').mockImplementationOnce(() => {
      throw new Error('realm-write-failed');
    });
    await expect(submit()).resolves.toEqual({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
    expect(repository.findBlockingIntent(network.id, 'wallet-one', intent.key)).toMatchObject({
      transactionHash: 'ORIGINAL_HASH',
    });
    await expect(submit()).resolves.toEqual({
      status: 'uncertain',
      transactionHash: 'ORIGINAL_HASH',
      reason: 'pending-reconciliation',
    });
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
    failingWrite.mockRestore();
    await reconcilePendingSubmissions({
      gateway,
      repository,
      readInvalidation: recovery.readInvalidation,
      networkId: network.id,
    });
    expect(repository.get(network.id, 'ORIGINAL_HASH')).toMatchObject({ state: 'confirmed', ledger: 123 });
  });

  it('retains a blocking submitting row when all post-broadcast Realm writes fail', async () => {
    const { repository, gateway, submit } = fixture();
    jest.spyOn(repository, 'recordOutcome').mockImplementation(() => {
      throw new Error('realm-closed');
    });
    await expect(submit()).resolves.toEqual({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    expect(repository.get(network.id, 'ORIGINAL_HASH')).toMatchObject({ state: 'submitting' });
    await expect(submit()).resolves.toMatchObject({
      status: 'uncertain',
      transactionHash: 'ORIGINAL_HASH',
      reason: 'pending-reconciliation',
    });
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('uses the original hash and does not claim rejection when the rejection write fails', async () => {
    const { repository, gateway, submit } = fixture();
    gateway.submitTransaction.mockImplementationOnce(async () => ({
      status: 'rejected' as const,
      transactionHash: 'ORIGINAL_HASH',
      resultCode: 'tx_bad_seq',
    }));
    jest.spyOn(repository, 'recordOutcome').mockImplementationOnce(() => {
      throw new Error('realm-write-failed');
    });
    await expect(submit()).resolves.toEqual({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    expect(repository.findBlockingIntent(network.id, 'wallet-one', intent.key)).toBeDefined();
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('preserves check-only recovery if the uncertainty write fails after an unknown response', async () => {
    const { repository, gateway, submit } = fixture();
    gateway.submitTransaction.mockImplementationOnce(async () => ({
      status: 'uncertain' as const,
      transactionHash: 'ORIGINAL_HASH',
    }));
    jest.spyOn(repository, 'recordOutcome').mockImplementationOnce(() => {
      throw new Error('realm-write-failed');
    });
    await expect(submit()).resolves.toEqual({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    expect(repository.findBlockingIntent(network.id, 'wallet-one', intent.key)).toBeDefined();
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('keeps the original hash uncertain if post-broadcast ledger invalidation fails', async () => {
    const { repository, readInvalidation, gateway, submit } = fixture();
    readInvalidation.invalidate.mockImplementation(() => {
      throw new Error('read-invalidation-failed');
    });
    await expect(submit()).resolves.toEqual({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    expect(repository.findBlockingIntent(network.id, 'wallet-one', intent.key)).toBeDefined();
    expect(gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function concurrentSubmission() {
  const { gateway, repository, recovery, submit } = fixture();
  const sending = deferred<TransactionSubmissionResult>();
  const checking = deferred<TransactionReconciliationResult>();
  const started = deferred<void>();
  gateway.submitTransaction.mockImplementationOnce(() => {
    started.resolve();
    return sending.promise;
  });
  gateway.loadTransactionOutcome.mockReturnValueOnce(checking.promise);
  const submitted = submit();
  await started.promise;
  const reconciled = reconcilePendingSubmissions({ gateway, ...recovery, networkId: network.id });
  expect(gateway.loadTransactionOutcome).toHaveBeenCalledTimes(1);
  return { sending, checking, submitted, reconciled, repository, gateway, recovery };
}

describe('overlapping submission and exact-hash lookup', () => {
  const transactionHash = 'ORIGINAL_HASH';
  const accepted = { status: 'accepted', hash: transactionHash, ledger: 123 } as const;
  const rejected = { status: 'rejected', transactionHash, resultCode: 'tx_bad_seq' } as const;
  const confirmed = { status: 'confirmed', transactionHash, ledger: 123 } as const;
  const submitted = { status: 'submitted', hash: transactionHash, authorization: 'passphrase', ledger: 123 };

  it.each([
    { response: accepted, expected: submitted, status: 'confirmed' },
    { response: rejected, expected: rejected, status: 'rejected' },
  ])('ignores a late unknown lookup after $status', async ({ response, expected, status }) => {
    const f = await concurrentSubmission();
    f.sending.resolve(response);
    await expect(f.submitted).resolves.toEqual(expected);
    const terminal = f.repository.get(network.id, transactionHash);
    f.checking.resolve({ status: 'still-unknown', transactionHash });
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status }]);
    expect(f.repository.get(network.id, transactionHash)).toEqual(terminal);
    expect(f.repository.findBlockingIntent(network.id, 'wallet-one', intent.key)).toBeUndefined();
    expect(f.repository.listUnresolved()).toEqual([]);
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
    expect(f.recovery.onTerminalConflict).not.toHaveBeenCalled();
  });

  it.each([
    { lookup: confirmed, expected: submitted },
    { lookup: rejected, expected: rejected },
  ])('returns the stored $lookup.status outcome after a late uncertain submission', async ({ lookup, expected }) => {
    const f = await concurrentSubmission();
    f.checking.resolve(lookup);
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status: lookup.status }]);
    f.sending.resolve({ status: 'uncertain', transactionHash });
    await expect(f.submitted).resolves.toEqual(expected);
    expect(f.repository.listUnresolved()).toEqual([]);
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
    expect(f.recovery.onTerminalConflict).not.toHaveBeenCalled();
  });

  it('returns the confirmed result when transport and the late best-effort write fail', async () => {
    const f = await concurrentSubmission();
    f.checking.resolve(confirmed);
    await f.reconciled;
    jest.spyOn(f.repository, 'recordOutcome').mockImplementation(() => { throw new Error('write failed'); });
    f.sending.reject(new Error('timeout'));
    await expect(f.submitted).resolves.toEqual(submitted);
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('keeps a rejection in the reconciliation result after a late lookup failure', async () => {
    const f = await concurrentSubmission();
    f.sending.resolve(rejected);
    await f.submitted;
    f.checking.reject(new Error('timeout'));
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status: 'rejected' }]);
  });

  it('keeps the first confirmed result and reports only both states on a conflicting rejection', async () => {
    const f = await concurrentSubmission();
    f.sending.resolve(accepted);
    await expect(f.submitted).resolves.toEqual(submitted);
    f.checking.resolve(rejected);
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status: 'confirmed' }]);
    expect(f.recovery.onTerminalConflict.mock.calls).toEqual([[{ retained: 'confirmed', received: 'rejected' }]]);
    expect(f.repository.get(network.id, transactionHash)).toMatchObject({ state: 'confirmed', ledger: 123 });
  });

  it('corrects an earlier submission rejection when the in-flight exact-hash lookup confirms inclusion', async () => {
    const f = await concurrentSubmission();
    f.sending.resolve(rejected);
    await expect(f.submitted).resolves.toEqual(rejected);
    f.checking.resolve(confirmed);
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status: 'confirmed' }]);
    expect(f.repository.get(network.id, transactionHash)).toMatchObject({ state: 'confirmed', ledger: 123 });
    expect(f.repository.get(network.id, transactionHash)?.resultCode).toBeUndefined();
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('returns confirmed when a submission rejection arrives after the exact-hash ledger lookup', async () => {
    const f = await concurrentSubmission();
    f.checking.resolve(confirmed);
    await expect(f.reconciled).resolves.toEqual([{ transactionHash, status: 'confirmed' }]);
    f.sending.resolve(rejected);
    await expect(f.submitted).resolves.toEqual(submitted);
    expect(f.repository.get(network.id, transactionHash)).toMatchObject({ state: 'confirmed', ledger: 123 });
    expect(f.gateway.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('keeps the first ledger-backed rejection if a second ledger result conflicts', async () => {
    const f = await concurrentSubmission();
    f.recovery.onTerminalConflict.mockImplementation(() => { throw new Error('diagnostics unavailable'); });
    f.checking.resolve({ ...rejected, ledger: 123 });
    await f.reconciled;
    f.sending.resolve(accepted);
    await expect(f.submitted).resolves.toEqual(rejected);
    expect(f.recovery.onTerminalConflict.mock.calls).toEqual([[{ retained: 'rejected', received: 'confirmed' }]]);
    expect(f.repository.get(network.id, transactionHash)).toMatchObject({ state: 'rejected', resultCode: 'tx_bad_seq' });
  });
});
