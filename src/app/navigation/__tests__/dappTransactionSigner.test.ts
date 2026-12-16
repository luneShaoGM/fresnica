import { createReviewedTransactionBiometrics } from '../../../platform/fresnica/native/reviewedTransactionBiometrics';
import { createWholeTransactionProtectionGate } from '../../../capabilities/application-security/wholeTransactionProtectionGate';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Offer } from '../../../capabilities/markets/types';
import { createNetworkAccountRepository } from '../../../capabilities/account/createNetworkAccountRepository';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import {
  Account,
  Asset,
  Claimant,
  LiquidityPoolAsset,
  LiquidityPoolFeeV18,
  Memo,
  MuxedAccount,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import type { AccountRecord } from '../../../capabilities/account/types';
import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import type { LoadDappMemoAccount } from '../../../capabilities/dapp-interaction/checkDappPaymentMemo';
import type { SignerRecord } from '../../../capabilities/signer/types';
import type { DappClaimIntent } from '../../../capabilities/dapp-interaction/dappTransactionIntent';
import { liquidityPoolId } from '../../../platform/stellar/readDappPool';
import { createDappTransactionSigner } from '../createDappTransactionSigner';

const address = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(4));
const destination = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(5));
const networkPassphrase = Networks.TESTNET;

const account: AccountRecord = {
  id: 'account-1',
  address,
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Test',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date('2026-10-27T00:00:00Z'),
  updatedAt: new Date('2026-10-27T00:00:00Z'),
};

const signer: SignerRecord = {
  id: 'signer-1',
  publicKey: address,
  kind: 'protected-software',
  envelopeJson: '{"protected":true}',
  createdAt: account.createdAt,
  updatedAt: account.updatedAt,
};

const loadNoMemoAccount: LoadDappMemoAccount = async address => ({ status: 'inactive', address });

function envelope(): string {
  return new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase })
    .addOperation(Operation.payment({ destination, asset: Asset.native(), amount: '2' }))
    .setTimeout(30)
    .build()
    .toXDR();
}

