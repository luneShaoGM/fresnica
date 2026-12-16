import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Address,
  Asset,
  authorizeEntry,
  buildAuthorizationEntryPreimage,
  hash,
  Keypair,
  nativeToScVal,
  Networks,
  xdr,
} from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { NetworkId } from '../../../capabilities/network/networkPreferences';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { createWholeTransactionProtectionGate } from '../../../capabilities/application-security/wholeTransactionProtectionGate';
import { createReviewedTransactionBiometrics } from '../../../platform/fresnica/native/reviewedTransactionBiometrics';
import { createDappAuthorizationSigner } from '../createDappAuthorizationSigner';

const key = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(32));
const accountAddress = key.publicKey();
const recipient = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(33)).publicKey();
const networkPassphrase = Networks.TESTNET;
const expiry = 101;
function unsignedFor(passphrase: Networks, legacy = false) {
  const credential = new xdr.SorobanAddressCredentials({
    address: Address.fromString(accountAddress).toScAddress(),
    nonce: 123n,
    signatureExpirationLedger: expiry,
    signature: xdr.ScVal.scvVec([]),
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials: legacy
      ? xdr.SorobanCredentials.sorobanCredentialsAddress(credential)
      : xdr.SorobanCredentials.sorobanCredentialsAddressV2(credential),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: Address.fromString(Asset.native().contractId(passphrase)).toScAddress(),
          functionName: 'transfer',
          args: [
            Address.fromString(accountAddress).toScVal(),
            Address.fromString(recipient).toScVal(),
            nativeToScVal(10_000_000n, { type: 'i128' }),
          ],
        }),
      ),
      subInvocations: [],
    }),
  });
}
const unsigned = unsignedFor(networkPassphrase);
const envelopeJson = '{"protected":true}';

function setup(networkId: NetworkId = 'stellar-testnet', paired: boolean | 'transaction-only' = false) {
  const passphrase = networkId === 'stellar-mainnet' ? Networks.PUBLIC : Networks.TESTNET;
  const entry = unsignedFor(passphrase);
  const preimage = buildAuthorizationEntryPreimage(entry, expiry, passphrase).toXDR('base64');
  let live = true;
  const input = {
    accountId: 'a',
    accountAddress,
    networkId,
    networkPassphrase: passphrase,
    preimage,
    isCurrent: () => live,
  };
  const readLedger = jest
    .fn<Promise<number | undefined>, [string, () => boolean, NetworkId]>()
    .mockResolvedValue(expiry - 1);
  const native = jest.fn(async () => (await authorizeEntry(entry, key, expiry, passphrase)).toXDR('base64'));
  const listSignersForAccount = jest.fn(() => [
    { id: 's', kind: 'protected-software' as const, publicKey: accountAddress, envelopeJson, createdAt: new Date(0), updatedAt: new Date(0) },
  ]);
  const repository = {
    getAccount: () => ({ id: 'a', address: accountAddress, networkId }),
    listSignersForAccount,
  } as unknown as AccountSignerRepository;
  const passwordSdk = { signSorobanAuthorizationWithPassphrase: native } as unknown as FresnicaSdkPort;
  const signWithSystemAuth = jest.fn(async () => 'wrong-domain');
  const exactEnrollment = jest.fn(async () => true);
  const detached = jest.fn(async () => (await authorizeEntry(entry, key, expiry, passphrase)).toXDR('base64'));
  const gate = createWholeTransactionProtectionGate();
  const sdk = gate.bind(
    passwordSdk,
    { listSigners: listSignersForAccount },
    paired
      ? createReviewedTransactionBiometrics(
          { signWithSystemAuth, hasSignerSystemAuth: exactEnrollment, signSorobanAuthorizationXdrWithSystemAuth: detached },
          paired === true ? { detachedAuthorization: true } : undefined,
        )
      : undefined,
  );
  return {
    sdk, gate, exactEnrollment, signWithSystemAuth, detached,
    input,
    entry,
    readLedger,
    native,
    signer: createDappAuthorizationSigner(sdk, repository, readLedger, () => true),
    retire: () => {
      live = false;
    },
    listSignersForAccount,
  };
}

async function approve(context: ReturnType<typeof setup>) {
  const review = await context.signer.inspect(context.input);
  expect(review).toMatchObject({
    signerAddress: accountAddress,
    amount: '1.0000000',
    expiresAtLedger: expiry,
    nonce: '123',
    destination: recipient,
  });
  expect(review).not.toHaveProperty('unsignedEntry');
  if (!review || 'status' in review) throw new Error('missing review');
  return { ...context.input, reviewedHash: review.preimageHash, appPassphrase: 'test-passphrase' };
}

