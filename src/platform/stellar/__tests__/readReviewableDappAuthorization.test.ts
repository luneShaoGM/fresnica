import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

// Only the authorization tree is reused from the public unsigned fixture. AddressV2,
// nonce and expiry are offline fixture inputs, not a hosted dApp capture or signed request.
function detachedBlend(passphrase: string, code: number) {
  const chain = passphrase === Networks.TESTNET ? 'testnet' : 'mainnet';
  const tx = xdr.TransactionEnvelope.fromXDR(
    readFileSync(join(__dirname, 'fixtures', 'blend-' + chain + '-v21-supply.xdr'), 'utf8').trim(),
    'base64',
  );
  if (tx.type !== 'envelopeTypeTx') throw new Error('expected tx');
  const body = tx.v1.tx.operations[0].body;
  if (body.type !== 'invokeHostFunction') throw new Error('expected invocation');
  const root = body.invokeHostFunctionOp.auth[0].rootInvocation;
  if (root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('expected submit');
  const call = root.function.contractFn;
  const [from, , , requests] = call.args;
  if (from.type !== 'scvAddress' || requests.type !== 'scvVec' || requests.vec?.[0].type !== 'scvMap') {
    throw new Error('expected Blend request');
  }
  const owner = Address.fromScAddress(from.address).toString();
  const fields = requests.vec[0].map;
  if (!fields) throw new Error('expected request fields');
  Object.assign(fields[2], { val: xdr.ScVal.scvU32(code) });
  if (code === 1 || code === 3 || code === 4) root.subInvocations.splice(0);
  const entry = new xdr.SorobanAuthorizationEntry({
    rootInvocation: root,
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(owner).toScAddress(),
        nonce: 751n,
        signatureExpirationLedger: expiry,
        signature: xdr.ScVal.scvVec([]),
      }),
    ),
  });
  const preimage = () => buildAuthorizationEntryPreimage(entry, expiry, passphrase).toXDR('base64');
  const review = () => readReviewableDappAuthorization(preimage(), owner, passphrase, expiry - 1);
  return { owner, call, root, entry, preimage, review };
}

describe.each([Networks.TESTNET, Networks.PUBLIC])('detached Blend on %s', passphrase => {
  it.each(
    ['supply', 'withdraw', 'supply-collateral', 'withdraw-collateral', 'borrow', 'repay'].map((kind, code) => ({
      kind,
      code,
    })),
  )('projects the exact $kind approval and preserves its complete XDR', ({ kind, code }) => {
    const f = detachedBlend(passphrase, code);
    const debit = [0, 2, 5].includes(code);
    const pool = Address.fromScAddress(f.call.contractAddress).toString();
    expect(f.review()).toMatchObject({
      unsignedEntry: f.entry.toXDR('base64'),
      intent: {
        functionName: 'submit',
        signerAddress: f.owner,
        nonce: '751',
        expiresAtLedger: expiry,
        operation: {
          type: 'soroban-' + kind,
          amount: '1.0000000',
          contract: pool,
          destination: debit ? pool : f.owner,
          blendAuthorization: { requestType: code, transfersXlmToPool: debit },
        },
      },
    });
  });
  it('rejects legacy, unknown methods, different networks, signers, expiry and unreviewed response shapes', () => {
    const f = detachedBlend(passphrase, 2);
    expect(readReviewableDappAuthorization(f.preimage(), f.owner, passphrase, expiry)).toBeUndefined();
    expect(readReviewableDappAuthorization(f.preimage(), other, passphrase, expiry - 1)).toBeUndefined();
    expect(
      readReviewableDappAuthorization(
        f.preimage(),
        f.owner,
        passphrase === Networks.PUBLIC ? Networks.TESTNET : Networks.PUBLIC,
        expiry - 1,
      ),
    ).toBeUndefined();
    if (f.entry.credentials.type !== 'sorobanCredentialsAddressV2') throw new Error('expected address');
    const legacy = new xdr.SorobanAuthorizationEntry({
      rootInvocation: f.root,
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(f.entry.credentials.addressV2),
    });
    expect(
      readReviewableDappAuthorization(
        buildAuthorizationEntryPreimage(legacy, expiry, passphrase).toXDR('base64'),
        f.owner,
        passphrase,
        expiry - 1,
      ),
    ).toBeUndefined();
    expect(detachedBlend(passphrase, 6).review()).toBeUndefined();
    const wrongSpender = detachedBlend(passphrase, 4);
    wrongSpender.call.args[1] = Address.fromString(other).toScVal();
    expect(wrongSpender.review()).toBeUndefined();
    const child = f.root.subInvocations[0];
    if (child.function.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('expected child');
    const previous = child.function.contractFn.args[2];
    child.function.contractFn.args[2] = nativeToScVal(11_000_000n, { type: 'i128' });
    expect(f.review()).toBeUndefined();
    child.function.contractFn.args[2] = previous;
    f.root.subInvocations.push(child);
    expect(f.review()).toBeUndefined();
    f.root.subInvocations.splice(0);
    expect(f.review()).toBeUndefined();
  });
});