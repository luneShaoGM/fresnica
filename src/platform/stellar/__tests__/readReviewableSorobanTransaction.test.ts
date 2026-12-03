import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Address, Asset, Networks, nativeToScVal, StrKey, xdr } from '@stellar/stellar-sdk';

import { readReviewableDappTransaction } from '../readReviewableDappTransaction';

const captured = readFileSync(join(__dirname, 'fixtures/blend-testnet-v21-supply.xdr'), 'utf8').trim();
const source = 'GDPIXLPFTX6RXCFZIVNLSP6BVMOUC6XIFZQQH55UPEE7ZLB6ZXIEGLDK';
const pool = 'CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q';
const token = Asset.native().contractId(Networks.TESTNET);
const mainnetCaptured = readFileSync(join(__dirname, 'fixtures/blend-mainnet-v21-supply.xdr'), 'utf8').trim();
const mainnetSource = 'GDQJZPULLFBXAXHVXU3YEVSU3J2DVAHY6CNRH2QRSNHF7XTQBMQWCTP7';
const mainnetPool = 'CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO';

function fixture(raw = captured) {
  const envelope = xdr.TransactionEnvelope.fromXDR(raw, 'base64');
  if (envelope.type !== 'envelopeTypeTx') throw new Error('Expected a V1 envelope');
  const operation = envelope.v1.tx.operations[0];
  if (operation.body.type !== 'invokeHostFunction') throw new Error('Expected a contract invocation');
  const invocation = operation.body.invokeHostFunctionOp;
  return { envelope, invocation };
}

const issuer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(2));
const recipient = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(3));

function transferFixture(contract: string, destination: string) {
  const { envelope, invocation } = fixture();
  const ext = envelope.v1.tx.ext;
  if (ext.type !== 'sorobanData') throw new Error('Expected a Soroban footprint');
  const call = new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(contract).toScAddress(),
    functionName: 'transfer',
    args: [
      Address.fromString(source).toScVal(),
      Address.fromString(destination).toScVal(),
      nativeToScVal(2500000n, { type: 'i128' }),
    ],
  });
  Object.assign(invocation, { hostFunction: xdr.HostFunction.hostFunctionTypeInvokeContract(call) });
  Object.assign(invocation.auth[0], {
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call),
      subInvocations: [],
    }),
  });
  return { envelope, footprint: ext.sorobanData.resources.footprint };
}

function trustline(asset: Asset, holder: string) {
  return xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(holder)),
      asset: asset.toTrustLineXdrObject(),
    }),
  );
}

