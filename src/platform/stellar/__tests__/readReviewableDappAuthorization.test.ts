import {
  Address,
  Asset,
  buildAuthorizationEntryPreimage,
  Networks,
  nativeToScVal,
  StrKey,
  xdr,
} from '@stellar/stellar-sdk';

import { readReviewableDappAuthorization } from '../readReviewableDappAuthorization';

const signer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
const recipient = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(8));
const other = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(9));
const network = Networks.TESTNET;
const expiry = 120;

function fixture(
  options: { nested?: boolean; source?: string; functionName?: string; credential?: 'legacy'; units?: bigint } = {},
  passphrase = network,
  assetNetwork = passphrase,
) {
  const call = new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(Asset.native().contractId(assetNetwork)).toScAddress(),
    functionName: options.functionName ?? 'transfer',
    args: [
      Address.fromString(options.source ?? signer).toScVal(),
      Address.fromString(recipient).toScVal(),
      nativeToScVal(options.units ?? 12345678n, { type: 'i128' }),
    ],
  });
  const fn = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call);
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: fn,
    subInvocations: options.nested ? [new xdr.SorobanAuthorizedInvocation({ function: fn, subInvocations: [] })] : [],
  });
  const credentials = new xdr.SorobanAddressCredentials({
    address: Address.fromString(signer).toScAddress(),
    nonce: 731n,
    signatureExpirationLedger: expiry,
    signature: xdr.ScVal.scvVec([]),
  });
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials:
      options.credential === 'legacy'
        ? xdr.SorobanCredentials.sorobanCredentialsAddress(credentials)
        : xdr.SorobanCredentials.sorobanCredentialsAddressV2(credentials),
    rootInvocation: invocation,
  });
  return { entry, original: buildAuthorizationEntryPreimage(entry, expiry, passphrase).toXDR('base64') };
}

it.each([Networks.TESTNET, Networks.PUBLIC])('reviews an exact address-bound authorization on %s', passphrase => {
  const { entry, original } = fixture({}, passphrase);
  expect(readReviewableDappAuthorization(original, signer, passphrase, expiry - 1)).toEqual({
    intent: {
      signerAddress: signer,
      destination: recipient,
      contract: Asset.native().contractId(passphrase),
      functionName: 'transfer',
      assetCode: 'XLM',
      amount: '1.2345678',
      nonce: '731',
      expiresAtLedger: expiry,
      preimageHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
    unsignedEntry: entry.toXDR('base64'),
  });
});

it('rejects an expired request, wrong signer and different network', () => {
  const { original } = fixture();
  expect(readReviewableDappAuthorization(original, signer, network, expiry)).toBeUndefined();
  expect(readReviewableDappAuthorization(original, other, network, expiry - 1)).toBeUndefined();
  expect(readReviewableDappAuthorization(original, signer, Networks.PUBLIC, expiry - 1)).toBeUndefined();
});

it.each([
  { nested: true },
  { source: other },
  { functionName: 'approve' },
  { credential: 'legacy' },
  { units: 0n },
] as const)('rejects a request outside the initial review policy: %p', options => {
  expect(readReviewableDappAuthorization(fixture(options).original, signer, network, expiry - 1)).toBeUndefined();
});

it('rejects a Testnet XLM contract in an otherwise valid Mainnet preimage', () => {
  const { original } = fixture({}, Networks.PUBLIC, Networks.TESTNET);
  expect(readReviewableDappAuthorization(original, signer, Networks.PUBLIC, expiry - 1)).toBeUndefined();
});