it('keeps detached authorization passphrase-only when only the whole-transaction method is verified', async () => {
  const ctx = setup('stellar-testnet', 'transaction-only');
  expect(ctx.sdk.signReviewedWithStrictBiometrics).toEqual(expect.any(Function));
  expect(ctx.sdk.signReviewedAuthorizationWithStrictBiometrics).toBeUndefined();
  expect(await ctx.signer.inspect(ctx.input)).not.toHaveProperty('biometricReview');
  const input = await approve(ctx);
  await expect(ctx.signer.sign({ ...input, appPassphrase: '' })).resolves.toEqual({ status: 'invalid-authorization' });
  await expect(ctx.signer.sign(input)).resolves.toMatchObject({ status: 'signed' });
  expect(ctx.native).toHaveBeenCalledTimes(1);
  expect(ctx.exactEnrollment).not.toHaveBeenCalled();
  expect(ctx.detached).not.toHaveBeenCalled();
});

async function pairedApproval(context: ReturnType<typeof setup>) {
  const review = await context.signer.inspect(context.input);
  if (!review || 'status' in review || !review.biometricReview) throw new Error('expected paired authorization');
  return { ...context.input, appPassphrase: '', reviewedHash: review.preimageHash, biometricReview: review.biometricReview };
}

it.each(['stellar-testnet', 'stellar-mainnet'] as const)('uses only the once-approved detached SDK method on %s', async network => {
  const ctx = setup(network, true);
  const input = await pairedApproval(ctx);
  expect(ctx.exactEnrollment).not.toHaveBeenCalled();
  await expect(ctx.signer.sign({ ...input, biometricReview: {} })).resolves.toEqual({ status: 'invalid-authorization' });
  await expect(ctx.signer.sign({ ...input, appPassphrase: 'premature' })).resolves.toEqual({ status: 'invalid-authorization' });
  await expect(ctx.signer.sign(input)).resolves.toMatchObject({ status: 'signed', signerAddress: accountAddress });
  await expect(ctx.signer.sign(input)).resolves.toEqual({ status: 'invalid-authorization' });
  expect(ctx.detached).toHaveBeenCalledTimes(1);
  expect(ctx.detached).toHaveBeenCalledWith(envelopeJson, accountAddress, ctx.entry.toXDR('base64'), ctx.input.networkPassphrase, 'Sign dApp authorization');
  expect(ctx.signWithSystemAuth).not.toHaveBeenCalled();
  expect(ctx.native).not.toHaveBeenCalled();
});

it.each(['system-auth-unavailable', 'system-auth-not-enrolled', 'system-auth-locked-out'])('revalidates the same detached authorization after typed %s', async code => {
  const ctx = setup('stellar-testnet', true);
  const input = await pairedApproval(ctx);
  ctx.detached.mockRejectedValueOnce({ code });
  await expect(ctx.signer.sign(input)).resolves.toEqual({ status: 'passphrase-required' });
  await expect(ctx.signer.sign(input)).resolves.toEqual({ status: 'invalid-authorization' });
  expect(ctx.native).not.toHaveBeenCalled();
  ctx.readLedger.mockResolvedValueOnce(expiry);
  await expect(ctx.signer.sign({ ...input, appPassphrase: 'manual' })).resolves.toEqual({ status: 'invalid-authorization' });
  expect(ctx.native).not.toHaveBeenCalled();
});

it.each(['user-cancel', 'system-auth-failed', 'system-auth-invalidated', 'auth-in-progress'])('cannot re-prompt or fall back after %s for detached approval', async code => {
  const ctx = setup('stellar-testnet', true);
  const input = await pairedApproval(ctx);
  ctx.detached.mockRejectedValueOnce({ code });
  const attempt = expect(ctx.signer.sign(input));
  if (code === 'user-cancel') await attempt.rejects.toMatchObject({ code });
  else await attempt.resolves.toEqual({ status: 'invalid-authorization' });
  await expect(ctx.signer.sign(input)).resolves.toEqual({ status: 'invalid-authorization' });
  await expect(ctx.signer.sign({ ...input, appPassphrase: 'manual' })).resolves.toEqual({ status: 'invalid-authorization' });
  expect(ctx.detached).toHaveBeenCalledTimes(1);
  expect(ctx.native).not.toHaveBeenCalled();
});

