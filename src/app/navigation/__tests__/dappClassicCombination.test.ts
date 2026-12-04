import {
  Account,
  Asset,
  Memo,
  MuxedAccount,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { LoadDappMemoAccount } from '../../../capabilities/dapp-interaction/checkDappPaymentMemo';
import type { Offer } from '../../../capabilities/markets/types';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { MAX_STROOPS, amount } from '../../../capabilities/stellar/classicAmounts';
import type { StellarAccountState } from '../../../capabilities/stellar/types';
import { createDappTransactionSigner } from '../createDappTransactionSigner';

const address = (value: number) => StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(value));
const user = address(31);
const issuer = address(32);
const otherIssuer = address(33);
const newAccount = address(34);
const existing = address(35);
const another = address(36);
const token = new Asset('USD', issuer);
const sameCode = new Asset('USD', otherIssuer);
const line = () => Operation.changeTrust({ asset: token, limit: '20' });
const create = (destination = newAccount, startingBalance = '2') =>
  Operation.createAccount({ destination, startingBalance });
const pay = (destination = existing, value = '1') =>
  Operation.payment({ destination, amount: value, asset: Asset.native() });
const strictReceive = (overrides: Partial<Parameters<typeof Operation.pathPaymentStrictReceive>[0]> = {}) =>
  Operation.pathPaymentStrictReceive({
    destination: user,
    sendAsset: Asset.native(),
    sendMax: '8',
    destAsset: token,
    destAmount: '12',
    path: [],
    ...overrides,
  });

function ledgerAccount(accountAddress: string, overrides: Partial<StellarAccountState> = {}): StellarAccountState {
  return {
    address: accountAddress,
    sequence: '11',
    balances: [{ kind: 'native', balance: '50', sellingLiabilities: '2', buyingLiabilities: '1' }],
    subentryCount: 2,
    numSponsored: 0,
    numSponsoring: 0,
    flags: { authRequired: false, authClawbackEnabled: false },
    ...overrides,
  };
}