describe('reviewed Soroban DApp transaction envelopes', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-27T08:00:00Z'));
  });

  afterEach(() => jest.restoreAllMocks());

  it('reviews the live Blend simulation fixture without changing its hash', () => {
    expect(readReviewableDappTransaction(captured, Networks.TESTNET, source)).toMatchObject({
      hash: '6f1efe986f00f2eece87d7dbf261be2dae19f4742b6553d22de2bb12b86f7bc0',
      source,
      fee: '826534',
      operations: [
        { type: 'soroban-supply-collateral', contract: pool, destination: pool, amount: '1.0000000', assetCode: 'XLM' },
      ],
    });
  });

  it('reviews the exact unsigned Mainnet Fixed v2.1 simulation on its original network only', () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:09:38Z'));
    expect(readReviewableDappTransaction(mainnetCaptured, Networks.PUBLIC, mainnetSource)).toMatchObject({
      hash: 'c0ec2d71d9a87537940f4fac3c71a80224bf23ded53fdf5975f3d6711aceacaa',
      source: mainnetSource,
      fee: '1044607',
      operations: [
        {
          type: 'soroban-supply-collateral',
          contract: mainnetPool,
          destination: mainnetPool,
          amount: '1.0000000',
          assetCode: 'XLM',
        },
      ],
    });
    expect(readReviewableDappTransaction(mainnetCaptured, Networks.TESTNET, mainnetSource)).toBeUndefined();
    expect(readReviewableDappTransaction(mainnetCaptured, Networks.PUBLIC, source)).toBeUndefined();
  });

  it('reviews the recorded unsigned Mainnet Blend supply without changing its hash', () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:44:08Z'));
    const lend = readFileSync(join(__dirname, 'fixtures/blend-mainnet-v21-lend.xdr'), 'utf8').trim();
    expect(readReviewableDappTransaction(lend, Networks.PUBLIC, mainnetSource)).toMatchObject({
      hash: 'c4ee7b81e84f39811ed9c70b418ac259f6684ad41ad8a86ec60e726d9f39048f',
      operations: [
        {
          type: 'soroban-supply',
          contract: mainnetPool,
          destination: mainnetPool,
          amount: '1.0000000',
          assetCode: 'XLM',
        },
      ],
    });
  });

  it('rejects the same Mainnet request when it names a different pool throughout the envelope', () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:09:38Z'));
    const { envelope, invocation } = fixture(mainnetCaptured);
    const host = invocation.hostFunction;
    const root = invocation.auth[0].rootInvocation;
    if (
      host.type !== 'hostFunctionTypeInvokeContract' ||
      root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
    )
      throw new Error('Expected Blend calls');
    const child = root.subInvocations[0].function;
    if (child.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('Expected XLM transfer');
    const different = Address.fromString(pool);
    Object.assign(host.invokeContract, { contractAddress: different.toScAddress() });
    Object.assign(root.function.contractFn, { contractAddress: different.toScAddress() });
    child.contractFn.args[1] = different.toScVal();
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.PUBLIC, mainnetSource)).toBeUndefined();
  });

  it('reviews a standard token transfer independently of any Blend pool or page', () => {
    const { envelope } = transferFixture(token, pool);
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source)?.operations).toEqual([
      { type: 'soroban-transfer', contract: token, destination: pool, amount: '0.2500000', assetCode: 'XLM' },
    ]);
  });

  it.each([Asset.native(), new Asset('USD', issuer)])(
    'reviews a canonical Mainnet SAC and refuses it on Testnet',
    asset => {
      const contract = asset.contractId(Networks.PUBLIC);
      const { envelope, footprint } = transferFixture(contract, recipient);
      if (!asset.isNative()) footprint.readWrite.push(trustline(asset, source));
      const raw = envelope.toXdr('base64');
      expect(readReviewableDappTransaction(raw, Networks.PUBLIC, source)?.operations).toEqual([
        {
          type: 'soroban-transfer',
          contract,
          destination: recipient,
          amount: '0.2500000',
          assetCode: asset.getCode(),
          ...(!asset.isNative() ? { assetIssuer: issuer } : {}),
        },
      ]);
      expect(readReviewableDappTransaction(raw, Networks.TESTNET, source)).toBeUndefined();
    },
  );

  it.each([
    ['USD', source],
    ['LONGTOKEN12', recipient],
  ])('reviews issued %s with a matching participant trustline', (code, holder) => {
    const asset = new Asset(code, issuer);
    const contract = asset.contractId(Networks.TESTNET);
    const { envelope, footprint } = transferFixture(contract, recipient);
    footprint.readWrite.push(trustline(asset, holder));
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source)?.operations).toEqual([
      {
        type: 'soroban-transfer',
        contract,
        destination: recipient,
        amount: '0.2500000',
        assetCode: code,
        assetIssuer: issuer,
      },
    ]);
  });

  it('fails closed when a footprint cannot bind an issued asset to this transfer', () => {
    const asset = new Asset('USD', issuer);
    const { envelope, footprint } = transferFixture(asset.contractId(Networks.TESTNET), recipient);
    const inspect = () => readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source);
    footprint.readOnly.push(trustline(asset, source));
    footprint.readWrite.push(trustline(asset, issuer), trustline(new Asset('USD', recipient), source));
    expect(inspect()).toBeUndefined();

    const wrongNetwork = transferFixture(asset.contractId(Networks.PUBLIC), recipient);
    wrongNetwork.footprint.readWrite.push(trustline(asset, source));
    expect(
      readReviewableDappTransaction(wrongNetwork.envelope.toXdr('base64'), Networks.TESTNET, source),
    ).toBeUndefined();
  });

  it.each([
    [0, 'soroban-supply', true],
    [1, 'soroban-withdraw', false],
    [2, 'soroban-supply-collateral', true],
    [3, 'soroban-withdraw-collateral', false],
    [4, 'soroban-borrow', false],
    [5, 'soroban-repay', true],
  ] as const)('reviews pinned Blend request %i on both networks with the correct direction', (code, type, intoPool) => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:09:38Z'));
    for (const [raw, network, signer, poolAddress] of [
      [captured, Networks.TESTNET, source, pool],
      [mainnetCaptured, Networks.PUBLIC, mainnetSource, mainnetPool],
    ] as const) {
      // Testnet sample has a historical envelope deadline; freeze within each sample's review period.
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(Date.parse(network === Networks.TESTNET ? '2026-11-27T08:00:00Z' : '2026-12-02T02:09:38Z'));
      const { envelope, invocation } = fixture(raw);
      const host = invocation.hostFunction;
      const root = invocation.auth[0].rootInvocation;
      if (
        host.type !== 'hostFunctionTypeInvokeContract' ||
        root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
      )
        throw new Error('Expected a Blend submit');
      const setType = (call: xdr.InvokeContractArgs) => {
        const request = call.args[3];
        if (request.type !== 'scvVec' || !request.vec || request.vec[0].type !== 'scvMap') {
          throw new Error('Missing request');
        }
        const requestType = request.vec[0].map?.[2];
        if (!requestType) throw new Error('Missing request type');
        Object.assign(requestType, { val: xdr.ScVal.scvU32(code) });
      };
      setType(host.invokeContract);
      setType(root.function.contractFn);
      const child = root.subInvocations[0];
      if (!intoPool) root.subInvocations.pop();
      const review = () => readReviewableDappTransaction(envelope.toXdr('base64'), network, signer);
      expect(review()?.operations).toEqual([
        {
          type,
          contract: poolAddress,
          destination: intoPool ? poolAddress : signer,
          amount: '1.0000000',
          assetCode: 'XLM',
          blendAuthorization: {
            account: signer,
            assetContract: Asset.native().contractId(network),
            requestType: code,
            transfersXlmToPool: intoPool,
          },
        },
      ]);
      if (intoPool) root.subInvocations.pop();
      else root.subInvocations.push(child);
      expect(review()).toBeUndefined();
    }
  });

  it('rejects extra authorization entries and a nested transfer of a different amount', () => {
    const { envelope, invocation } = fixture();
    const entry = invocation.auth[0];
    invocation.auth.push(entry);
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source)).toBeUndefined();
    invocation.auth.pop();
    const nested = entry.rootInvocation.subInvocations[0].function;
    if (nested.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('Expected a token transfer');
    nested.contractFn.args[2] = nativeToScVal(10000001n, { type: 'i128' });
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source)).toBeUndefined();
  });

  it('rejects an address credential that requires signing outside the transaction envelope', () => {
    const { envelope, invocation } = fixture();
    Object.assign(invocation.auth[0], {
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: Address.fromString(source).toScAddress(),
          nonce: 1n,
          signatureExpirationLedger: 5948600,
          signature: xdr.ScVal.scvVoid(),
        }),
      ),
    });
    expect(readReviewableDappTransaction(envelope.toXdr('base64'), Networks.TESTNET, source)).toBeUndefined();
  });

  it('rejects cross-network and expired Testnet envelopes before presenting a review', () => {
    expect(readReviewableDappTransaction(captured, Networks.PUBLIC, source)).toBeUndefined();
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-29T00:00:00Z'));
    expect(readReviewableDappTransaction(captured, Networks.TESTNET, source)).toBeUndefined();
  });
});