describe('createDappTransactionSigner', () => {
  it('only hands the reviewed Mainnet Blend envelope to the existing protected signer', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:09:38Z'));
    try {
      const transactionXdrBase64 = readFileSync(
        join(__dirname, '../../../platform/stellar/__tests__/fixtures/blend-mainnet-v21-supply.xdr'),
        'utf8',
      ).trim();
      const networkPassphrase = Networks.PUBLIC;
      const tx = TransactionBuilder.fromXDR(transactionXdrBase64, networkPassphrase);
      if (!('source' in tx)) throw new Error('Expected a regular transaction');
      const mainnetAccount = { ...account, address: tx.source, networkId: 'stellar-mainnet' as const };
      const loadMemoAccount = jest.fn(loadNoMemoAccount);
      const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
      const sign = createDappTransactionSigner({
        sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
        repository: {
          getAccount: () => mainnetAccount,
          listSignersForAccount: () => [{ ...signer, publicKey: tx.source }],
        } as unknown as AccountSignerRepository,
        loadMemoAccount,
      });
      const input = {
        accountId: mainnetAccount.id,
        accountAddress: mainnetAccount.address,
        networkId: mainnetAccount.networkId,
        networkPassphrase,
        transactionXdrBase64,
      };
      const review = await sign({ ...input, phase: 'inspect' });
      if (review.status !== 'ready') throw new Error('Expected a review before signing');
      const signing = { ...input, phase: 'sign' as const, isCurrent: () => true };
      await expect(sign({ ...signing, reviewedHash: review.intent.hash })).resolves.toEqual({
        status: 'passphrase-required',
      });
      await expect(
        sign({ ...signing, reviewedHash: 'different-hash', appPassphrase: 'test-passphrase' }),
      ).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).not.toHaveBeenCalled();

      await expect(
        sign({ ...signing, reviewedHash: review.intent.hash, appPassphrase: 'test-passphrase' }),
      ).resolves.toEqual({ status: 'signed', signedTransaction: 'signed-envelope', signerAddress: tx.source });
      expect(signWithPassphrase).toHaveBeenCalledTimes(1);
      expect(signWithPassphrase).toHaveBeenCalledWith({
        envelopeJson: signer.envelopeJson,
        appPassphrase: 'test-passphrase',
        expectedSignerPublicKey: tx.source,
        transactionXdrBase64,
        networkPassphrase,
      });
      expect(loadMemoAccount).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  it('binds the same strict authentication to an already-reviewable Soroban envelope, never an auth-entry signer', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T02:09:38Z'));
    try {
      const transactionXdrBase64 = readFileSync(join(__dirname, '../../../platform/stellar/__tests__/fixtures/blend-mainnet-v21-supply.xdr'), 'utf8').trim();
      const tx = TransactionBuilder.fromXDR(transactionXdrBase64, Networks.PUBLIC);
      if (!('source' in tx)) throw new Error('expected ordinary envelope');
      const sender = { ...signer, publicKey: tx.source };
      const signWithSystemAuth = jest.fn(async () => 'paired-transaction');
      const signAuthorization = jest.fn();
      const signWithPassphrase = jest.fn();
      const sign = createDappTransactionSigner({
        sdk: createWholeTransactionProtectionGate().bind(
          { signWithPassphrase, signSorobanAuthorizationWithPassphrase: signAuthorization } as unknown as FresnicaSdkPort,
          { listSigners: () => [sender] },
          createReviewedTransactionBiometrics({ hasSignerSystemAuth: async () => true, signWithSystemAuth }),
        ),
        prefersBiometrics: () => true,
        repository: {
          getAccount: () => ({ ...account, networkId: 'stellar-mainnet', address: tx.source }),
          listSignersForAccount: () => [sender],
        } as unknown as AccountSignerRepository,
        loadMemoAccount: loadNoMemoAccount,
      });
      const input = { accountId: account.id, accountAddress: tx.source, networkId: 'stellar-mainnet', networkPassphrase: Networks.PUBLIC, transactionXdrBase64 };
      const review = await sign({ ...input, phase: 'inspect' });
      if (review.status !== 'ready' || !review.biometricReview) throw new Error('expected paired envelope review');
      expect(signWithSystemAuth).not.toHaveBeenCalled();
      await expect(sign({ ...input, phase: 'sign', reviewedHash: review.intent.hash, biometricReview: review.biometricReview,
        isCurrent: () => true })).resolves.toMatchObject({ status: 'signed' });
      expect(signWithSystemAuth).toHaveBeenCalledWith(signer.envelopeJson, tx.source, transactionXdrBase64, Networks.PUBLIC, 'Sign dApp transaction');
      expect(signAuthorization).not.toHaveBeenCalled();
      expect(signWithPassphrase).not.toHaveBeenCalled();
    } finally { clock.mockRestore(); }
  });

  it('checks exact Classic destinations once, skips muxed recipients, and refuses a known missing Memo', async () => {
    const other = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
    const loadMemoAccount = jest.fn<ReturnType<LoadDappMemoAccount>, Parameters<LoadDappMemoAccount>>(async address => {
      if (address === other) throw new Error('Horizon offline');
      return {
        status: 'active',
        account: {
          address,
          subentryCount: 0,
          numSponsoring: 0,
          numSponsored: 0,
          memoRequired: true,
          flags: { authRequired: false, authClawbackEnabled: false },
          balances: [],
        },
      };
    });
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sign = createDappTransactionSigner({
      sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
      repository: {
        getAccount: () => account,
        listSignersForAccount: () => [signer],
      } as unknown as AccountSignerRepository,
      loadMemoAccount,
    });
    const makeEnvelope = (memo?: string) => {
      const tx = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
      for (const recipient of [
        destination,
        destination,
        other,
        new MuxedAccount(new Account(destination, '0'), '17').accountId(),
      ]) {
        tx.addOperation(Operation.payment({ destination: recipient, asset: Asset.native(), amount: '2' }));
      }
      if (memo !== undefined) tx.addMemo(Memo.text(memo));
      return tx.setTimeout(30).build().toXDR();
    };
    const input = {
      accountId: account.id,
      accountAddress: address,
      networkId: account.networkId,
      networkPassphrase,
      transactionXdrBase64: makeEnvelope(),
    };
    const review = await sign({ ...input, phase: 'inspect' });
    expect(review).toMatchObject({
      status: 'ready',
      intent: { memo: null, memoCheck: { required: [destination], unchecked: [other] } },
    });
    expect(loadMemoAccount.mock.calls).toEqual([[destination], [other]]);
    if (review.status !== 'ready') throw new Error('review missing');
    await expect(
      sign({
        ...input,
        phase: 'sign',
        reviewedHash: review.intent.hash,
        isCurrent: () => true,
        appPassphrase: 'passphrase',
      }),
    ).resolves.toEqual({ status: 'memo-review-required', memoCheck: { required: [destination], unchecked: [other] } });
    expect(signWithPassphrase).not.toHaveBeenCalled();
    loadMemoAccount.mockClear();
    const transactionXdrBase64 = makeEnvelope('  入金 café #42 ');
    const withMemo = await sign({ ...input, transactionXdrBase64, phase: 'inspect' });
    expect(withMemo).toMatchObject({ status: 'ready', intent: { memo: '  入金 café #42 ' } });
    if (withMemo.status !== 'ready') throw new Error('review missing');
    await expect(
      sign({
        ...input,
        transactionXdrBase64,
        phase: 'sign',
        reviewedHash: withMemo.intent.hash,
        isCurrent: () => true,
        appPassphrase: 'passphrase',
      }),
    ).resolves.toMatchObject({ status: 'signed' });
    expect(signWithPassphrase).toHaveBeenCalledWith(expect.objectContaining({ transactionXdrBase64 }));
    expect(loadMemoAccount).not.toHaveBeenCalled();
  });

  it('shows an unchecked destination after a bounded lookup and requires a new review if the lookup fails at signing', async () => {
    jest.useFakeTimers();
    try {
      const loadMemoAccount = jest.fn(loadNoMemoAccount);
      const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
      const sign = createDappTransactionSigner({
        sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
        repository: {
          getAccount: () => account,
          listSignersForAccount: () => [signer],
        } as unknown as AccountSignerRepository,
        loadMemoAccount,
      });
      const input = {
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64: envelope(),
      };
      const review = await sign({ ...input, phase: 'inspect' });
      if (review.status !== 'ready') throw new Error('review missing');
      expect(review.intent.memoCheck).toBeUndefined();
      const approval = {
        ...input,
        phase: 'sign' as const,
        reviewedHash: review.intent.hash,
        isCurrent: () => true,
        appPassphrase: 'app passphrase',
      };
      loadMemoAccount.mockImplementationOnce(() => new Promise(() => {}));
      const result = sign(approval);
      await jest.advanceTimersByTimeAsync(4_000);
      const memoCheck = { required: [], unchecked: [destination] };
      await expect(result).resolves.toEqual({ status: 'memo-review-required', memoCheck });
      expect(signWithPassphrase).not.toHaveBeenCalled();
      loadMemoAccount.mockRejectedValueOnce(new Error('offline'));
      await expect(sign({ ...approval, reviewedMemoCheck: memoCheck })).resolves.toMatchObject({ status: 'signed' });

      loadMemoAccount.mockImplementationOnce(() => new Promise(() => {}));
      let current = true;
      const stale = sign({ ...approval, isCurrent: () => current, reviewedMemoCheck: memoCheck });
      current = false;
      await jest.advanceTimersByTimeAsync(4_000);
      await expect(stale).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([true, false])(
    'reviews Classic path payment bounds and signs unchanged XDR (strict send: %s)',
    async strictSend => {
      const issuer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(6));
      const otherIssuer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
      const sendAsset = Asset.native();
      const destAsset = new Asset('USD', issuer);
      const path = [new Asset('USD', otherIssuer), new Asset('EUR', issuer)];
      const payment = strictSend
        ? Operation.pathPaymentStrictSend({ sendAsset, sendAmount: '3', destination, destAsset, destMin: '2', path })
        : Operation.pathPaymentStrictReceive({
            sendAsset,
            sendMax: '3',
            destination,
            destAsset,
            destAmount: '2',
            path,
          });
      const build = (operations: (typeof payment)[]) => {
        const tx = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
        for (const operation of operations) tx.addOperation(operation);
        return tx.setTimeout(30).build().toXDR();
      };
      const transactionXdrBase64 = build([payment]);
      const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
      const sign = createDappTransactionSigner({
        loadMemoAccount: loadNoMemoAccount,
        sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
        repository: {
          getAccount: () => account,
          listSignersForAccount: () => [signer],
        } as unknown as AccountSignerRepository,
      });
      const input = {
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64,
      };
      await expect(
        sign({ ...input, phase: 'inspect', transactionXdrBase64: build([payment, payment]) }),
      ).resolves.toMatchObject({ status: 'ready', intent: { operations: [{ destination }, { destination }] } });
      const result = await sign({ ...input, phase: 'inspect' });
      expect(result).toMatchObject({
        status: 'ready',
        intent: {
          operations: [
            {
              type: strictSend ? 'path-payment-strict-send' : 'path-payment-strict-receive',
              destination,
              sendAsset: { code: 'XLM' },
              destinationAsset: { code: 'USD', issuer },
              sendAmount: '3.0000000',
              destinationAmount: '2.0000000',
              path: [
                { code: 'USD', issuer: otherIssuer },
                { code: 'EUR', issuer },
              ],
            },
          ],
        },
      });
      if (result.status !== 'ready') throw new Error('no-path-payment-intent');
      expect(signWithPassphrase).not.toHaveBeenCalled();
      const approval = {
        ...input,
        phase: 'sign' as const,
        reviewedHash: result.intent.hash,
        appPassphrase: 'test app passphrase',
        isCurrent: () => true,
      };
      await expect(sign({ ...approval, networkPassphrase: Networks.PUBLIC })).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).not.toHaveBeenCalled();
      await expect(sign(approval)).resolves.toMatchObject({ status: 'signed', signerAddress: address });
      expect(signWithPassphrase).toHaveBeenCalledTimes(1);
      expect(signWithPassphrase).toHaveBeenCalledWith({
        appPassphrase: approval.appPassphrase,
        envelopeJson: signer.envelopeJson,
        expectedSignerPublicKey: address,
        transactionXdrBase64,
        networkPassphrase,
      });
    },
  );

  it('inspects the target-network context of an existing Classic wallet but rejects another network before auth', async () => {
    const records = new InMemoryAccountSignerRepository();
    records.createAccountWithSigner({
      account: { ...account, networkId: 'stellar-mainnet' },
      signer,
      attachedAt: account.createdAt,
    });
    const sdk = { hasSignerSystemAuth: jest.fn() } as unknown as FresnicaSdkPort;
    const sign = createDappTransactionSigner({
      loadMemoAccount: loadNoMemoAccount,
      sdk,
      repository: createNetworkAccountRepository(records, 'stellar-testnet'),
    });
    const input = {
      phase: 'inspect' as const,
      accountId: account.id,
      accountAddress: address,
      networkId: 'stellar-testnet',
      networkPassphrase,
      transactionXdrBase64: envelope(),
    };
    await expect(sign(input)).resolves.toMatchObject({ status: 'ready' });
    await expect(sign({ ...input, networkId: 'stellar-mainnet' })).resolves.toEqual({ status: 'unsupported-signer' });
    expect(sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
    expect(records.getAccount(account.id)?.networkId).toBe('stellar-mainnet');
  });

  it('inspects the exact envelope and signs that same XDR', async () => {
    const transactionXdrBase64 = envelope();
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sdk = {
      hasSignerSystemAuth: jest.fn().mockResolvedValue(true),
      signWithPassphrase,
    } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository, loadMemoAccount: loadNoMemoAccount });
    const input = {
      accountId: account.id,
      accountAddress: address,
      networkId: account.networkId,
      networkPassphrase,
      transactionXdrBase64,
    };

    const inspected = await sign({ ...input, phase: 'inspect' });
    expect(inspected).toMatchObject({
      status: 'ready',
      intent: { source: address, fee: '100', operations: [{ destination, amount: '2.0000000', assetCode: 'XLM' }] },
    });
    if (inspected.status !== 'ready') throw new Error('invalid-inspection');
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...input,
        phase: 'sign',
        reviewedHash: inspected.intent.hash,
        isCurrent: () => true,
      }),
    ).resolves.toEqual({
      status: 'signed',
      signedTransaction: 'signed-envelope',
      signerAddress: address,
    });
    expect(signWithPassphrase).toHaveBeenCalledWith(expect.objectContaining({ transactionXdrBase64 }));
  });

  it('refuses to sign changed destinations and stale authorization before native auth', async () => {
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sdk = {
      hasSignerSystemAuth: jest.fn().mockResolvedValue(true),
      signWithPassphrase,
    } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository, loadMemoAccount: loadNoMemoAccount });
    const first = envelope();
    const inspected = await sign({
      phase: 'inspect',
      accountId: account.id,
      accountAddress: address,
      networkId: account.networkId,
      networkPassphrase,
      transactionXdrBase64: first,
    });
    if (inspected.status !== 'ready') throw new Error('no-intent');
    const changed = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase })
      .addOperation(Operation.payment({ destination: address, asset: Asset.native(), amount: '2' }))
      .setTimeout(30)
      .build()
      .toXDR();
    const fields = { accountId: account.id, accountAddress: address, networkId: account.networkId, networkPassphrase };
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...fields,
        phase: 'sign',
        transactionXdrBase64: changed,
        reviewedHash: inspected.intent.hash,
        isCurrent: () => true,
      }),
    ).resolves.toEqual({ status: 'invalid' });
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...fields,
        phase: 'sign',
        transactionXdrBase64: first,
        reviewedHash: inspected.intent.hash,
        isCurrent: () => false,
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });

  it('rejects an envelope that cannot be parsed before asking for a signature', async () => {
    const sdk = { hasSignerSystemAuth: jest.fn() } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository, loadMemoAccount: loadNoMemoAccount });

    await expect(
      sign({
        phase: 'inspect',
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64: 'AAAA',
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
  });

  it('separately reviews account creation and positive Classic trustline limits', async () => {
    const sdk = { signWithPassphrase: jest.fn() } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository, loadMemoAccount: loadNoMemoAccount });
    const builder = () => new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
    const inspection = (transactionXdrBase64: string) =>
      sign({
        phase: 'inspect',
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64,
      });
    const create = Operation.createAccount({ destination, startingBalance: '5' });
    const line = (limit: string) => Operation.changeTrust({ asset: new Asset('USD', destination), limit });
    await expect(inspection(builder().addOperation(create).setTimeout(30).build().toXDR())).resolves.toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'create-account', destination, amount: '5.0000000' }] },
    });
    await expect(inspection(builder().addOperation(line('4')).setTimeout(30).build().toXDR())).resolves.toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'change-trust', assetIssuer: destination, limit: '4.0000000' }] },
    });
    await expect(inspection(builder().addOperation(line('0')).setTimeout(30).build().toXDR())).resolves.toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'remove-trust', assetIssuer: destination, limit: '0.0000000' }] },
    });
    await expect(
      inspection(builder().addOperation(line('4')).addOperation(create).setTimeout(30).build().toXDR()),
    ).resolves.toEqual({ status: 'invalid' });
    expect(sdk.signWithPassphrase).not.toHaveBeenCalled();
  });
});

