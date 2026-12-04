import { createHash } from 'node:crypto';
import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder, xdr } from '@stellar/stellar-sdk';

import { createDappTransactionSigner } from '../../../app/navigation/createDappTransactionSigner';
import { inspectCandidateDappFeeBump } from '../../../app/navigation/inspectCandidateDappFeeBump';
import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { LoadDappMemoAccount } from '../../../capabilities/dapp-interaction/checkDappPaymentMemo';
import { feeBumpDebitBoundsPass } from '../../../capabilities/dapp-interaction/dappFeeBumpReview';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import type { StellarAccountState } from '../../../capabilities/stellar/types';
import { isExactFeeBumpOuterSignatureAppend, readReviewableDappFeeBump } from '../readReviewableDappFeeBump';

const testKey = (seed: number) => Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed));
const source = testKey(81);
const payer = testKey(82);
const receiver = testKey(83);
const priorSignerA = testKey(84);
const priorSignerB = testKey(85);
const issued = new Asset('USD', testKey(86).publicKey());
const anotherIssuer = new Asset('USD', testKey(87).publicKey());
const fixtureClock = Date.UTC(2030, 0, 1);
const feeLedger = { baseFeeStroops: 100, baseReserveStroops: 5_000_000 };

function fixture(
  options: {
    network?: string;
    payerKey?: Keypair;
    startingAccount?: Keypair;
    innerSeed?: Keypair;
    outerBaseFee?: string;
    timeout?: number;
    extraInner?: Keypair;
    operations?: ReturnType<typeof Operation.payment>[];
  } = {},
) {
  const network = options.network ?? Networks.TESTNET;
  const innerKey = options.startingAccount ?? source;
  const builder = new TransactionBuilder(new Account(innerKey.publicKey(), '19'), {
    fee: '100',
    networkPassphrase: network,
  });
  for (const op of options.operations ?? [
    Operation.payment({ destination: receiver.publicKey(), asset: Asset.native(), amount: '4' }),
  ]) {
    builder.addOperation(op);
  }
  const inner = builder
    .addMemo(Memo.id('18446744073709551614'))
    .setTimeout(options.timeout ?? 30)
    .build();
  inner.sign(options.innerSeed ?? innerKey);
  if (options.extraInner) inner.sign(options.extraInner);
  const outer = TransactionBuilder.buildFeeBumpTransaction(
    (options.payerKey ?? payer).publicKey(),
    options.outerBaseFee ?? '1000',
    inner,
    network,
  );
  return { inner, outer, network };
}

function ledgerState(address: string, balance = '20', extra: Partial<StellarAccountState> = {}): StellarAccountState {
  return {
    address,
    subentryCount: 0,
    numSponsoring: 0,
    numSponsored: 0,
    flags: { authRequired: false, authClawbackEnabled: false },
    balances: [{ kind: 'native', balance, sellingLiabilities: '0' }],
    ...extra,
  };
}