it('holds the protection update lease through detached biometric enrollment and discards a changed signer', async () => {
  const ctx = setup('stellar-testnet', true);
  const input = await pairedApproval(ctx);
  let release!: (answer: boolean) => void;
  let waiting!: () => void;
  const entered = new Promise<void>(resolve => { waiting = resolve; });
  ctx.exactEnrollment.mockImplementationOnce(() => new Promise(resolve => { release = resolve; waiting(); }));
  const attempt = ctx.signer.sign(input);
  await entered;
  await expect(ctx.gate.runExclusive(async () => undefined)).rejects.toThrow('protection-busy');
  ctx.listSignersForAccount.mockReturnValue([]);
  release(true);
  await expect(attempt).resolves.toEqual({ status: 'invalid-authorization' });
  expect(ctx.detached).not.toHaveBeenCalled();
  await expect(ctx.gate.runExclusive(async () => true)).resolves.toBe(true);
});


it('uses the verified detached wallet-password fallback once after a wrong password; never signs a transaction', async () => {
  const ctx = setup('stellar-testnet', true);
  const input = await pairedApproval(ctx);
  ctx.exactEnrollment.mockResolvedValueOnce(false);
  expect(await ctx.signer.sign(input)).toEqual({ status: 'passphrase-required' });
  ctx.native.mockRejectedValueOnce({ code: 'invalid-passcode' });
  expect(await ctx.signer.sign({ ...input, appPassphrase: 'wrong' })).toEqual({ status: 'passphrase-required' });
  const fallback = { ...input, appPassphrase: 'manual' };
  const results = await Promise.all([ctx.signer.sign(fallback), ctx.signer.sign(fallback)]);
  expect(results.filter(result => result.status === 'signed')).toHaveLength(1);
  expect(results.filter(result => result.status === 'invalid-authorization')).toHaveLength(1);
  expect(ctx.native).toHaveBeenCalledTimes(2);
  expect(ctx.signWithSystemAuth).not.toHaveBeenCalled();
  expect(ctx.detached).not.toHaveBeenCalled();
});

it.each(['stellar-testnet', 'stellar-mainnet'] as const)(
  'returns a verifiable SEP-43 signature for the exact reviewed entry on %s',
  async networkId => {
    const context = setup(networkId);
    const result = await context.signer.sign(await approve(context));
    expect(result).toMatchObject({ status: 'signed', signerAddress: accountAddress });
    if (result.status !== 'signed') throw new Error('missing signature');
    expect(
      key.verify(hash(Buffer.from(context.input.preimage, 'base64')), Buffer.from(result.signature, 'base64')),
    ).toBe(true);
    expect(context.native).toHaveBeenCalledWith({
      envelopeJson,
      appPassphrase: 'test-passphrase',
      expectedSignerPublicKey: accountAddress,
      authorizationEntryXdrBase64: context.entry.toXDR('base64'),
      networkPassphrase: context.input.networkPassphrase,
    });
    expect(context.readLedger).toHaveBeenCalledTimes(3);
    expect(context.readLedger.mock.calls.map(call => call[2])).toEqual([networkId, networkId, networkId]);
  },
);

it.each([
  'wrong-hash',
  'wrong-account',
  'wrong-network',
  'expired-before-native',
  'unavailable-before-native',
  'signer-removed',
  'retired-before-native',
] as const)('does not start native signing for %s', async why => {
  const context = setup();
  const approved = await approve(context);
  if (why === 'wrong-hash') approved.reviewedHash = 'changed';
  if (why === 'wrong-account') approved.accountAddress = recipient;
  if (why === 'wrong-network') approved.networkPassphrase = Networks.PUBLIC;
  if (why === 'expired-before-native') context.readLedger.mockResolvedValue(expiry);
  if (why === 'unavailable-before-native') context.readLedger.mockRejectedValue(new Error('offline'));
  if (why === 'signer-removed') context.listSignersForAccount.mockReturnValue([]);
  if (why === 'retired-before-native') context.retire();
  expect(await context.signer.sign(approved)).toEqual({ status: 'invalid-authorization' });
  expect(context.native).not.toHaveBeenCalled();
});

it.each(['expired-after-native', 'retired-during-native', 'changed-signed-entry', 'unavailable-after-native'] as const)(
  'withholds the signature for %s',
  async why => {
    const context = setup();
    const approved = await approve(context);
    if (why === 'expired-after-native')
      context.readLedger.mockResolvedValueOnce(expiry - 1).mockResolvedValueOnce(expiry);
    if (why === 'unavailable-after-native')
      context.readLedger.mockResolvedValueOnce(expiry - 1).mockResolvedValueOnce(undefined);
    if (why === 'changed-signed-entry') context.native.mockResolvedValueOnce(unsigned.toXDR('base64'));
    if (why === 'retired-during-native')
      context.native.mockImplementationOnce(async () => {
        context.retire();
        return (await authorizeEntry(unsigned, key, expiry, networkPassphrase)).toXDR('base64');
      });
    expect(await context.signer.sign(approved)).toEqual({ status: 'invalid-authorization' });
    expect(context.native).toHaveBeenCalledTimes(1);
  },
);