describe('dApp Classic order signing', () => {
  const asset = new Asset('USDC', destination);
  const buy = Operation.manageBuyOffer({
    selling: Asset.native(),
    buying: asset,
    buyAmount: '3',
    price: { n: 5, d: 2 },
  });
  const sell = Operation.manageSellOffer({
    selling: asset,
    buying: Asset.native(),
    amount: '3',
    price: { n: 5, d: 2 },
  });

  function setup(
    networkId: 'stellar-mainnet' | 'stellar-testnet',
    operations: Array<typeof buy>,
    fee = '100',
    options: {
      missingLine?: boolean;
      issuerRequiresAuth?: boolean;
      balance?: string;
      existingOffer?: Offer;
      strict?: { hasExactEnrollment(envelopeJson: string, key: string): Promise<boolean> };
    } = {},
  ) {
    const networkPassphrase = networkId === 'stellar-mainnet' ? Networks.PUBLIC : Networks.TESTNET;
    const builder = new TransactionBuilder(new Account(address, '7'), { fee, networkPassphrase });
    for (const operation of operations) builder.addOperation(operation);
    const envelope = builder.setTimeout(180).build();
    const input = {
      accountId: account.id,
      accountAddress: address,
      networkId,
      networkPassphrase,
      transactionXdrBase64: envelope.toXDR(),
    };
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    let balance = options.balance ?? '100';
    let beforeLedger: () => void | Promise<void> = () => {};
    let hasLine = !options.missingLine;
    let existingOffer = options.existingOffer;
    let beforeIssuer: (() => Promise<void>) | undefined;
    const loadMemoAccount: LoadDappMemoAccount = async key => ({
      status: 'active',
      account: {
        address: key,
        subentryCount: 1,
        numSponsoring: 0,
        numSponsored: 0,
        flags: { authRequired: key === destination && options.issuerRequiresAuth === true, authClawbackEnabled: false },
        balances: [
          { kind: 'native', balance, sellingLiabilities: existingOffer ? '2' : '0', buyingLiabilities: '0' },
          ...(key === address && hasLine
            ? [
                {
                  kind: 'credit' as const,
                  code: 'USDC',
                  issuer: destination,
                  balance: '10',
                  limit: '100',
                  sellingLiabilities: '0',
                  buyingLiabilities: existingOffer ? '1' : '0',
                  isAuthorized: true,
                  isAuthorizedToMaintainLiabilities: true,
                  isClawbackEnabled: false,
                },
              ]
            : []),
        ],
      },
    });
    let biometricEnabled = true;
    let activeSigner = signer;
    const signWithSystemAuth = jest.fn(async () => 'signed-by-biometrics');
    // The ordinary SDK's biometric method stays blocked even in the paired-adapter fixture.
    const genericSystemAuth = jest.fn().mockRejectedValue(new Error('app-passphrase-required'));
    const native = { signWithPassphrase, signWithSystemAuth: genericSystemAuth } as unknown as FresnicaSdkPort;
    const strict = options.strict && createReviewedTransactionBiometrics({
      hasSignerSystemAuth: options.strict.hasExactEnrollment,
      signWithSystemAuth,
    });
    const sign = createDappTransactionSigner({
      sdk: createWholeTransactionProtectionGate().bind(native, { listSigners: () => [activeSigner] }, strict),
      prefersBiometrics: () => biometricEnabled,
      repository: {
        getAccount: () => ({ ...account, networkId }),
        listSignersForAccount: () => [activeSigner],
      } as unknown as AccountSignerRepository,
      loadMemoAccount: async key => {
        if (key === destination) await beforeIssuer?.();
        return loadMemoAccount(key);
      },
      loadOwnedOffer: async () => {
        if (!existingOffer) throw new Error('offer_not_found');
        return existingOffer;
      },
      loadLedgerParameters: async () => {
        await beforeLedger();
        return { baseFeeStroops: 100, baseReserveStroops: 5_000_000 };
      },
    });
    return {
      sign,
      input,
      signWithPassphrase,
      setOffer: (offer: Offer | undefined) => {
        existingOffer = offer;
      },
      signWithSystemAuth,
      genericSystemAuth,
      disableBiometrics: () => {
        biometricEnabled = false;
      },
      rotate: () => {
        activeSigner = { ...signer, envelopeJson: 'reprotected' };
      },
      onLedger: (hook: () => void | Promise<void>) => {
        beforeLedger = hook;
      },
      onIssuer: (hook: () => Promise<void>) => {
        beforeIssuer = hook;
      },
      expiresAt: Number(envelope.timeBounds?.maxTime) * 1000,
      addLine: () => {
        hasLine = true;
      },
      exhaust: () => {
        balance = '1.6';
      },
    };
  }

  it.each([
    ['stellar-mainnet', 'buy', buy],
    ['stellar-testnet', 'sell', sell],
  ] as const)('reviews a %s %s with exact price and signs the original XDR only', async (network, side, operation) => {
    const { sign, input, signWithPassphrase } = setup(network, [operation]);
    const result = await sign({ ...input, phase: 'inspect' });
    expect(result).toMatchObject({
      status: 'ready',
      intent: {
        operations: [
          {
            type: 'create-offer',
            side,
            amount: '3.0000000',
            price: { n: 5, d: 2 },
            buying: side === 'buy' ? { code: 'USDC', issuer: destination } : { code: 'XLM' },
            selling: side === 'buy' ? { code: 'XLM' } : { code: 'USDC', issuer: destination },
          },
        ],
      },
    });
    if (result.status !== 'ready') throw new Error('missing review');
    expect(signWithPassphrase).not.toHaveBeenCalled();
    await expect(
      sign({ ...input, phase: 'sign', reviewedHash: result.intent.hash, isCurrent: () => true, appPassphrase: 'test' }),
    ).resolves.toMatchObject({ status: 'signed' });
    expect(signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({ transactionXdrBase64: input.transactionXdrBase64 }),
    );
  });

  async function biometricOrder() {
    const hasExactEnrollment = jest.fn(async (_envelope: string, _key: string) => true);
    const f = setup('stellar-mainnet', [buy], '100', { strict: { hasExactEnrollment } });
    const inspected = await f.sign({ ...f.input, phase: 'inspect' });
    if (inspected.status !== 'ready' || !inspected.biometricReview) throw new Error('Missing staged biometric review');
    const approval = {
      ...f.input,
      phase: 'sign' as const,
      reviewedHash: inspected.intent.hash,
      biometricReview: inspected.biometricReview,
      isCurrent: () => true,
    };
    return { ...f, approval, hasExactEnrollment };
  }

  it('signs the same reviewed FEX order with a fresh exact-envelope biometric proof, without a password or submit', async () => {
    const f = await biometricOrder();
    expect(f.hasExactEnrollment).not.toHaveBeenCalled();
    expect(f.signWithSystemAuth).not.toHaveBeenCalled();
    await expect(f.sign({ ...f.approval, biometricReview: {} })).resolves.toEqual({ status: 'invalid' });
    await expect(f.sign({ ...f.approval, biometricReview: undefined })).resolves.toEqual({
      status: 'passphrase-required',
    });
    await expect(f.sign(f.approval)).resolves.toEqual({
      status: 'signed',
      signedTransaction: 'signed-by-biometrics',
      signerAddress: address,
    });
    expect(f.hasExactEnrollment.mock.calls).toEqual([[signer.envelopeJson, address]]);
    expect(f.signWithSystemAuth.mock.calls).toEqual([[
      signer.envelopeJson, address, f.input.transactionXdrBase64, Networks.PUBLIC, 'Sign dApp transaction',
    ]]);
    expect(f.genericSystemAuth).not.toHaveBeenCalled();
    expect(f.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('keeps a shipping order password-only even with the preference on and an ordinary biometric method present', async () => {
    const f = setup('stellar-mainnet', [buy]);
    const review = await f.sign({ ...f.input, phase: 'inspect' });
    if (review.status !== 'ready') throw new Error('missing review');
    expect(review.biometricReview).toBeUndefined();
    await expect(f.sign({
      ...f.input, phase: 'sign', reviewedHash: review.intent.hash, isCurrent: () => true,
    })).resolves.toEqual({ status: 'passphrase-required' });
    expect(f.genericSystemAuth).not.toHaveBeenCalled();
    expect(f.signWithSystemAuth).not.toHaveBeenCalled();
    expect(f.signWithPassphrase).not.toHaveBeenCalled();
  });

  it.each(['system-auth-unavailable', 'system-auth-not-enrolled', 'system-auth-locked-out'])(
    'offers a new wallet password step on typed %s only; re-runs offer preflight on password submit',
    async code => {
      const f = await biometricOrder();
      f.signWithSystemAuth.mockRejectedValueOnce({ code });
      await expect(f.sign(f.approval)).resolves.toEqual({ status: 'passphrase-required' });
      expect(f.signWithPassphrase).not.toHaveBeenCalled();
      f.exhaust();
      await expect(f.sign({ ...f.approval, appPassphrase: 'manual choice' })).resolves.toEqual({
        status: 'offer-preflight-failed',
      });
      expect(f.signWithPassphrase).not.toHaveBeenCalled();
    },
  );

  it('permits an explicit retry of a wrong wallet password, never a second biometric attempt or duplicate successful fallback', async () => {
    const f = await biometricOrder();
    f.signWithSystemAuth.mockRejectedValueOnce({ code: 'system-auth-locked-out' });
    expect(await f.sign(f.approval)).toEqual({ status: 'passphrase-required' });
    f.signWithPassphrase.mockRejectedValueOnce({ code: 'invalid-passcode' });
    await expect(f.sign({ ...f.approval, appPassphrase: 'wrong' })).rejects.toMatchObject({ code: 'invalid-passcode' });
    const correct = { ...f.approval, appPassphrase: 'correct' };
    const results = await Promise.all([f.sign(correct), f.sign(correct)]);
    expect(results.filter(result => result.status === 'signed')).toHaveLength(1);
    expect(results.filter(result => result.status === 'invalid')).toHaveLength(1);
    expect(f.signWithPassphrase).toHaveBeenCalledTimes(2);
    expect(f.signWithSystemAuth).toHaveBeenCalledTimes(1);
  });

  it.each(['auth-in-progress', 'user-cancel', 'system-auth-failed', 'system-auth-invalidated', 'other'])(
    'does not downgrade %s to a password attempt',
    async code => {
      const f = await biometricOrder();
      f.signWithSystemAuth.mockRejectedValueOnce({ code });
      await expect(f.sign(f.approval)).rejects.toMatchObject({ code: code === 'other' ? 'native-error' : code });
      expect(f.signWithPassphrase).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['ordinary payment', [Operation.payment({ destination, asset: Asset.native(), amount: '2' })]],
    ['mixed payment batch', [
      Operation.payment({ destination, asset: Asset.native(), amount: '1' }),
      Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '1', destination, destAsset: asset, destMin: '0.1', path: [] }),
    ]],
    ['account creation', [Operation.createAccount({ destination, startingBalance: '5' })]],
  ] as const)('uses the same one-use reviewed biometric step for %s', async (_label, operations) => {
    const strict = { hasExactEnrollment: jest.fn(async () => true) };
    const f = setup('stellar-mainnet', [...operations], '100', { strict });
    const review = await f.sign({ ...f.input, phase: 'inspect' });
    if (review.status !== 'ready' || !review.biometricReview) throw new Error('missing biometric review');
    expect(strict.hasExactEnrollment).not.toHaveBeenCalled();
    const input = { ...f.input, phase: 'sign' as const, reviewedHash: review.intent.hash, biometricReview: review.biometricReview, isCurrent: () => true };
    await expect(f.sign({ ...input, appPassphrase: 'not an approved fallback' })).resolves.toEqual({ status: 'invalid' });
    const results = await Promise.all([f.sign(input), f.sign(input)]);
    expect(results.filter(result => result.status === 'signed')).toHaveLength(1);
    expect(results.filter(result => result.status === 'invalid')).toHaveLength(1);
    await expect(f.sign(input)).resolves.toEqual({ status: 'invalid' });
    expect(f.signWithSystemAuth).toHaveBeenCalledTimes(1);
    expect(f.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('does not advertise a ticket for unsupported XDR or when the user preference is off', async () => {
    const strict = { hasExactEnrollment: jest.fn(async () => true) };
    const unsupported = setup('stellar-mainnet', [Operation.accountMerge({ destination })], '100', { strict });
    expect(await unsupported.sign({ ...unsupported.input, phase: 'inspect' })).toEqual({ status: 'invalid' });
    const order = setup('stellar-mainnet', [buy], '100', { strict });
    order.disableBiometrics();
    expect(await order.sign({ ...order.input, phase: 'inspect' })).not.toHaveProperty('biometricReview');
    expect(strict.hasExactEnrollment).not.toHaveBeenCalled();
  });

  it('rejects stale signer ciphertext even for a subsequent password fallback; disabling preference prevents biometric dispatch', async () => {
    const f = await biometricOrder();
    f.disableBiometrics();
    await expect(f.sign(f.approval)).resolves.toEqual({ status: 'passphrase-required' });
    expect(f.hasExactEnrollment).not.toHaveBeenCalled();
    f.rotate();
    await expect(f.sign({ ...f.approval, appPassphrase: 'secret' })).resolves.toEqual({ status: 'invalid' });
    expect(f.signWithPassphrase).not.toHaveBeenCalled();
  });

  it.each(['enrollment', 'native'] as const)('rejects a retired request across the awaited %s result', async stage => {
    const f = await biometricOrder();
    let current = true;
    if (stage === 'enrollment') f.hasExactEnrollment.mockImplementationOnce(async () => (current = false));
    else
      f.signWithSystemAuth.mockImplementationOnce(async () => {
        current = false;
        return 'retired-signature';
      });
    await expect(f.sign({ ...f.approval, isCurrent: () => current })).resolves.toEqual({
      status: 'unsupported-signer',
    });
    expect(f.signWithSystemAuth).toHaveBeenCalledTimes(stage === 'native' ? 1 : 0);
    expect(f.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('reviews a passive sell with the exact price and reuses the new-offer preflight', async () => {
    const operation = Operation.createPassiveSellOffer({
      selling: asset,
      buying: Asset.native(),
      amount: '3',
      price: { n: 11, d: 7 },
    });
    const { sign, input, signWithPassphrase } = setup('stellar-mainnet', [operation]);
    const result = await sign({ ...input, phase: 'inspect' });
    expect(result).toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'create-offer', passive: true, side: 'sell', price: { n: 11, d: 7 } }] },
    });
    if (result.status !== 'ready') throw new Error('Missing passive offer review');
    await expect(
      sign({
        ...input,
        phase: 'sign',
        reviewedHash: result.intent.hash,
        isCurrent: () => true,
        appPassphrase: 'test',
      }),
    ).resolves.toMatchObject({ status: 'signed' });
    expect(signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({ transactionXdrBase64: input.transactionXdrBase64 }),
    );
  });

  it('rechecks reserve and balance immediately before signing and uses the envelope fee', async () => {
    const { sign, input, signWithPassphrase, exhaust } = setup('stellar-mainnet', [buy]);
    const result = await sign({ ...input, phase: 'inspect' });
    if (result.status !== 'ready') throw new Error('missing review');
    exhaust();
    await expect(
      sign({ ...input, phase: 'sign', reviewedHash: result.intent.hash, isCurrent: () => true, appPassphrase: 'test' }),
    ).resolves.toEqual({ status: 'offer-preflight-failed' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
    const highFee = setup('stellar-mainnet', [buy], '1000000000');
    await expect(highFee.sign({ ...highFee.input, phase: 'inspect' })).resolves.toEqual({
      status: 'offer-preflight-failed',
    });
  });

  it('rejects mismatched or reversed trustline bundles and a trustline plus edit', async () => {
    for (const operations of [
      [
        Operation.changeTrust({ asset: new Asset('USDC', StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(8))) }),
        buy,
      ],
      [buy, Operation.changeTrust({ asset })],
      [
        Operation.changeTrust({ asset }),
        Operation.manageBuyOffer({
          selling: Asset.native(),
          buying: asset,
          buyAmount: '3',
          price: '2.5',
          offerId: '42',
        }),
      ],
    ]) {
      const { sign, input, signWithPassphrase } = setup('stellar-mainnet', operations);
      await expect(sign({ ...input, phase: 'inspect' })).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).not.toHaveBeenCalled();
    }
  });
  it.each(['stellar-mainnet', 'stellar-testnet'] as const)(
    'reviews both operations and signs the original bundle on %s',
    async network => {
      const operations = [Operation.changeTrust({ asset }), buy];
      const { sign, input, signWithPassphrase } = setup(network, operations, '100', { missingLine: true });
      const result = await sign({ ...input, phase: 'inspect' });
      expect(result).toMatchObject({
        status: 'ready',
        intent: {
          fee: '200',
          operations: [
            { type: 'change-trust', assetCode: 'USDC', assetIssuer: destination, limit: '922337203685.4775807' },
            { type: 'create-offer', side: 'buy', buying: { code: 'USDC', issuer: destination }, price: { n: 5, d: 2 } },
          ],
        },
      });
      if (result.status !== 'ready') throw new Error('missing review');
      await expect(
        sign({
          ...input,
          phase: 'sign',
          reviewedHash: result.intent.hash,
          isCurrent: () => true,
          appPassphrase: 'test',
        }),
      ).resolves.toMatchObject({ status: 'signed' });
      expect(signWithPassphrase).toHaveBeenCalledWith(
        expect.objectContaining({ transactionXdrBase64: input.transactionXdrBase64 }),
      );
    },
  );

  it('rejects an undersized new line, an issuer requiring authorization, or insufficient two-entry reserve', async () => {
    for (const [limit, options] of [
      ['2', { missingLine: true }],
      ['10', { missingLine: true, issuerRequiresAuth: true }],
      ['10', { missingLine: true, balance: '9.75' }],
    ] as const) {
      const { sign, input, signWithPassphrase } = setup(
        'stellar-mainnet',
        [Operation.changeTrust({ asset, limit }), buy],
        '100',
        options,
      );
      await expect(sign({ ...input, phase: 'inspect' })).resolves.toEqual({ status: 'offer-preflight-failed' });
      expect(signWithPassphrase).not.toHaveBeenCalled();
    }
  });

  it('does not silently change an existing trustline if it appears after review', async () => {
    const { sign, input, signWithPassphrase, addLine } = setup(
      'stellar-mainnet',
      [Operation.changeTrust({ asset }), buy],
      '100',
      { missingLine: true },
    );
    const result = await sign({ ...input, phase: 'inspect' });
    if (result.status !== 'ready') throw new Error('missing review');
    addLine();
    await expect(
      sign({ ...input, phase: 'sign', reviewedHash: result.intent.hash, isCurrent: () => true, appPassphrase: 'test' }),
    ).resolves.toEqual({ status: 'offer-preflight-failed' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });
  it('rejects a trustline that appears while issuer preflight is pending', async () => {
    const { sign, input, signWithPassphrase, addLine, onIssuer } = setup(
      'stellar-mainnet',
      [Operation.changeTrust({ asset }), buy],
      '100',
      { missingLine: true },
    );
    const result = await sign({ ...input, phase: 'inspect' });
    if (result.status !== 'ready') throw new Error('missing review');
    let issuerStarted!: () => void;
    let issuerFinished!: () => void;
    const started = new Promise<void>(resolve => {
      issuerStarted = resolve;
    });
    const pendingIssuer = new Promise<void>(resolve => {
      issuerFinished = resolve;
    });
    onIssuer(() => {
      issuerStarted();
      return pendingIssuer;
    });

    const signing = sign({
      ...input,
      phase: 'sign',
      reviewedHash: result.intent.hash,
      isCurrent: () => true,
      appPassphrase: 'test',
    });
    await started;
    addLine();
    issuerFinished();

    await expect(signing).resolves.toEqual({ status: 'offer-preflight-failed' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });

  it.each(['single order', 'trustline bundle'] as const)('never signs a %s at or after its own maxTime', async kind => {
    const bundled = kind === 'trustline bundle';
    const { sign, input, signWithPassphrase, onLedger, expiresAt } = setup(
      'stellar-mainnet',
      bundled ? [Operation.changeTrust({ asset }), buy] : [buy],
      '100',
      { missingLine: bundled },
    );
    const clock = jest.spyOn(Date, 'now').mockReturnValue(expiresAt - 1_000);
    try {
      const reviewed = await sign({ ...input, phase: 'inspect' });
      if (reviewed.status !== 'ready') throw new Error('missing review');
      const confirm = () =>
        sign({
          ...input,
          phase: 'sign',
          reviewedHash: reviewed.intent.hash,
          isCurrent: () => true,
          appPassphrase: 'test',
        });

      // Review is still open at first; the ledger read crosses the boundary.
      onLedger(() => {
        clock.mockReturnValue(expiresAt);
      });
      await expect(confirm()).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).not.toHaveBeenCalled();

      const ledgerRead = jest.fn();
      onLedger(ledgerRead);
      await expect(confirm()).resolves.toEqual({ status: 'invalid' });
      await expect(sign({ ...input, phase: 'inspect' })).resolves.toEqual({ status: 'invalid' });
      expect(ledgerRead).not.toHaveBeenCalled();
      expect(signWithPassphrase).not.toHaveBeenCalled();

      clock.mockReturnValue(expiresAt - 1);
      signWithPassphrase.mockImplementationOnce(async () => {
        clock.mockReturnValue(expiresAt);
        return 'signed-but-expired';
      });
      await expect(confirm()).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });
  const openOffer: Offer = {
    id: '42',
    seller: address,
    selling: { kind: 'native' },
    buying: { kind: 'credit', code: 'USDC', issuer: destination },
    amount: '2.0000000',
    price: { n: 1, d: 2 },
  };
  const update = Operation.manageBuyOffer({
    selling: Asset.native(),
    buying: asset,
    buyAmount: '4',
    price: { n: 5, d: 2 },
    offerId: '42',
  });
  // FEX creates a zero-amount sell operation when cancelling an existing offer.
  const cancel = Operation.manageSellOffer({
    selling: Asset.native(),
    buying: asset,
    amount: '0',
    price: { n: 1, d: 2 },
    offerId: '42',
  });

  it.each([['edit', update], ['cancel', cancel]] as const)(
    'dispatches a reviewed %s only to the paired order bridge and only with the original transaction',
    async (_, operation) => {
      const hasExactEnrollment = jest.fn(async () => true);
      const f = setup('stellar-mainnet', [operation], '100', { existingOffer: openOffer, strict: { hasExactEnrollment } });
      const review = await f.sign({ ...f.input, phase: 'inspect' });
      if (review.status !== 'ready' || !review.biometricReview) throw new Error('missing biometric review');
      expect(hasExactEnrollment).not.toHaveBeenCalled();
      expect(f.signWithSystemAuth).not.toHaveBeenCalled();
      await expect(f.sign({
        ...f.input, phase: 'sign', reviewedHash: review.intent.hash, reviewedOffer: review.intent.reviewedOffer,
        biometricReview: review.biometricReview, isCurrent: () => true,
      })).resolves.toMatchObject({ status: 'signed', signedTransaction: 'signed-by-biometrics' });
      expect(hasExactEnrollment.mock.calls).toEqual([[signer.envelopeJson, address]]);
      expect(f.signWithSystemAuth.mock.calls).toEqual([[
        signer.envelopeJson, address, f.input.transactionXdrBase64, Networks.PUBLIC, 'Sign dApp transaction',
      ]]);
      expect(f.genericSystemAuth).not.toHaveBeenCalled();
      expect(f.signWithPassphrase).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['update-offer', update],
    ['cancel-offer', cancel],
  ] as const)('reviews %s for the current owner and passes only the exact original XDR', async (type, operation) => {
    const { sign, input, signWithPassphrase } = setup('stellar-mainnet', [operation], '100', {
      existingOffer: openOffer,
    });
    const result = await sign({ ...input, phase: 'inspect' });
    expect(result).toMatchObject({
      status: 'ready',
      intent: { reviewedOffer: openOffer, operations: [{ type, offerId: '42' }] },
    });
    if (result.status !== 'ready') throw new Error('missing review');
    await expect(
      sign({
        ...input,
        phase: 'sign',
        reviewedHash: result.intent.hash,
        reviewedOffer: result.intent.reviewedOffer,
        isCurrent: () => true,
        appPassphrase: 'test',
      }),
    ).resolves.toMatchObject({ status: 'signed' });
    expect(signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({ transactionXdrBase64: input.transactionXdrBase64 }),
    );
  });

  it.each([
    ['update', update],
    ['cancel', cancel],
  ] as const)('rejects a fill during ledger preflight before signing an order %s', async (_, operation) => {
    const { sign, input, signWithPassphrase, onLedger, setOffer } = setup('stellar-mainnet', [operation], '100', {
      existingOffer: openOffer,
    });
    const result = await sign({ ...input, phase: 'inspect' });
    if (result.status !== 'ready') throw new Error('missing review');
    let startLedger!: () => void;
    let finishLedger!: () => void;
    const ledgerStarted = new Promise<void>(resolve => {
      startLedger = resolve;
    });
    const pendingLedger = new Promise<void>(resolve => {
      finishLedger = resolve;
    });
    onLedger(() => {
      startLedger();
      return pendingLedger;
    });
    const confirmation = sign({
      ...input,
      phase: 'sign',
      reviewedHash: result.intent.hash,
      reviewedOffer: result.intent.reviewedOffer,
      isCurrent: () => true,
      appPassphrase: 'test',
    });
    await ledgerStarted;
    setOffer({ ...openOffer, amount: '1.0000000' });
    finishLedger();
    await expect(confirmation).resolves.toEqual({ status: 'offer-preflight-failed' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });

  it('rejects wrong-owner and wrong-pair offers at review and stale or absent orders at signing', async () => {
    const { sign, input, signWithPassphrase, setOffer } = setup('stellar-testnet', [update], '100', {
      existingOffer: openOffer,
    });
    for (const changed of [
      { ...openOffer, seller: destination },
      { ...openOffer, buying: { kind: 'credit' as const, code: 'USDT', issuer: destination } },
    ]) {
      setOffer(changed);
      await expect(sign({ ...input, phase: 'inspect' })).resolves.toEqual({ status: 'offer-preflight-failed' });
    }
    setOffer(openOffer);
    const result = await sign({ ...input, phase: 'inspect' });
    if (result.status !== 'ready') throw new Error('missing review');
    for (const changed of [{ ...openOffer, amount: '1' }, undefined]) {
      setOffer(changed);
      await expect(
        sign({
          ...input,
          phase: 'sign',
          reviewedHash: result.intent.hash,
          reviewedOffer: result.intent.reviewedOffer,
          isCurrent: () => true,
          appPassphrase: 'test',
        }),
      ).resolves.toEqual({ status: 'offer-preflight-failed' });
    }
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });
});

describe('reviewed Classic dApp payment Memo types', () => {
  const digest = '0011aaff'.repeat(8);
  const typedMemos = [
    ['id', '0', Memo.id('0')],
    ['id', '18446744073709551615', Memo.id('18446744073709551615')],
    ['hash', digest, Memo.hash(digest)],
    ['return', digest, Memo.return(digest)],
  ] as const;

  function setup(memo: Memo, operation = Operation.payment({ destination, asset: Asset.native(), amount: '2' })) {
    const transactionXdrBase64 = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase })
      .addOperation(operation)
      .addMemo(memo)
      .setTimeout(30)
      .build()
      .toXDR();
    const loadMemoAccount = jest.fn(loadNoMemoAccount);
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sign = createDappTransactionSigner({
      sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
      repository: {
        getAccount: () => account,
        listSignersForAccount: () => [signer],
      } as unknown as AccountSignerRepository,
      loadMemoAccount,
    });
    return {
      sign,
      input: {
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64,
      },
      loadMemoAccount,
      signWithPassphrase,
    };
  }

  it.each(typedMemos)(
    'preserves type %s and complete value %s in review and exact signed XDR',
    async (memoType, value, memo) => {
      const { sign, input, signWithPassphrase, loadMemoAccount } = setup(memo);
      const result = await sign({ ...input, phase: 'inspect' });
      expect(result).toMatchObject({ status: 'ready', intent: { memoType, memo: value } });
      if (result.status !== 'ready') throw new Error('review missing');
      expect(signWithPassphrase).not.toHaveBeenCalled();
      await expect(
        sign({
          ...input,
          phase: 'sign',
          reviewedHash: result.intent.hash,
          isCurrent: () => true,
          appPassphrase: 'test',
        }),
      ).resolves.toMatchObject({ status: 'signed' });
      expect(signWithPassphrase).toHaveBeenCalledWith(
        expect.objectContaining({ transactionXdrBase64: input.transactionXdrBase64 }),
      );
      expect(loadMemoAccount).not.toHaveBeenCalled();
    },
  );

  it('does not confuse Hash and Return for identical bytes', async () => {
    const first = setup(Memo.hash(digest));
    const second = setup(Memo.return(digest));
    const review = await first.sign({ ...first.input, phase: 'inspect' });
    if (review.status !== 'ready') throw new Error('review missing');
    await expect(
      second.sign({
        ...second.input,
        phase: 'sign',
        reviewedHash: review.intent.hash,
        isCurrent: () => true,
        appPassphrase: 'test',
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(second.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('allows typed Path Payment but does not broaden typed Memo to account creation', async () => {
    const path = setup(
      Memo.id('123'),
      Operation.pathPaymentStrictSend({
        sendAsset: Asset.native(),
        sendAmount: '2',
        destination,
        destAsset: new Asset('USD', address),
        destMin: '1',
        path: [],
      }),
    );
    await expect(path.sign({ ...path.input, phase: 'inspect' })).resolves.toMatchObject({
      status: 'ready',
      intent: { memoType: 'id', memo: '123', operations: [{ type: 'path-payment-strict-send' }] },
    });
    const create = setup(Memo.id('123'), Operation.createAccount({ destination, startingBalance: '2' }));
    await expect(create.sign({ ...create.input, phase: 'inspect' })).resolves.toEqual({ status: 'invalid' });
  });
});

describe('expanded dApp transaction review', () => {
  const credit = new Asset('USD', destination);
  const line = new LiquidityPoolAsset(Asset.native(), credit, LiquidityPoolFeeV18);
  const poolId = liquidityPoolId(line);
  const claimId = '00000000' + 'ae'.repeat(32);
  const payment = Operation.payment({ destination, asset: Asset.native(), amount: '1' });
  const pathPayment = Operation.pathPaymentStrictSend({
    sendAsset: Asset.native(),
    sendAmount: '3',
    destination,
    destAsset: credit,
    destMin: '1',
    path: [],
  });
  const deposit = Operation.liquidityPoolDeposit({
    liquidityPoolId: poolId,
    maxAmountA: '10',
    maxAmountB: '6',
    minPrice: { n: 1, d: 3 },
    maxPrice: { n: 2, d: 3 },
  });
  const withdraw = Operation.liquidityPoolWithdraw({
    liquidityPoolId: poolId,
    amount: '2',
    minAmountA: '1',
    minAmountB: '0',
  });

  function setup(
    operations: readonly ReturnType<typeof Operation.payment>[],
    loads: Partial<Parameters<typeof createDappTransactionSigner>[0]> = {},
  ) {
    const builder = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
    operations.forEach(op => builder.addOperation(op));
    const tx = builder.setTimeout(180).build();
    const input = {
      transactionXdrBase64: tx.toXDR(),
      networkId: account.networkId,
      networkPassphrase,
      accountAddress: address,
      accountId: account.id,
    };
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sign = createDappTransactionSigner({
      sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
      repository: {
        getAccount: () => account,
        listSignersForAccount: () => [signer],
      } as unknown as AccountSignerRepository,
      loadMemoAccount: loadNoMemoAccount,
      loadLedgerParameters: async () => ({ baseFeeStroops: 100, baseReserveStroops: 5_000_000 }),
      ...loads,
    });
    return {
      input,
      tx,
      signWithPassphrase,
      inspect: () => sign({ ...input, phase: 'inspect' }),
      approve: (reviewedHash: string, reviewedClaim?: DappClaimIntent, reviewedClaimableReserveXlm?: string) =>
        sign({
          ...input,
          phase: 'sign',
          reviewedHash,
          reviewedClaim,
          reviewedClaimableReserveXlm,
          isCurrent: () => true,
          appPassphrase: 'test',
        }),
    };
  }

  it.each([
    [deposit, { type: 'pool-deposit', maxA: '10.0000000', maxB: '6.0000000', minPrice: '1/3', maxPrice: '2/3' }],
    [withdraw, { type: 'pool-withdraw', shares: '2.0000000', minA: '1.0000000', minB: '0.0000000' }],
  ] as const)('reviews the pool assets and exact limits before signing', async (op, fields) => {
    const loadLiquidityPool = jest
      .fn()
      .mockResolvedValue({ id: poolId, reserveAssets: ['native', 'USD:' + destination] });
    const { tx, inspect, approve, signWithPassphrase, input } = setup([op], { loadLiquidityPool });
    const review = await inspect();
    expect(review).toMatchObject({
      status: 'ready',
      intent: {
        operations: [
          {
            ...fields,
            poolId,
            assets: [{ code: 'XLM' }, { code: 'USD', issuer: destination }],
          },
        ],
      },
    });
    expect(signWithPassphrase).not.toHaveBeenCalled();
    await expect(approve('different review')).resolves.toEqual({ status: 'invalid' });
    await expect(approve(Buffer.from(tx.hash()).toString('hex'))).resolves.toMatchObject({ status: 'signed' });
    expect(loadLiquidityPool).toHaveBeenCalledTimes(2);
    expect(signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionXdrBase64: input.transactionXdrBase64,
        networkPassphrase,
      }),
    );
  });

  it('rejects reversed/substituted or missing pool metadata and mixed pool operations', async () => {
    for (const reserveAssets of [['USD:' + destination, 'native'], ['native', 'USD:' + address], ['native']]) {
      const loadLiquidityPool = jest.fn().mockResolvedValue({ id: poolId, reserveAssets });
      const x = setup([deposit], { loadLiquidityPool });
      await expect(x.inspect()).resolves.toEqual({ status: 'invalid' });
      await expect(x.approve(Buffer.from(x.tx.hash()).toString('hex'))).resolves.toEqual({ status: 'invalid' });
      expect(x.signWithPassphrase).not.toHaveBeenCalled();
    }
    await expect(setup([deposit, payment]).inspect()).resolves.toEqual({ status: 'invalid' });
  });

  it.each([
    [
      Operation.changeTrust({ asset: line, limit: '10' }),
      { type: 'pool-trustline', limit: '10.0000000', removing: false },
    ],
    [
      Operation.changeTrust({ asset: line, limit: '0' }),
      { type: 'pool-trustline', limit: '0.0000000', removing: true },
    ],
    [Operation.manageData({ name: 'test', value: '¡' }), { type: 'manage-data', name: 'test', valueHex: 'c2a1' }],
    [Operation.manageData({ name: 'test', value: null }), { type: 'manage-data', valueHex: null }],
    [
      Operation.bumpSequence({ bumpTo: '9223372036854775807' }),
      { type: 'bump-sequence', nextSequence: '9223372036854775807' },
    ],
    [
      Operation.createClaimableBalance({ asset: credit, amount: '1', claimants: [new Claimant(destination)] }),
      { type: 'create-claimable-balance', amount: '1.0000000', claimants: [destination] },
    ],
  ] as const)('reviews the complete standalone effect', async (op, fields) => {
    const { inspect } = setup([op]);
    await expect(inspect()).resolves.toMatchObject({ status: 'ready', intent: { operations: [fields] } });
  });

  it('reviews a dated claim and exact reclaim rights in either XDR order; preserves both base reserves', async () => {
    const cutoff = Math.floor(Date.now() / 1000) + 3600;
    const before = Claimant.predicateBeforeAbsoluteTime(String(cutoff));
    const recipient = new Claimant(destination, before);
    const refund = new Claimant(address, Claimant.predicateNot(before));
    for (const claimants of [
      [recipient, refund],
      [refund, recipient],
    ]) {
      const x = setup([Operation.createClaimableBalance({ asset: credit, amount: '1', claimants })]);
      const review = await x.inspect();
      expect(review).toMatchObject({
        status: 'ready',
        intent: {
          operations: [
            {
              type: 'create-claimable-balance',
              reserveXlm: '1.0000000',
              refundWindow: {
                recipient: destination,
                refundAccount: address,
                cutoffUtc: new Date(cutoff * 1000).toISOString(),
              },
            },
          ],
        },
      });
      if (review.status !== 'ready') throw new Error('expected reviewed claim');
      expect(await x.approve(review.intent.hash, undefined, '1.0000000')).toMatchObject({ status: 'signed' });
      expect(x.signWithPassphrase).toHaveBeenCalledWith(
        expect.objectContaining({ transactionXdrBase64: x.tx.toXDR() }),
      );
    }
  });

  it('requires maxTime strictly before the refund cutoff and rechecks it after the final reserve read', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2030-01-01T09:00:00Z'));
    try {
      const now = Date.now();
      const creation = (cutoff: number) => {
        const before = Claimant.predicateBeforeAbsoluteTime(String(cutoff));
        return Operation.createClaimableBalance({
          asset: credit, amount: '1',
          claimants: [new Claimant(destination, before), new Claimant(address, Claimant.predicateNot(before))],
        });
      };
      const end = Math.floor(now / 1000) + 180;
      const equal = setup([creation(end)]);
      expect(Number(equal.tx.timeBounds?.maxTime)).toBe(end);
      await expect(equal.inspect()).resolves.toEqual({ status: 'invalid' });
      let expireInReserveRead = false;
      const oneSecondLater = setup([creation(end + 1)], {
        loadLedgerParameters: async () => {
          if (expireInReserveRead) jest.setSystemTime(end * 1000);
          return { baseFeeStroops: 100, baseReserveStroops: 5_000_000 };
        },
      });
      const review = await oneSecondLater.inspect();
      if (review.status !== 'ready') throw new Error('expected reviewed claim before cutoff');
      expireInReserveRead = true;
      await expect(oneSecondLater.approve(review.intent.hash, undefined, '1.0000000')).resolves.toEqual({ status: 'invalid' });
      expect(oneSecondLater.signWithPassphrase).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('refuses ambiguous, unmatched or already elapsed claimant windows', async () => {
    const cutoff = Math.floor(Date.now() / 1000) + 3600;
    const before = (seconds: number) => Claimant.predicateBeforeAbsoluteTime(String(seconds));
    const atOrAfter = (seconds: number) => Claimant.predicateNot(before(seconds));
    for (const claimants of [
      [new Claimant(destination, before(cutoff))],
      [new Claimant(address, before(cutoff)), new Claimant(destination, atOrAfter(cutoff))],
      [new Claimant(destination, before(cutoff)), new Claimant(address, atOrAfter(cutoff + 1))],
      [new Claimant(destination, before(cutoff)), new Claimant(address, atOrAfter(cutoff - 1))],
      [new Claimant(destination, before(cutoff - 3590)), new Claimant(address, atOrAfter(cutoff - 3590))],
    ]) {
      const x = setup([Operation.createClaimableBalance({ asset: credit, amount: '1', claimants })]);
      await expect(x.inspect()).resolves.toEqual({ status: 'invalid' });
      expect(x.signWithPassphrase).not.toHaveBeenCalled();
    }
  });

  it('reviews 10 base reserves separately from a one-stroop debit and rechecks the approved reserve', async () => {
    const claimants = Array.from(
      { length: 10 },
      (_, i) => new Claimant(StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(i + 30))),
    );
    const creation = Operation.createClaimableBalance({ asset: Asset.native(), amount: '0.0000001', claimants });
    let baseReserveStroops = 5_000_000;
    const x = setup([creation], {
      loadLedgerParameters: async () => ({ baseFeeStroops: 100, baseReserveStroops }),
    });
    const review = await x.inspect();
    expect(review).toMatchObject({
      status: 'ready',
      intent: {
        fee: '100',
        operations: [
          {
            type: 'create-claimable-balance',
            amount: '0.0000001',
            reserveXlm: '5.0000000',
            claimants: claimants.map(claimant => claimant.destination),
          },
        ],
      },
    });
    if (review.status !== 'ready') throw new Error('Missing claimable balance review');
    const hash = review.intent.hash;
    await expect(x.approve(hash)).resolves.toEqual({ status: 'invalid' });
    baseReserveStroops = 6_000_000;
    await expect(x.approve(hash, undefined, '5.0000000')).resolves.toEqual({ status: 'invalid' });
    expect(x.signWithPassphrase).not.toHaveBeenCalled();
    baseReserveStroops = 0;
    await expect(x.inspect()).resolves.toEqual({ status: 'invalid' });
    baseReserveStroops = 5_000_000;
    await expect(x.approve(hash, undefined, '5.0000000')).resolves.toMatchObject({ status: 'signed' });
    expect(x.signWithPassphrase).toHaveBeenCalledWith(
      expect.objectContaining({ transactionXdrBase64: x.input.transactionXdrBase64 }),
    );
  });

  it('rechecks the exact network claim and will not sign a changed receipt or timed predicate', async () => {
    const record = {
      id: claimId,
      asset: { kind: 'native', code: 'XLM' },
      amount: '2',
      sponsor: destination,
      claimant: address,
      predicate: { unconditional: true },
      risk: 'SAFE',
      riskFlags: [],
    };
    const loadClaimable = jest.fn().mockResolvedValue(record);
    const { tx, inspect, approve, signWithPassphrase } = setup(
      [Operation.claimClaimableBalance({ balanceId: claimId })],
      { loadClaimable },
    );
    const review = await inspect();
    expect(review).toMatchObject({
      status: 'ready',
      intent: {
        operations: [{ type: 'claim-balance', balanceId: claimId, credit: { amount: '2', asset: { code: 'XLM' } } }],
      },
    });
    if (review.status !== 'ready') throw new Error('Missing claim review');
    const reviewed = review.intent.operations.find(op => op.type === 'claim-balance');
    const hash = Buffer.from(tx.hash()).toString('hex');
    for (const fresh of [
      undefined,
      { ...record, amount: '5' },
      { ...record, predicate: { abs_before: '9999999999' } },
    ]) {
      loadClaimable.mockResolvedValueOnce(fresh);
      await expect(approve(hash, reviewed)).resolves.toEqual({ status: 'invalid' });
    }
    expect(signWithPassphrase).not.toHaveBeenCalled();
    await expect(approve(hash, reviewed)).resolves.toMatchObject({ status: 'signed' });
  });

  it('reviews an ordered payment/path batch and keeps the recipient deduplicated for Memo checks', async () => {
    const loadMemoAccount = jest.fn(loadNoMemoAccount);
    const { inspect } = setup([payment, pathPayment, payment], { loadMemoAccount });
    await expect(inspect()).resolves.toMatchObject({
      status: 'ready',
      intent: {
        operations: [
          { type: 'payment' },
          { type: 'path-payment-strict-send', sendAmount: '3.0000000' },
          { type: 'payment' },
        ],
      },
    });
    expect(loadMemoAccount).toHaveBeenCalledTimes(1);
    expect(loadMemoAccount).toHaveBeenCalledWith(destination);
  });

  it('still rejects account permission changes, conditional claim creation, and ambiguous mixtures', async () => {
    for (const operations of [
      [Operation.setOptions({ masterWeight: 0 })],
      [
        Operation.createClaimableBalance({
          asset: credit,
          amount: '1',
          claimants: [new Claimant(destination, Claimant.predicateBeforeRelativeTime('3600'))],
        }),
      ],
      [payment, Operation.manageData({ name: 'test', value: 'x' })],
      [Operation.bumpSequence({ bumpTo: '8' })],
    ]) {
      await expect(setup(operations).inspect()).resolves.toEqual({ status: 'invalid' });
    }
  });
});