describe('Fee Bump read-only review and native response conformance', () => {
  beforeEach(() => jest.useFakeTimers({ now: fixtureClock }));
  afterEach(() => jest.useRealTimers());

  it.each([Networks.TESTNET, Networks.PUBLIC])(
    'shows distinct fee payer, source, fee bids and exact typed memo on %s',
    network => {
      const { inner, outer } = fixture({ network });
      const reviewed = readReviewableDappFeeBump(outer.toXDR(), network, payer.publicKey());
      expect(reviewed).toMatchObject({
        feePayer: payer.publicKey(),
        maxOuterFeeStroops: '2000',
        maxOuterFeeXlm: '0.0002000',
        innerSignatureCount: 1,
        innerDebitCaps: [{ asset: { code: 'XLM' }, amount: '4.0000000' }],
        inner: {
          source: source.publicKey(),
          fee: '100',
          memoType: 'id',
          memo: '18446744073709551614',
          hash: Buffer.from(inner.hash()).toString('hex'),
          operations: [{ type: 'payment', destination: receiver.publicKey(), amount: '4.0000000' }],
        },
      });
      const envelope = xdr.TransactionEnvelope.fromXDR(outer.toXDR(), 'base64');
      if (envelope.type !== 'envelopeTypeTxFeeBump') throw new Error('fixture is not a Fee Bump');
      const kind = Buffer.alloc(4);
      kind.writeInt32BE(5);
      const outerDigest = createHash('sha256')
        .update(createHash('sha256').update(network).digest())
        .update(kind)
        .update(envelope.feeBump.tx.toXdr())
        .digest('hex');
      expect(reviewed?.outerHash).toEqual(outerDigest);
      expect(reviewed?.outerHash).not.toEqual(reviewed?.inner.hash);
    },
  );

  it('refuses wrong payer/network, timeless/expired inner, hidden effects, and unverified authority', () => {
    const { outer } = fixture();
    const accepts = (value: string) => readReviewableDappFeeBump(value, Networks.TESTNET, payer.publicKey());
    expect(accepts(outer.toXDR())).toBeDefined();
    for (const unsupported of [
      fixture({ innerSeed: receiver }).outer,
      fixture({ extraInner: priorSignerA }).outer,
      fixture({ timeout: 0 }).outer,
      fixture({ operations: [Operation.setOptions({ masterWeight: 0 })] }).outer,
      fixture({
        operations: [
          Operation.payment({
            source: receiver.publicKey(),
            destination: receiver.publicKey(),
            asset: Asset.native(),
            amount: '1',
          }),
        ],
      }).outer,
    ]) {
      expect(accepts(unsupported.toXDR())).toBeUndefined();
    }
    expect(readReviewableDappFeeBump(outer.toXDR(), Networks.PUBLIC, payer.publicKey())).toBeUndefined();
    expect(readReviewableDappFeeBump(outer.toXDR(), Networks.TESTNET, source.publicKey())).toBeUndefined();
    expect(
      readReviewableDappFeeBump(outer.toXDR(), Networks.TESTNET, payer.publicKey(), fixtureClock + 30_000),
    ).toBeUndefined();
    outer.sign(priorSignerA);
    expect(accepts(outer.toXDR())).toBeUndefined();
  });

  it('accepts only one valid appended outer signature and never accepts a changed signed inner envelope', () => {
    const { outer, inner } = fixture({ extraInner: priorSignerA });
    outer.sign(priorSignerA, priorSignerB);
    const original = outer.toXDR();
    outer.sign(payer);
    const exact = outer.toXDR();
    expect(isExactFeeBumpOuterSignatureAppend(original, exact, Networks.TESTNET, payer.publicKey())).toBe(true);
    expect(isExactFeeBumpOuterSignatureAppend(original, exact, Networks.PUBLIC, payer.publicKey())).toBe(false);
    expect(isExactFeeBumpOuterSignatureAppend(original, original, Networks.TESTNET, payer.publicKey())).toBe(false);
    expect(isExactFeeBumpOuterSignatureAppend(original, exact, Networks.TESTNET, source.publicKey())).toBe(false);

    const before = xdr.TransactionEnvelope.fromXDR(original, 'base64');
    const after = xdr.TransactionEnvelope.fromXDR(exact, 'base64');
    if (before.type !== 'envelopeTypeTxFeeBump' || after.type !== 'envelopeTypeTxFeeBump')
      throw new Error('wrong fixture');
    const encode = (tx: typeof after.feeBump.tx, signatures: xdr.DecoratedSignature[]) =>
      xdr.TransactionEnvelope.envelopeTypeTxFeeBump(new xdr.FeeBumpTransactionEnvelope({ tx, signatures })).toXdr(
        'base64',
      );
    const [a, b, added] = after.feeBump.signatures;
    expect(
      isExactFeeBumpOuterSignatureAppend(
        original,
        encode(after.feeBump.tx, [b, a, added]),
        Networks.TESTNET,
        payer.publicKey(),
      ),
    ).toBe(false);
    expect(
      isExactFeeBumpOuterSignatureAppend(
        original,
        encode(after.feeBump.tx, [a, b, added, added]),
        Networks.TESTNET,
        payer.publicKey(),
      ),
    ).toBe(false);
    expect(
      isExactFeeBumpOuterSignatureAppend(
        original,
        encode(after.feeBump.tx, [a, b, a]),
        Networks.TESTNET,
        payer.publicKey(),
      ),
    ).toBe(false);
    inner.sign(priorSignerB);
    const switched = TransactionBuilder.buildFeeBumpTransaction(payer.publicKey(), '1000', inner, Networks.TESTNET);
    switched.sign(priorSignerA, priorSignerB, payer);
    expect(isExactFeeBumpOuterSignatureAppend(original, switched.toXDR(), Networks.TESTNET, payer.publicKey())).toBe(
      false,
    );
    expect(before.feeBump.tx.toXdr('base64')).toEqual(after.feeBump.tx.toXdr('base64'));
  });

  it('totals by exact asset, separates the inner spend and outer fee and does not double count payer XLM', () => {
    const operations = [
      Operation.payment({ destination: receiver.publicKey(), asset: issued, amount: '3' }),
      Operation.pathPaymentStrictReceive({
        destination: receiver.publicKey(),
        sendAsset: issued,
        sendMax: '5',
        destAsset: anotherIssuer,
        destAmount: '10',
      }),
      Operation.payment({ destination: receiver.publicKey(), asset: anotherIssuer, amount: '1' }),
    ];
    const tx = fixture({ operations });
    const review = readReviewableDappFeeBump(tx.outer.toXDR(), Networks.TESTNET, payer.publicKey());
    if (!review) throw new Error('missing review');
    expect(review.innerDebitCaps.map(cap => [cap.asset.issuer, cap.amount])).toEqual([
      [issued.getIssuer(), '8.0000000'],
      [anotherIssuer.getIssuer(), '1.0000000'],
    ]);
    const xlmLine = { kind: 'native' as const, balance: '1', sellingLiabilities: '0' };
    const trustline = (asset: Asset, balance: string, sellingLiabilities: string) => {
      const issuer = asset.getIssuer();
      if (!issuer) throw new Error('expected issued asset');
      return {
        kind: 'credit' as const,
        balance,
        sellingLiabilities,
        buyingLiabilities: '0',
        code: asset.getCode(),
        issuer,
        isAuthorized: true,
        isAuthorizedToMaintainLiabilities: true,
        isClawbackEnabled: false,
      };
    };
    const inner = ledgerState(source.publicKey(), '1', {
      balances: [xlmLine, trustline(issued, '8.5', '0.5'), trustline(anotherIssuer, '1', '0')],
    });
    expect(feeBumpDebitBoundsPass(review, ledgerState(payer.publicKey(), '2'), inner, feeLedger)).toBe(true);
    expect(feeBumpDebitBoundsPass(review, ledgerState(payer.publicKey(), '1'), inner, feeLedger)).toBe(false);
    expect(
      feeBumpDebitBoundsPass(
        review,
        ledgerState(payer.publicKey(), '2'),
        {
          ...inner,
          balances: [xlmLine, trustline(issued, '8.5', '0.5000001'), trustline(anotherIssuer, '1', '0')],
        },
        feeLedger,
      ),
    ).toBe(false);

    const same = fixture({ payerKey: source });
    const sameReview = readReviewableDappFeeBump(same.outer.toXDR(), Networks.TESTNET, source.publicKey());
    if (!sameReview) throw new Error('missing same payer review');
    expect(
      feeBumpDebitBoundsPass(
        sameReview,
        ledgerState(source.publicKey(), '5.0002000'),
        ledgerState(source.publicKey()),
        feeLedger,
      ),
    ).toBe(true);
    expect(
      feeBumpDebitBoundsPass(
        sameReview,
        ledgerState(source.publicKey(), '5.0001999'),
        ledgerState(source.publicKey()),
        feeLedger,
      ),
    ).toBe(false);
  });

  it('supports an internal projection/preflight but the real Mobile transaction signer remains closed', async () => {
    const { outer, network } = fixture();
    const originalXdr = outer.toXDR();
    const accounts: LoadDappMemoAccount = async address => ({ status: 'active', account: ledgerState(address) });
    const candidate = await inspectCandidateDappFeeBump({
      originalXdr,
      networkPassphrase: network,
      selectedPayer: payer.publicKey(),
      lifetime: { deadlineMonotonicMs: performance.now() + 60_000, signal: new AbortController().signal },
      isCurrent: () => true,
      loadAccount: accounts,
      loadLedger: async () => feeLedger,
    });
    expect(candidate).toMatchObject({ status: 'candidate-review', review: { feePayer: payer.publicKey() } });
    const native = jest.fn();
    const loadMemoAccount = jest.fn(accounts);
    const production = createDappTransactionSigner({
      sdk: { signWithPassphrase: native, signReviewedWithStrictBiometrics: native } as unknown as FresnicaSdkPort,
      repository: {
        getAccount: () => ({ id: 'payer', address: payer.publicKey(), networkId: 'stellar-testnet' }),
        listSignersForAccount: () => [{ publicKey: payer.publicKey(), kind: 'protected-software', envelopeJson: '{}' }],
      } as unknown as AccountSignerRepository,
      prefersBiometrics: () => true,
      loadMemoAccount,
    });
    await expect(
      production({
        phase: 'inspect',
        accountId: 'payer',
        accountAddress: payer.publicKey(),
        networkId: 'stellar-testnet',
        networkPassphrase: network,
        transactionXdrBase64: originalXdr,
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(native).not.toHaveBeenCalled();
    expect(loadMemoAccount).not.toHaveBeenCalled();
  });
});