it('keeps approval retryable after an incorrect App Passphrase', async () => {
  const context = setup();
  const approved = await approve(context);
  context.native.mockRejectedValueOnce({ code: 'invalid-passcode' });
  expect(await context.signer.sign(approved)).toEqual({ status: 'passphrase-required' });
  expect((await context.signer.sign(approved)).status).toBe('signed');
});

it('returns an AddressV2 regeneration hint for a canonical legacy request without looking up the ledger or signing', async () => {
  const context = setup();
  const preimage = buildAuthorizationEntryPreimage(
    unsignedFor(networkPassphrase, true),
    expiry,
    networkPassphrase,
  ).toXDR('base64');
  await expect(context.signer.inspect({ ...context.input, preimage })).resolves.toEqual({
    status: 'address-v2-required',
  });
  const mainnet = setup('stellar-mainnet');
  await expect(mainnet.signer.inspect({ ...mainnet.input, preimage })).resolves.toBeUndefined();
  expect(mainnet.readLedger).not.toHaveBeenCalled();
  await expect(
    context.signer.sign({ ...context.input, preimage, reviewedHash: 'unused', appPassphrase: 'fixture-password' }),
  ).resolves.toEqual({ status: 'invalid-authorization' });
  expect(context.readLedger).not.toHaveBeenCalled();
  expect(context.native).not.toHaveBeenCalled();
});

it('only sends the exact approved detached Blend call to the auth SDK; another nonce cannot reuse approval', async () => {
  const raw = readFileSync(
    join(__dirname, '../../../platform/stellar/__tests__/fixtures/blend-testnet-v21-supply.xdr'),
    'utf8',
  ).trim();
  const tx = xdr.TransactionEnvelope.fromXDR(raw, 'base64');
  if (tx.type !== 'envelopeTypeTx') throw new Error('fixture tx');
  const body = tx.v1.tx.operations[0].body;
  if (body.type !== 'invokeHostFunction') throw new Error('fixture invoke');
  const root = body.invokeHostFunctionOp.auth[0].rootInvocation;
  if (
    root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' ||
    root.subInvocations[0].function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
  )
    throw new Error('fixture transfer');
  // Synthetic, deterministic test signer; no real credentials, wallet calls or broadcasts.
  for (const index of [0, 1, 2]) root.function.contractFn.args[index] = Address.fromString(accountAddress).toScVal();
  root.subInvocations[0].function.contractFn.args[0] = Address.fromString(accountAddress).toScVal();
  const base = setup();
  const entry = new xdr.SorobanAuthorizationEntry({ credentials: base.entry.credentials, rootInvocation: root });
  const preimage = buildAuthorizationEntryPreimage(entry, expiry, networkPassphrase).toXDR('base64');
  const input = { ...base.input, preimage };
  const reviewed = await base.signer.inspect(input);
  expect(reviewed).toMatchObject({
    functionName: 'submit',
    operation: { type: 'soroban-supply-collateral', blendAuthorization: { transfersXlmToPool: true } },
  });
  if (!reviewed || 'status' in reviewed || entry.credentials.type !== 'sorobanCredentialsAddressV2')
    throw new Error('missing auth');
  const nonce = entry.credentials.addressV2.nonce;
  Object.assign(entry.credentials.addressV2, { nonce: nonce + 1n });
  const changed = buildAuthorizationEntryPreimage(entry, expiry, networkPassphrase).toXDR('base64');
  const approved = { ...input, reviewedHash: reviewed.preimageHash, appPassphrase: 'test-only' };
  await expect(base.signer.sign({ ...approved, preimage: changed })).resolves.toEqual({
    status: 'invalid-authorization',
  });
  expect(base.native).not.toHaveBeenCalled();
  Object.assign(entry.credentials.addressV2, { nonce });
  base.native.mockImplementation(async () =>
    (await authorizeEntry(entry, key, expiry, networkPassphrase)).toXDR('base64'),
  );
  const result = await base.signer.sign(approved);
  if (result.status !== 'signed') throw new Error('missing detached signature');
  expect(base.native).toHaveBeenCalledTimes(1);
  expect(base.native).toHaveBeenCalledWith(
    expect.objectContaining({ authorizationEntryXdrBase64: entry.toXDR('base64') }),
  );
  expect(key.verify(hash(Buffer.from(preimage, 'base64')), Buffer.from(result.signature, 'base64'))).toBe(true);
});