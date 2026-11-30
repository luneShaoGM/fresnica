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
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { createDappAuthorizationSigner } from '../createDappAuthorizationSigner';

const key = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(32));
const accountAddress = key.publicKey();
const recipient = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(33)).publicKey();
const networkPassphrase = Networks.TESTNET;
const contract = Asset.native().contractId(networkPassphrase);
const expiry = 101;
const unsigned = new xdr.SorobanAuthorizationEntry({
  credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
    new xdr.SorobanAddressCredentials({
      address: Address.fromString(accountAddress).toScAddress(),
      nonce: 123n,
      signatureExpirationLedger: expiry,
      signature: xdr.ScVal.scvVec([]),
    }),
  ),
  rootInvocation: new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: Address.fromString(contract).toScAddress(),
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
const preimage = buildAuthorizationEntryPreimage(unsigned, expiry, networkPassphrase).toXDR('base64');
const networkId = 'stellar-testnet';
const envelopeJson = '{"protected":true}';

function setup() {
  let live = true;
  const input = { accountId: 'a', accountAddress, networkId, networkPassphrase, preimage, isCurrent: () => live };
  const readLedger = jest.fn<Promise<number | undefined>, [string, () => boolean]>().mockResolvedValue(expiry - 1);
  const native = jest.fn(async () => (await authorizeEntry(unsigned, key, expiry, networkPassphrase)).toXDR('base64'));
  const listSignersForAccount = jest.fn(() => [
    { kind: 'protected-software', publicKey: accountAddress, envelopeJson },
  ]);
  const repository = {
    getAccount: () => ({ id: 'a', address: accountAddress, networkId }),
    listSignersForAccount,
  } as unknown as AccountSignerRepository;
  const sdk = { signSorobanAuthorizationWithPassphrase: native } as unknown as FresnicaSdkPort;
  return {
    input,
    readLedger,
    native,
    signer: createDappAuthorizationSigner(sdk, repository, readLedger),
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
  return { ...context.input, reviewedHash: review?.preimageHash ?? '', appPassphrase: 'test-passphrase' };
}

it('signs only the exact reviewed entry and returns a verifiable SEP-43 signature, not a transaction', async () => {
  const context = setup();
  const result = await context.signer.sign(await approve(context));
  expect(result).toMatchObject({ status: 'signed', signerAddress: accountAddress });
  if (result.status !== 'signed') throw new Error('missing signature');
  expect(key.verify(hash(Buffer.from(preimage, 'base64')), Buffer.from(result.signature, 'base64'))).toBe(true);
  expect(context.native).toHaveBeenCalledWith({
    envelopeJson,
    appPassphrase: 'test-passphrase',
    expectedSignerPublicKey: accountAddress,
    authorizationEntryXdrBase64: unsigned.toXDR('base64'),
    networkPassphrase,
  });
  expect(context.readLedger).toHaveBeenCalledTimes(3);
});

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