function rig(
  operations: readonly ReturnType<typeof Operation.payment>[],
  options: {
    networkId?: 'stellar-testnet' | 'stellar-mainnet';
    duration?: number;
    builderSequence?: string;
    memo?: string;
  } = {},
) {
  const networkId = options.networkId ?? 'stellar-testnet';
  const networkPassphrase = networkId === 'stellar-testnet' ? Networks.TESTNET : Networks.PUBLIC;
  const builder = new TransactionBuilder(new Account(user, options.builderSequence ?? '11'), {
    fee: '100',
    networkPassphrase,
  });
  for (const operation of operations) builder.addOperation(operation);
  if (options.memo !== undefined) builder.addMemo(Memo.text(options.memo));
  const transactionXdrBase64 = builder
    .setTimeout(options.duration ?? 30)
    .build()
    .toXDR();
  const account = { id: 'account', address: user, networkId };
  const signer = { id: 'signer', publicKey: user, kind: 'protected-software', envelopeJson: '{"test":true}' };
  const signWithPassphrase = jest.fn().mockResolvedValue('mocked-signing-result');
  const accounts = new Map([
    [user, ledgerAccount(user)],
    [issuer, ledgerAccount(issuer)],
    [otherIssuer, ledgerAccount(otherIssuer)],
    [existing, ledgerAccount(existing)],
  ]);
  const loadMemoAccount = jest.fn<ReturnType<LoadDappMemoAccount>, Parameters<LoadDappMemoAccount>>(async value => {
    const state = accounts.get(value);
    return state ? { status: 'active', account: state } : { status: 'inactive', address: value };
  });
  const ledger = { baseFeeStroops: 100, baseReserveStroops: 5_000_000 };
  const loadLedgerParameters = jest.fn(async () => ({ ...ledger }));
  const offers = new Map<string, Offer>();
  const loadOwnedOffer = jest.fn(async (_accountId: string, id: string) => {
    const offer = offers.get(id);
    if (!offer) throw new Error('missing offer');
    return offer;
  });
  const sign = createDappTransactionSigner({
    sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
    repository: {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository,
    loadMemoAccount,
    loadLedgerParameters,
    loadOwnedOffer,
  });
  const lifetime = { deadlineMonotonicMs: performance.now() + 120_000, signal: new AbortController().signal };
  const context = { accountId: account.id, accountAddress: user, networkId, networkPassphrase, transactionXdrBase64 };
  const inspect = () => sign({ ...context, phase: 'inspect' });
  async function ready() {
    const result = await inspect();
    if (result.status !== 'ready') throw new Error(`Not reviewed: ${result.status}`);
    return result.intent;
  }
  const approve = (
    intent: Awaited<ReturnType<typeof ready>>,
    changes: Partial<Extract<Parameters<typeof sign>[0], { phase: 'sign' }>> = {},
  ) =>
    sign({
      ...context,
      phase: 'sign',
      reviewedHash: intent.hash,
      reviewedClassicCombination: intent.classicCombination,
      classicPreflightLifetime: lifetime,
      isCurrent: () => true,
      appPassphrase: 'test-passphrase',
      ...changes,
    });
  return {
    context,
    accounts,
    ledger,
    loadMemoAccount,
    loadLedgerParameters,
    offers,
    loadOwnedOffer,
    signWithPassphrase,
    inspect,
    ready,
    approve,
  };
}

describe('Classic dApp reviewed combinations', () => {
  it.each(['stellar-testnet', 'stellar-mainnet'] as const)(
    'funds new accounts, retains repeated payouts in order and signs the identical reviewed %s envelope',
    async networkId => {
      const setup = rig([create(), pay(newAccount), pay(), create(another), pay()], { networkId });
      const review = await setup.ready();
      expect(review.operations.map(operation => operation.type)).toEqual([
        'create-account',
        'payment',
        'payment',
        'create-account',
        'payment',
      ]);
      expect(review.classicCombination).toEqual({
        kind: 'account-funding',
        maxDebitedXlm: '7.0000500',
        fundingReservePerAccountXlm: '1.0000000',
      });
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
      await expect(setup.approve(review, { reviewedClassicCombination: undefined })).resolves.toEqual({
        status: 'invalid',
      });
      await expect(
        setup.approve(review, { transactionXdrBase64: rig([create(), pay(newAccount)]).context.transactionXdrBase64 }),
      ).resolves.toEqual({ status: 'invalid' });
      await expect(
        setup.approve(review, {
          networkPassphrase: networkId === 'stellar-mainnet' ? Networks.TESTNET : Networks.PUBLIC,
        }),
      ).resolves.toEqual({ status: 'invalid' });
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
      await expect(setup.approve(review)).resolves.toMatchObject({ status: 'signed' });
      expect(setup.signWithPassphrase).toHaveBeenCalledTimes(1);
      expect(setup.signWithPassphrase).toHaveBeenCalledWith({
        expectedSignerPublicKey: user,
        envelopeJson: '{"test":true}',
        appPassphrase: 'test-passphrase',
        transactionXdrBase64: setup.context.transactionXdrBase64,
        networkPassphrase: setup.context.networkPassphrase,
      });
    },
  );

  it('rejects incompatible shapes before looking up any account or asking the SDK to sign', async () => {
    const offer = Operation.manageSellOffer({
      selling: Asset.native(),
      buying: token,
      amount: '5',
      price: '1',
      offerId: '0',
    });
    for (const operations of [
      [create(), create()],
      [pay(newAccount), create()],
      [create(), pay(user)],
      [create(), Operation.payment({ destination: existing, amount: '1', asset: token })],
      [create(), pay(new MuxedAccount(new Account(existing, '0'), '16').accountId())],
      [create(), Operation.payment({ destination: existing, amount: '1', asset: Asset.native(), source: existing })],
      [create(), offer],
      [pay(), offer],
      [strictReceive(), line()],
      [line(), strictReceive({ destination: existing })],
      [line(), strictReceive({ destAsset: sameCode })],
      [line(), strictReceive({ destAmount: '21' })],
      [line(), strictReceive({ path: [Asset.native()] })],
      [line(), strictReceive({ path: [new Asset('USD', user)] })],
      [line(), strictReceive(), pay()],
      [Operation.changeTrust({ asset: token, limit: '0' }), strictReceive()],
    ]) {
      const setup = rig(operations);
      await expect(setup.inspect()).resolves.toEqual({ status: 'invalid' });
      expect(setup.loadMemoAccount).not.toHaveBeenCalled();
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    }
    await expect(rig([create(), pay()], { duration: 0 }).inspect()).resolves.toEqual({ status: 'invalid' });
  });

  it('checks existing recipients, new account reserves and source liabilities without netting incoming funds', async () => {
    const missing = rig([create(), pay(another)]);
    await expect(missing.inspect()).resolves.toEqual({ status: 'invalid' });
    const underfunded = rig([create(newAccount, '0.9999999'), pay()]);
    await expect(underfunded.inspect()).resolves.toEqual({ status: 'invalid' });
    const highAggregate = rig([create(), pay(), pay()]);
    highAggregate.accounts.set(
      existing,
      ledgerAccount(existing, {
        balances: [
          {
            kind: 'native',
            balance: amount(MAX_STROOPS - 20_000_000n),
            buyingLiabilities: '1',
            sellingLiabilities: '0',
          },
        ],
      }),
    );
    await expect(highAggregate.inspect()).resolves.toEqual({ status: 'invalid' });
    const insufficient = rig([create(), pay()]);
    insufficient.accounts.set(
      user,
      ledgerAccount(user, {
        balances: [{ kind: 'native', balance: '7', sellingLiabilities: '2' }],
      }),
    );
    await expect(insufficient.inspect()).resolves.toEqual({ status: 'invalid' });
  });

  it('retires an unchanged funding envelope if the new account, reserve, or original document changes', async () => {
    const setup = rig([create(), pay()]);
    const review = await setup.ready();
    setup.accounts.set(newAccount, ledgerAccount(newAccount));
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setup.accounts.delete(newAccount);
    setup.ledger.baseReserveStroops += 1;
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setup.ledger.baseReserveStroops -= 1;
    let active = true;
    setup.loadLedgerParameters.mockImplementationOnce(async () => {
      active = false;
      return setup.ledger;
    });
    await expect(setup.approve(review, { isCurrent: () => active })).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('keeps the original distinct same-code issuers, receipt bounds and the separate XLM reserve', async () => {
    const setup = rig([line(), strictReceive({ path: [sameCode] })]);
    setup.accounts.set(issuer, ledgerAccount(issuer, { flags: { authRequired: false, authClawbackEnabled: true } }));
    const review = await setup.ready();
    expect(review.operations[1]).toMatchObject({
      type: 'path-payment-strict-receive',
      sendAmount: '8.0000000',
      destinationAmount: '12.0000000',
      destinationAsset: { code: 'USD', issuer },
      path: [{ code: 'USD', issuer: otherIssuer }],
    });
    expect(review.classicCombination).toEqual({
      kind: 'new-trustline-swap',
      maxDebitedXlm: '8.0000200',
      lockedReserveXlm: '0.5000000',
      issuerCanClawBack: true,
    });
    await expect(setup.approve(review)).resolves.toMatchObject({ status: 'signed' });
    expect(setup.signWithPassphrase.mock.calls[0][0].transactionXdrBase64).toEqual(setup.context.transactionXdrBase64);
  });

  it('uses the sending credit line and rejects stale liabilities and unauthorized issuer state before signing', async () => {
    const swap = Operation.pathPaymentStrictSend({
      destination: user,
      sendAsset: sameCode,
      sendAmount: '5',
      destAsset: token,
      destMin: '7',
      path: [],
    });
    const setup = rig([line(), swap]);
    const selling = {
      kind: 'credit' as const,
      code: 'USD',
      issuer: otherIssuer,
      balance: '10',
      sellingLiabilities: '5',
      buyingLiabilities: '0',
      isAuthorized: true,
      isAuthorizedToMaintainLiabilities: true,
      isClawbackEnabled: false,
    };
    const source = ledgerAccount(user);
    const setSource = (sellLiabilities: string) =>
      setup.accounts.set(user, {
        ...source,
        balances: [...source.balances, { ...selling, sellingLiabilities: sellLiabilities }],
      });
    setSource('5');
    const review = await setup.ready();
    expect(review.classicCombination?.maxDebitedXlm).toBe('0.0000200');
    setSource('5.0000001');
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setSource('5');
    setup.accounts.set(issuer, ledgerAccount(issuer, { flags: { authRequired: true, authClawbackEnabled: false } }));
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setup.accounts.delete(issuer);
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('rechecks the source after reading the issuer and declines a line created while waiting', async () => {
    const setup = rig([line(), strictReceive()]);
    const review = await setup.ready();
    let issuerLookupStarted: (() => void) | undefined;
    let release: (() => void) | undefined;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    const issuerStarted = new Promise<void>(resolve => {
      issuerLookupStarted = resolve;
    });
    const originalLoad = setup.loadMemoAccount.getMockImplementation();
    if (!originalLoad) throw new Error('mock unavailable');
    setup.loadMemoAccount.mockImplementation(async value => {
      if (value === issuer) {
        issuerLookupStarted?.();
        await pending;
      }
      return originalLoad(value);
    });
    const sign = setup.approve(review);
    await issuerStarted;
    const source = ledgerAccount(user);
    setup.accounts.set(user, {
      ...source,
      balances: [
        ...source.balances,
        {
          kind: 'credit',
          code: 'USD',
          issuer,
          balance: '0',
          buyingLiabilities: '0',
          sellingLiabilities: '0',
          isAuthorized: true,
          isAuthorizedToMaintainLiabilities: true,
          isClawbackEnabled: false,
        },
      ],
    });
    release?.();
    await expect(sign).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('refuses a future first-trustline swap both before and after the earlier transaction creates the line', async () => {
    const setup = rig([line(), strictReceive()], { builderSequence: '12' });
    await expect(setup.inspect()).resolves.toEqual({ status: 'invalid' });
    const source = ledgerAccount(user);
    setup.accounts.set(user, {
      ...source,
      sequence: '12',
      balances: [
        ...source.balances,
        {
          kind: 'credit',
          code: 'USD',
          issuer,
          limit: '12',
          balance: '0',
          buyingLiabilities: '0',
          sellingLiabilities: '0',
          isAuthorized: true,
          isAuthorizedToMaintainLiabilities: true,
          isClawbackEnabled: false,
        },
      ],
    });
    await expect(setup.inspect()).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });

  it.each([
    ['already used', '12'],
    ['stale by more than one', '10'],
    ['missing', undefined],
    ['leading zero', '011'],
    ['fractional', '11.0'],
    ['negative', '-1'],
    ['scientific notation', '11e0'],
    ['over int64', '9223372036854775808'],
  ])('refuses %s sequence at both inspection and the final check', async (_label, ledgerSequence) => {
    const setup = rig([line(), strictReceive()]);
    const review = await setup.ready();
    setup.accounts.set(user, ledgerAccount(user, { sequence: ledgerSequence }));
    await expect(setup.inspect()).resolves.toEqual({ status: 'invalid' });
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });

  it('rechecks the exact funding source sequence without unsafe JS number coercion', async () => {
    const setup = rig([create(), pay()], { builderSequence: '9007199254740993' });
    setup.accounts.set(user, ledgerAccount(user, { sequence: '9007199254740993' }));
    const review = await setup.ready();
    expect(review.sequence).toBe('9007199254740994');
    setup.accounts.set(user, ledgerAccount(user, { sequence: '9007199254740992' }));
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setup.accounts.set(user, ledgerAccount(another, { sequence: '9007199254740993' }));
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    setup.accounts.set(user, ledgerAccount(user, { sequence: '9007199254740993' }));
    await expect(setup.approve(review)).resolves.toMatchObject({ status: 'signed' });
  });

  describe('batch cancellation of owned Classic orders', () => {
    const cancel = (offerId: string) =>
      Operation.manageSellOffer({
        offerId,
        amount: '0',
        selling: Asset.native(),
        buying: token,
        price: '2.5',
      });

    function fixture(operations = [cancel('73'), cancel('12')]) {
      const setup = rig(operations);
      const selling = { kind: 'native' } as const;
      const buying = { kind: 'credit', code: 'USD', issuer } as const;
      const orders = [
        { id: '73', seller: user, amount: '3', price: { n: 2, d: 1 }, selling, buying },
        { id: '12', seller: user, amount: '2', price: { n: 5, d: 2 }, selling, buying },
      ];
      for (const offer of orders) setup.offers.set(offer.id, offer);
      const native = { kind: 'native' as const, balance: '50', sellingLiabilities: '5', buyingLiabilities: '0' };
      const line = {
        ...buying,
        balance: '10',
        limit: '50',
        sellingLiabilities: '0',
        buyingLiabilities: '11',
        isAuthorized: true,
        isAuthorizedToMaintainLiabilities: true,
        isClawbackEnabled: false,
      };
      setup.accounts.set(user, ledgerAccount(user, { balances: [native, line] }));
      return { ...setup, orders, native, line };
    }

    it('keeps the two order identities, amounts, prices and order in the signed envelope', async () => {
      const setup = fixture();
      const reviewed = await setup.ready();
      expect(reviewed.operations.map(op => op.type)).toEqual(['cancel-offer', 'cancel-offer']);
      expect(reviewed.classicCombination).toEqual({
        kind: 'order-cancel-batch',
        maxDebitedXlm: '0.0000200',
        canceledOffers: setup.orders,
      });
      expect(setup.loadOwnedOffer.mock.calls.map(call => call[1])).toEqual(['73', '12']);
      await expect(setup.approve(reviewed)).resolves.toMatchObject({ status: 'signed' });
      expect(setup.signWithPassphrase).toHaveBeenCalledTimes(1);
      expect(setup.signWithPassphrase.mock.calls[0][0].transactionXdrBase64).toBe(setup.context.transactionXdrBase64);
    });

    it('reads both orders after the final owner lookup, rejecting a fill hidden by other liabilities', async () => {
      const setup = fixture();
      const reviewed = await setup.ready();
      let started: () => void = () => undefined;
      let finish: (value: Awaited<ReturnType<LoadDappMemoAccount>>) => void = () => undefined;
      const wasStarted = new Promise<void>(resolve => {
        started = resolve;
      });
      const response = new Promise<Awaited<ReturnType<LoadDappMemoAccount>>>(resolve => {
        finish = resolve;
      });
      setup.loadMemoAccount.mockImplementationOnce(async account => {
        expect(account).toBe(user);
        started();
        return response;
      });

      const approving = setup.approve(reviewed);
      await wasStarted;
      // The remaining unrelated liabilities can cover either the old or the now partly filled offer.
      setup.offers.set('12', { ...setup.orders[1], amount: '1.5' });
      finish({
        status: 'active',
        account: ledgerAccount(user, {
          balances: [
            { ...setup.native, sellingLiabilities: '8' },
            { ...setup.line, buyingLiabilities: '16' },
          ],
        }),
      });
      await expect(approving).resolves.toEqual({ status: 'invalid' });
      expect(setup.loadOwnedOffer.mock.calls.map(call => call[1])).toEqual(['73', '12', '73', '12']);
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    });

    it('rejects duplicates, mixed trades, and live inconsistencies rather than treating the first order as the batch', async () => {
      for (const operations of [
        [cancel('73'), cancel('73')],
        [cancel('73'), pay()],
        [
          cancel('73'),
          Operation.manageSellOffer({ offerId: '12', amount: '1', selling: Asset.native(), buying: token, price: '1' }),
        ],
      ]) {
        const invalid = fixture(operations);
        await expect(invalid.inspect()).resolves.toEqual({ status: 'invalid' });
        expect(invalid.loadOwnedOffer).not.toHaveBeenCalled();
      }
      const setup = fixture();
      const reviewed = await setup.ready();
      setup.offers.set('12', { ...setup.orders[1], amount: '1' });
      await expect(setup.approve(reviewed)).resolves.toEqual({ status: 'invalid' });
      setup.offers.set('12', { ...setup.orders[1], seller: another });
      await expect(setup.approve(reviewed)).resolves.toEqual({ status: 'invalid' });
      setup.offers.set('12', { ...setup.orders[1], buying: { kind: 'credit', code: 'USD', issuer: otherIssuer } });
      await expect(setup.approve(reviewed)).resolves.toEqual({ status: 'invalid' });
      setup.offers.set('12', setup.orders[1]);
      setup.accounts.set(
        user,
        ledgerAccount(user, {
          balances: [setup.native, { ...setup.line, buyingLiabilities: '10.9999999' }],
        }),
      );
      await expect(setup.approve(reviewed)).resolves.toEqual({ status: 'invalid' });
      setup.accounts.set(
        user,
        ledgerAccount(user, {
          balances: [{ ...setup.native, balance: '7' }, setup.line],
        }),
      );
      await expect(setup.approve(reviewed)).resolves.toEqual({ status: 'invalid' });
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    });
  });

  it('does not restart the request budget between the fresh Memo lookup and the final ledger lookup', async () => {
    jest.useFakeTimers({ now: Date.UTC(2030, 0, 1) });
    try {
      const setup = rig([create(), pay()]);
      const review = await setup.ready();
      let finishMemo: (value: Awaited<ReturnType<LoadDappMemoAccount>>) => void = () => undefined;
      let finishLedger: (value: typeof setup.ledger) => void = () => undefined;
      const memo = new Promise<Awaited<ReturnType<LoadDappMemoAccount>>>(resolve => {
        finishMemo = resolve;
      });
      const ledger = new Promise<typeof setup.ledger>(resolve => {
        finishLedger = resolve;
      });
      setup.loadMemoAccount.mockImplementationOnce(() => memo);
      setup.loadLedgerParameters.mockImplementationOnce(() => ledger);
      const result = setup.approve(review, {
        classicPreflightLifetime: {
          // Request already consumed time before the user's final confirmation.
          deadlineMonotonicMs: performance.now() + 1_000,
          signal: new AbortController().signal,
        },
      });
      let finished = false;
      void result.then(() => {
        finished = true;
      });
      await jest.advanceTimersByTimeAsync(750);
      finishMemo({ status: 'active', account: ledgerAccount(existing) });
      await jest.advanceTimersByTimeAsync(249);
      expect(finished).toBe(false);
      expect(setup.loadLedgerParameters).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ status: 'invalid' });
      finishLedger(setup.ledger);
      await jest.advanceTimersByTimeAsync(0);
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('enforces envelope maxTime if shorter, even if the wall clock moves backwards while a read is pending', async () => {
    jest.useFakeTimers({ now: Date.UTC(2030, 0, 1) });
    try {
      const setup = rig([line(), strictReceive()], { duration: 2, memo: 'fixture' });
      const review = await setup.ready();
      let lateFailure: (error: Error) => void = () => undefined;
      setup.loadLedgerParameters.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            lateFailure = reject;
          }),
      );
      const result = setup.approve(review);
      await jest.advanceTimersByTimeAsync(1_999);
      jest.setSystemTime(Date.now() - 2_000);
      // Retain the original monotonic envelope cap; a wall-clock correction cannot grant more time.
      await jest.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ status: 'invalid' });
      lateFailure(new Error('late ledger error'));
      await jest.advanceTimersByTimeAsync(0);
      expect(setup.signWithPassphrase).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('requires a newly requested Memo and cannot re-use expired approval after ledger reads', async () => {
    const setup = rig([create(), pay()]);
    const review = await setup.ready();
    setup.accounts.set(existing, ledgerAccount(existing, { memoRequired: true }));
    await expect(setup.approve(review)).resolves.toEqual({
      status: 'memo-review-required',
      memoCheck: { required: [existing], unchecked: [] },
    });
    setup.accounts.set(existing, ledgerAccount(existing));
    const clock = jest.spyOn(Date, 'now');
    setup.loadLedgerParameters.mockImplementationOnce(async () => {
      clock.mockReturnValue(Number(review.timeBounds?.maxTime) * 1000);
      return setup.ledger;
    });
    try {
      await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    } finally {
      clock.mockRestore();
    }
    expect(setup.signWithPassphrase).not.toHaveBeenCalled();
  });
});
