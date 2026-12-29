import { SendRecipientField } from '../SendRecipientField';
import { SendResultScreen } from '../SendResultScreen';
import { DestinationPicker } from '../../contacts/DestinationPicker';
import { RecipientScanSheet } from '../../contacts/RecipientScanSheet';
import { SendPayerPicker } from '../SendPayerPicker';
import { recheckRequestPayer } from '@capabilities/request/requestPayers';
import { PassphrasePrompt } from '../../../ui/components/PassphrasePrompt/PassphrasePrompt';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { WalletReviewAuthentication } from '@capabilities/transaction/walletReviewAuthentication';
import type { AccountRecord } from '@capabilities/account/types';
import { loadPaymentSourceBalance } from '@capabilities/payment/preparePayment';
import type { PaymentReview } from '@capabilities/payment/buildPaymentReview';
import { buildRequestUri, parseRequestInput } from '@capabilities/request/requestUri';
import type { NetworkContext } from '@capabilities/network/types';
import type { BalanceLine } from '@capabilities/balance/types';
import type { StellarLedgerParameters } from '@capabilities/stellar/types';
import { SendFlowScreen } from '../SendFlowScreen';
import { SendEntryScreen, SendFormScreen } from '../SendFormScreen';
import { SendEntryStatus } from '../SendEntryStatus';
import { SendReviewScreen } from '../SendReviewScreen';
import { buildSendReview, ordinaryPayerAccounts, submitSendReview, type SendProductDependencies } from '../sendProductFlow';

jest.mock('@capabilities/request/requestPayers', () => ({
  ...jest.requireActual('@capabilities/request/requestPayers'), recheckRequestPayer: jest.fn(),
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: jest.fn(),
  useRef: jest.fn(),
  useEffect: jest.fn(),
  useCallback: (fn: unknown) => fn,
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@capabilities/payment/preparePayment', () => ({ ...jest.requireActual('@capabilities/payment/preparePayment'), loadPaymentSourceBalance: jest.fn() }));
jest.mock('../sendProductFlow', () => ({
  ...jest.requireActual('../sendProductFlow'),
  buildSendReview: jest.fn(),
  submitSendReview: jest.fn(),
}));

const network: NetworkContext = {
  id: 'stellar-testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
};
const account = {
  id: 'sender', networkId: network.id, address: 'GSOURCE', label: 'Source',
  identityKind: 'classic', hidden: false,
} as AccountRecord;
const dependencies = {
  network,
  gateway: {},
  repository: { isWatchOnly: () => false },
} as unknown as SendProductDependencies;
const destination = 'GDESTINATION';
const native = { kind: 'native' as const, code: 'XLM' as const };
const hex = 'ab'.repeat(32);

let values: unknown[] = [];
let references: { current: unknown }[] = [];
let stateIndex = 0;
let refIndex = 0;

type SendProps = Parameters<typeof SendFlowScreen>[0];

function scoped(intent: SendProps['requestIntent'], overrides: Partial<SendProps> = {}) {
  return SendFlowScreen({
    account, dependencies, requestIntent: intent, active: true, onDone: jest.fn(), ...overrides,
  });
}

function draw(intent: SendProps['requestIntent'], overrides: Partial<SendProps> = {}) {
  stateIndex = 0;
  refIndex = 0;
  const entry = scoped(intent, overrides);
  return entry.type(entry.props);
}

function screen<T extends React.ElementType>(root: React.ReactNode, type: T): React.ReactElement<React.ComponentProps<T>> {
  const matches: React.ReactElement<React.ComponentProps<T>>[] = [];
  const walk = (node: React.ReactNode) => {
    if (!React.isValidElement(node)) return;
    if (node.type === type) matches.push(node as React.ReactElement<React.ComponentProps<T>>);
    React.Children.forEach((node.props as { children?: React.ReactNode }).children, walk);
  };
  walk(root);
  expect(matches).toHaveLength(1);
  return matches[0];
}

beforeEach(() => {
  jest.clearAllMocks();
  values = [];
  references = [];
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const index = stateIndex++;
    if (!(index in values)) values[index] = initial;
    return [
      values[index],
      (next: unknown) => { values[index] = typeof next === 'function' ? next(values[index]) : next; },
    ] as ReturnType<typeof useState>;
  });
  jest.mocked(useRef).mockImplementation((initial?: unknown) => {
    const index = refIndex++;
    references[index] ??= { current: initial };
    return references[index] as ReturnType<typeof useRef>;
  });
  jest.mocked(loadPaymentSourceBalance).mockResolvedValue({
    status: 'active', address: account.address,
    balances: [{ asset: native, balance: '10' }], hiddenLiquidityPoolShareCount: 0, nativeAvailable: '8.9999900', canPayFee: true,
  });
  jest.mocked(buildSendReview).mockImplementation(async (_deps, _account, draft) => ({
    transactionXdrBase64: 'review-xdr-stub-not-a-native-transaction',
    networkId: network.id,
    source: account.address,
    fee: '100',
    operation: 'payment',
    destination: draft.destination,
    amount: '1.0000000',
    asset: { kind: 'native' },
    memo: draft.memo,
  } satisfies PaymentReview));
});

async function mount() {
  const uri = buildRequestUri({ isClassicAccountAddress: value => value === destination }, {
    destination, amount: '1',
    memo: { type: 'return', value: 'AB'.repeat(32) },
    message: 'Unverified public context',
    network,
  });
  const parsed = parseRequestInput({
    currentNetwork: network, isClassicAccountAddress: value => value === destination,
  }, uri);
  if (parsed.status !== 'accepted') throw new Error('expected validated SEP-7 pay intent');
  draw(parsed.intent);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return parsed.intent;
}

describe('Single-page Send and Memo Return', () => {
  it('keeps the form and typed amount while the live ledger parameters are pending', async () => {
    const actual = jest.requireActual<typeof import('@capabilities/payment/preparePayment')>(
      '@capabilities/payment/preparePayment',
    ).loadPaymentSourceBalance;
    const ledger = deferred<StellarLedgerParameters>();
    const gateway = {
      ...dependencies.gateway,
      loadAccountState: jest.fn(async () => ({
        status: 'active' as const,
        account: {
          address: account.address, subentryCount: 0, numSponsoring: 0, numSponsored: 0,
          flags: { authRequired: false, authClawbackEnabled: false },
          balances: [{ kind: 'native' as const, balance: '10', sellingLiabilities: '0' }],
        },
      })),
      loadLedgerParameters: jest.fn(() => ledger.promise),
    };
    jest.mocked(loadPaymentSourceBalance).mockImplementationOnce(actual);
    const opts = { dependencies: { ...dependencies, gateway } };
    const form = () => screen(draw(undefined, opts), SendFormScreen);
    const opening = form();
    expect(opening.props).toMatchObject({ entryBalance: 'loading', selectedAsset: native, balances: [] });
    jest.mocked(useEffect).mock.calls[0][0]();
    await settle();
    expect(gateway.loadLedgerParameters).toHaveBeenCalledTimes(1);
    opening.props.onChangeAmount('1.5');
    form().props.onMax?.();
    form().props.onContinue();
    expect(gateway.loadAccountState).toHaveBeenCalledTimes(1);
    expect(form().props).toMatchObject({ entryBalance: 'loading', amount: '1.5' });

    ledger.resolve({ baseReserveStroops: 5_000_000, baseFeeStroops: 100 });
    await settle();
    const ready = form();
    expect(ready.key).toBe(opening.key);
    expect(ready.props).toMatchObject({ entryBalance: 'ready', selectedAsset: native, amount: '1.5', nativeAvailable: '8.9999900' });
    ready.props.onContinue();
    expect(buildSendReview).not.toHaveBeenCalled();
  });

  it('cancels the entry while balances are loading and ignores the late result', async () => {
    const loading = draw(undefined);
    jest.mocked(useEffect).mock.calls[0][0]();
    screen(loading, SendEntryScreen).props.onCancel();
    for (let i = 0; i < 4; i++) await Promise.resolve();

    expect(screen(draw(undefined), SendFormScreen).props.entryBalance).toBe('loading');
  });

  it('preserves validated SEP-7 Return through form → review sheet → dismiss and edit', async () => {
    const intent = await mount();
    let form = screen(draw(intent), SendFormScreen);
    expect(form.props.amount).toBe('1');

    expect([form.props.destination, form.props.memoType, form.props.memoValue]).toEqual([
      destination, 'return', hex,
    ]);
    expect(form.props.requestMessage).toBe('Unverified public context');
    form.props.onContinue();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    const review = screen(draw(intent), SendReviewScreen);
    expect(jest.mocked(buildSendReview)).toHaveBeenCalledWith(dependencies, account, {
      destination, amount: '1', asset: native, memo: { type: 'return', value: hex },
    });
    expect(review.props.review.memo).toEqual({ type: 'return', value: hex });
    expect(submitSendReview).not.toHaveBeenCalled();

    review.props.onBack();
    form = screen(draw(intent), SendFormScreen);
    expect(form.props.memoType).toBe('return');
    form.props.onChangeMemoValue('cd'.repeat(32));
    form = screen(draw(intent), SendFormScreen);
    expect(form.props.memoType).toBe('return');
    expect(form.props.memoValue).toBe('cd'.repeat(32));
    form.props.onContinue();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(screen(draw(intent), SendReviewScreen).props.review.memo).toEqual({
      type: 'return', value: 'cd'.repeat(32),
    });
    expect(submitSendReview).not.toHaveBeenCalled();
  });

  it('clears a borrowed Return memo if an untouched request destination is manually changed', async () => {
    const intent = await mount();
    const recipient = screen(draw(intent), SendFormScreen);
    expect(recipient.props.memoType).toBe('return');
    recipient.props.onChangeDestination('GDIFFERENT');
    const edited = screen(draw(intent), SendFormScreen);
    expect(edited.props.destination).toBe('GDIFFERENT');
    expect([edited.props.memoType, edited.props.memoValue]).toEqual(['none', '']);
    expect(buildSendReview).not.toHaveBeenCalled();
  });
});


it('clears the entered amount when selecting an asset in Details', async () => {
  const intent = await mount();
  const form = screen(draw(intent), SendFormScreen);
  form.props.onSelectAsset(native);
  expect(screen(draw(intent), SendFormScreen).props.amount).toBe('');
  expect(buildSendReview).not.toHaveBeenCalled();
});

it.each([
  [{}, 'unknown'],
  [{ isAuthorized: false, isAuthorizedToMaintainLiabilities: true, sellingLiabilities: '0' }, 'maintain-liabilities'],
  [{ isAuthorized: true, sellingLiabilities: '2' }, 'no-available-balance'],
] as const)('blocks direct asset selection without losing the current draft: %s', async (fields, reason) => {
  const asset = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
  const credit: BalanceLine = { asset, balance: '2', ...fields };
  jest.mocked(loadPaymentSourceBalance).mockResolvedValue({
    status: 'active', address: account.address,
    balances: [{ asset: native, balance: '10' }, credit], hiddenLiquidityPoolShareCount: 0, nativeAvailable: '8.9999900', canPayFee: true,
  });
  draw(undefined);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  screen(draw(undefined), SendFormScreen).props.onChangeAmount('3');
  screen(draw(undefined), SendFormScreen).props.onSelectAsset(asset);
  const form = screen(draw(undefined), SendFormScreen);
  expect(form.props.selectedAsset).toEqual(native);
  expect(form.props.amount).toBe('3');
  expect(form.props.error).toBe(`assets.availability.send.${reason}`);
  expect(buildSendReview).not.toHaveBeenCalled();
});

it('chooses an available default asset while keeping an unavailable first credit row visible', async () => {
  const credit: BalanceLine = { asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' }, balance: '2' };
  jest.mocked(loadPaymentSourceBalance).mockResolvedValue({
    status: 'active', address: account.address,
    balances: [credit, { asset: native, balance: '10' }], hiddenLiquidityPoolShareCount: 0, nativeAvailable: '8.9999900', canPayFee: true,
  });
  draw(undefined);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  const form = screen(draw(undefined), SendFormScreen);
  expect(form.props.selectedAsset).toEqual(native);
  expect(form.props.balances[0]).toEqual(credit);
  expect(buildSendReview).not.toHaveBeenCalled();
});

it('retires a busy Send on password-prompt expiry and ignores the deferred submission result', async () => {
  const intent = await mount();
  screen(draw(intent), SendFormScreen).props.onContinue();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  const review = screen(draw(intent), SendReviewScreen);
  review.props.passphraseInput.current = { consume: jest.fn(() => 'legacy fixture password'), clear: jest.fn() };
  let complete!: (result: Awaited<ReturnType<typeof submitSendReview>>) => void;
  jest.mocked(submitSendReview).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  review.props.onConfirm();
  const current = jest.mocked(submitSendReview).mock.calls[0][4]!;
  expect(current()).toBe(true);
  const busy = screen(draw(intent), SendReviewScreen);
  expect(busy.props.submitting).toBe(true);
  // Render the already-open child prompt; its timer callback must retire the parent's request.
  jest.mocked(useState).mockImplementationOnce(() => [true, jest.fn()] as ReturnType<typeof useState>);
  const prompt = screen(SendReviewScreen(busy.props), PassphrasePrompt);
  expect(prompt.props.visible).toBe(true);
  expect(prompt.props.busy).toBe(true);
  prompt.props.onExpire();
  expect(current()).toBe(false);
  expect(screen(draw(intent), SendFormScreen).props.building).toBe(false);
  complete({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH', reason: 'pending-reconciliation' });
  for (let i = 0; i < 4; i++) await Promise.resolve();
  expect(screen(draw(intent), SendFormScreen).props.building).toBe(false);
  expect(submitSendReview).toHaveBeenCalledTimes(1);
  expect(current()).toBe(false);
});

it('blocks an amount greater than the XLM sendable balance and accepts the exact maximum', async () => {
  const intent = await mount();
  let form = screen(draw(intent), SendFormScreen);
  form.props.onChangeAmount('8.9999901');
  screen(draw(intent), SendFormScreen).props.onContinue();
  form = screen(draw(intent), SendFormScreen);
  expect(form.props.error).toBe('send.step.insufficientBalance');
  expect(buildSendReview).not.toHaveBeenCalled();
  form.props.onChangeAmount('8.9999900');
  form = screen(draw(intent), SendFormScreen);
  expect(form.props.error).toBeUndefined();
  form.props.onContinue();
});

it.each([true, false])('checks exact credit availability and XLM fee capacity (%s)', async canPayFee => {
  const asset = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
  jest.mocked(loadPaymentSourceBalance).mockResolvedValue({
    status: 'active', address: account.address,
    balances: [
      { asset: native, balance: '10' },
      { asset, balance: '5.0000001', sellingLiabilities: '5', isAuthorized: true },
    ],
    hiddenLiquidityPoolShareCount: 0, nativeAvailable: canPayFee ? '8.4999900' : '0.0000000', canPayFee,
  });
  draw(undefined);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  screen(draw(undefined), SendFormScreen).props.onSelectAsset(asset);
  screen(draw(undefined), SendFormScreen).props.onChangeAmount('0.0000002');
  screen(draw(undefined), SendFormScreen).props.onContinue();
  const form = screen(draw(undefined), SendFormScreen);
  expect(form.props.error).toBe(canPayFee ? 'send.step.insufficientBalance' : 'send.step.insufficientFee');
  form.props.onChangeAmount('0.0000001');
  screen(draw(undefined), SendFormScreen).props.onContinue();
});

it.each([false, true])('rechecks a blocked request draft in place after funding (initial fee capacity=%s)', async canPayFee => {
  const load = jest.mocked(loadPaymentSourceBalance);
  load
    .mockResolvedValueOnce({
      status: 'active',
      address: account.address,
      balances: [{ asset: native, balance: '1.5' }],
      hiddenLiquidityPoolShareCount: 0,
      nativeAvailable: canPayFee ? '0.4999900' : '0.0000000',
      canPayFee,
    })
    .mockRejectedValueOnce(new Error('offline'));
  const intent = await mount();
  let form = screen(draw(intent), SendFormScreen);
  form.props.onContinue();

  const failed = form.props.onRefreshBalance?.();
  form.props.onRefreshBalance?.();
  expect(load).toHaveBeenCalledTimes(2);
  expect(screen(draw(intent), SendFormScreen).props.balanceRefresh).toBe('checking');
  await failed;
  form = screen(draw(intent), SendFormScreen);
  expect(form.props.balanceRefresh).toBe('failed');

  await form.props.onRefreshBalance?.();
  expect(load).toHaveBeenCalledTimes(3);
  form = screen(draw(intent), SendFormScreen);
  expect(form.props).toMatchObject({
    balanceRefresh: 'idle',
    canPayFee: true,
    nativeAvailable: '8.9999900',
    amount: '1',
    destination,
    memoType: 'return',
    memoValue: hex,
  });
  form.props.onContinue();
  expect(buildSendReview).toHaveBeenCalledTimes(1);
  expect(buildSendReview).toHaveBeenCalledWith(dependencies, account, {
    destination, amount: '1', asset: native, memo: { type: 'return', value: hex },
  });
});

it('recovers an initial preflight timeout from the same payment link', async () => {
  const read = jest.mocked(loadPaymentSourceBalance);
  read.mockRejectedValueOnce(new Error('ledger parameters timeout'));
  const intent = await mount();
  const blocked = screen(draw(intent), SendEntryStatus);
  expect(blocked.props.state).toMatchObject({ kind: 'blocked', title: 'send.blocked.loadErrorTitle' });
  expect(blocked.props.onRetry).toBeDefined();
  blocked.props.onRetry?.();
  expect(screen(draw(intent), SendEntryStatus).props.state.kind).toBe('loading');
  expect(screen(draw(intent), SendEntryStatus).props.onRetry).toBeUndefined();

  jest.mocked(useEffect).mockClear();
  draw(intent);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  expect(read).toHaveBeenCalledTimes(2);
  const form = screen(draw(intent), SendFormScreen);
  expect(form.props).toMatchObject({
    amount: '1',
    destination,
    memoType: 'return',
    memoValue: hex,
  });
  form.props.onContinue();
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('does not restart a cancelled entry through a stale retry callback', async () => {
  const read = jest.mocked(loadPaymentSourceBalance);
  read.mockRejectedValueOnce(new Error('ledger parameters timeout'));
  const intent = await mount();
  const blocked = draw(intent);
  const retry = screen(blocked, SendEntryStatus).props.onRetry;
  screen(blocked, SendEntryScreen).props.onCancel();
  retry?.();
  expect(screen(draw(intent), SendEntryStatus).props.state.kind).toBe('blocked');
  expect(read).toHaveBeenCalledTimes(1);
});

const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(finish => { resolve = finish; });
  return { promise, resolve };
}

it('keeps the amount and XLM on failure and retry, even if only a credit asset has available balance', async () => {
  const credit: BalanceLine = { asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    balance: '10', isAuthorized: true, sellingLiabilities: '0' };
  jest.mocked(loadPaymentSourceBalance).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    status: 'active', address: account.address,
    balances: [credit, { asset: native, balance: '1' }],
    hiddenLiquidityPoolShareCount: 0, nativeAvailable: '0.0000000', canPayFee: true,
  });
  const form = () => screen(draw(undefined), SendFormScreen).props;
  form().onChangeAmount('2');
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();
  expect(form()).toMatchObject({ entryBalance: 'failed', amount: '2', selectedAsset: native, balances: [] });
  form().onRefreshBalance?.();
  const retryEffect = jest.mocked(useEffect).mock.calls.length;
  expect(form()).toMatchObject({ entryBalance: 'loading', amount: '2' });
  jest.mocked(useEffect).mock.calls[retryEffect][0]();
  await settle();
  expect(form()).toMatchObject({ entryBalance: 'ready', amount: '2', selectedAsset: native, nativeAvailable: '0.0000000' });
  form().onContinue();
  form().onSelectAsset(credit.asset);
  expect(form()).toMatchObject({ amount: '', selectedAsset: credit.asset });
});

it('pins the exact entry asset and cannot show the old payer/network response after a scope change', async () => {
  const credit = { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' };
  const old = deferred<Awaited<ReturnType<typeof loadPaymentSourceBalance>>>();
  jest.mocked(loadPaymentSourceBalance).mockImplementationOnce(() => old.promise);
  const previous = { initialAsset: credit };
  const prior = screen(draw(undefined, previous), SendFormScreen).props;
  expect(prior).toMatchObject({ selectedAsset: credit, entryBalance: 'loading' });
  prior.onChangeAmount('2.75');
  prior.onSelectAsset(native);
  expect(screen(draw(undefined, previous), SendFormScreen).props).toMatchObject({ selectedAsset: credit, amount: '2.75' });
  const cleanup = jest.mocked(useEffect).mock.calls[0][0]();

  const nextNetwork = { id: 'stellar-mainnet', networkPassphrase: 'Public Global Stellar Network ; September 2015' };
  const next = { account: { ...account, networkId: nextNetwork.id }, dependencies: { ...dependencies, network: nextNetwork } };
  expect(scoped(undefined, previous).key).not.toBe(scoped(undefined, next).key);
  expect(scoped(undefined, previous).key).not.toBe(scoped(undefined, {
    ...previous, account: { ...account, id: 'other' },
  }).key);
  expect(scoped(undefined, next).key).not.toBe(scoped(undefined, {
    ...next, dependencies: { ...dependencies, network: { ...nextNetwork, networkPassphrase: 'other binding' } },
  }).key);

  // The changed key unmounts the previous editor and initializes a clean form.
  if (typeof cleanup === 'function') cleanup();
  values = [];
  references = [];
  old.resolve({
    status: 'active', address: account.address,
    balances: [{ asset: credit, balance: '99', isAuthorized: true, sellingLiabilities: '0' }],
    hiddenLiquidityPoolShareCount: 0, nativeAvailable: '4', canPayFee: true,
  });
  await settle();
  expect(screen(draw(undefined, next), SendFormScreen).props).toMatchObject({
    amount: '', selectedAsset: native, balances: [], entryBalance: 'loading',
  });
});
const other = { ...account, id: 'other', address: 'GOTHER', label: 'Other' };
const switchProps = () => {
  const input = {
  onChangePayer: jest.fn(),
  destinationAccounts: [account, other, { ...other, id: 'hidden', hidden: true }, { ...other, id: 'watch' },
    { ...other, id: 'other-net', networkId: 'another' }, { ...other, id: 'contract', identityKind: 'contract' as const }],
  dependencies: { ...dependencies, repository: { ...dependencies.repository, listSignersForAccount: (id: string) =>
    id === 'watch' ? [] : [{ kind: 'protected-software', envelopeJson: 'opaque-test-envelope' }] } } as SendProductDependencies,
  };
  return { ...input, payerAccounts: ordinaryPayerAccounts(input.destinationAccounts, input.dependencies) };
};
async function startOrdinary(overrides: Partial<Parameters<typeof SendFlowScreen>[0]> = {}) {
  draw(undefined, overrides);
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();
  return () => screen(draw(undefined, overrides), SendFormScreen).props;
}

it('offers same-network visible signable payers only; live-verifies the chosen payer and carries public fields, not review authority', async () => {
  const overrides = switchProps();
  const form = await startOrdinary(overrides);
  form().onChangeAmount('2.75');
  form().onContinue();
  form().onChangeDestination(destination);
  form().onSelectMemoType('id');
  form().onChangeMemoValue('9');
  const select = screen(form().payerPicker, SendPayerPicker).props;
  expect(select.account).toMatchObject({ id: 'sender' });
  expect(select.options.map(option => option.id)).toEqual(['sender', 'other']);
  jest.mocked(recheckRequestPayer).mockResolvedValueOnce({ kind: 'ready', account: other });
  select.onValueChange(other.id);
  await settle();
  expect(recheckRequestPayer).toHaveBeenCalledWith(overrides.dependencies, {
    asset: native, networkId: network.id, networkPassphrase: network.networkPassphrase,
  }, other, expect.any(Function));
  expect(overrides.onChangePayer).toHaveBeenCalledWith(other, {
    asset: native, amount: '2.75', destination, memoType: 'id', memoValue: '9', pickedRecipient: undefined,
  });
  expect(buildSendReview).not.toHaveBeenCalled();
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('does not switch if the new source loses eligibility or a late choice returns after the draft changed', async () => {
  const overrides = switchProps();
  const form = await startOrdinary(overrides);
  form().onChangeAmount('7');
  jest.mocked(recheckRequestPayer).mockResolvedValueOnce({ kind: 'blocked', reason: 'account-ineligible' });
  screen(form().payerPicker, SendPayerPicker).props.onValueChange(other.id);
  await settle();
  expect(form().error).toBe('send.step.payerUnavailable');
  expect(form().amount).toBe('7');
  let finish!: (value: Awaited<ReturnType<typeof recheckRequestPayer>>) => void;
  jest.mocked(recheckRequestPayer).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  screen(form().payerPicker, SendPayerPicker).props.onValueChange(other.id);
  form().onChangeAmount('3');
  finish({ kind: 'ready', account: other });
  await settle();
  expect(overrides.onChangePayer).not.toHaveBeenCalled();
  expect(form().amount).toBe('3');
});

it('rehydrates only public draft fields under the new payer and builds the existing review for that payer', async () => {
  const form = await startOrdinary({ account: other,
    payerDraft: { asset: native, destination, amount: '2', memoType: 'text', memoValue: 'hello' } });
  expect(form()).toMatchObject({ accountLabel: other.label, amount: '2', destination, memoValue: 'hello' });
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(dependencies, other, {
    asset: native, amount: '2', destination, memo: { type: 'text', value: 'hello' },
  });
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('never exposes a source switch or Max on a verified payment-link draft', async () => {
  const intent = await mount();
  const form = screen(draw(intent, switchProps()), SendFormScreen).props;
  expect(form.payerPicker).toBeUndefined();
  expect(form.onMax).toBeUndefined();
});

it('Max uses a fresh snapshot; a late read cannot overwrite manual input', async () => {
  const form = await startOrdinary();
  const snapshot = { status: 'active' as const, address: account.address, balances: [{ asset: native, balance: '999' }],
    nativeAvailable: '3.1200000', canPayFee: true, hiddenLiquidityPoolShareCount: 0 };
  jest.mocked(loadPaymentSourceBalance).mockResolvedValueOnce(snapshot);
  form().onMax?.();
  await settle();
  expect(form().amount).toBe('3.12');
  let finish!: (value: typeof snapshot) => void;
  jest.mocked(loadPaymentSourceBalance).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  form().onMax?.();
  form().onChangeAmount('0.1');
  finish(snapshot);
  await settle();
  expect(form().amount).toBe('0.1');
  expect(buildSendReview).not.toHaveBeenCalled();
});

it('blocks a previously prepared ordinary review when its captured account/route no longer owns it', async () => {
  let owns = true;
  const props = { captureSession: () => () => owns };
  const form = await startOrdinary(props);
  form().onChangeAmount('1');
  form().onContinue();
  form().onChangeDestination(destination);
  form().onContinue();
  await settle();
  const review = screen(draw(undefined, props), SendReviewScreen);
  review.props.passphraseInput.current = { consume: jest.fn(() => 'test'), clear: jest.fn() };
  owns = false;
  review.props.onConfirm();
  expect(review.props.passphraseInput.current.consume).not.toHaveBeenCalled();
  expect(submitSendReview).not.toHaveBeenCalled();
});

it.each(['inactive', 'background'] as const)(
  'guards an in-flight biometric Send when Face ID becomes inactive and the app reaches %s',
  async transition => {
    let onAppState!: (state: AppStateStatus) => void;
    const subscription = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      onAppState = listener;
      return { remove: jest.fn() };
    });
    try {
      let signing = false;
      const walletAuthentication = {
        prepare: jest.fn(),
        offered: () => true,
        isBiometricSigning: () => signing,
      } as unknown as WalletReviewAuthentication;
      const props = { dependencies: { ...dependencies, walletAuthentication } };
      const form = await startOrdinary(props);
      // Mount the native lifecycle effect after the ordinary flow's initial render.
      jest.mocked(useEffect).mock.calls[2][0]();
      form().onChangeAmount('1');
      form().onContinue();
      form().onChangeDestination(destination);
      form().onContinue();
      await settle();
      const review = screen(draw(undefined, props), SendReviewScreen).props;
      let complete!: (value: Awaited<ReturnType<typeof submitSendReview>>) => void;
      jest.mocked(submitSendReview).mockImplementationOnce(() => {
        signing = true;
        return new Promise(resolve => { complete = resolve; });
      });

      expect(review.passphraseRequired).toBe(false);
      review.onConfirm();
      const current = jest.mocked(submitSendReview).mock.calls[0][4]!;
      expect(current()).toBe(true);
      onAppState('inactive');
      expect(current()).toBe(true);
      if (transition === 'background') onAppState('background');
      onAppState('active');
      expect(current()).toBe(transition !== 'background');
      signing = false;
      complete({ status: 'submitted', hash: 'original-hash', authorization: 'system-auth' });
      await settle();
      if (transition === 'background') expect(screen(draw(undefined, props), SendReviewScreen)).toBeDefined();
      else expect(draw(undefined, props).type).toBe(SendResultScreen);
    } finally {
      subscription.mockRestore();
    }
  },
);

it('a delayed confirmation cannot sign a superseded review even when it belongs to the same account and route', async () => {
  const form = await startOrdinary();
  form().onChangeAmount('1');
  form().onContinue();
  form().onChangeDestination(destination);
  form().onContinue();
  await settle();
  const first = screen(draw(undefined), SendReviewScreen).props;
  first.onBack();
  form().onChangeDestination('GSECOND');
  form().onContinue();
  await settle();
  const second = screen(draw(undefined), SendReviewScreen).props;
  expect(second.review.destination).toBe('GSECOND');
  second.passphraseInput.current = { consume: jest.fn(() => 'fixture only'), clear: jest.fn() };
  first.onConfirm();
  expect(second.passphraseInput.current.consume).not.toHaveBeenCalled();
  expect(submitSendReview).not.toHaveBeenCalled();
});

it.each(['missing-asset', 'inactive'] as const)('recovers a switched payer with %s without losing the public draft', async unavailable => {
  const credit = { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' };
  const payerDraft = {
    asset: credit, amount: '2', destination, memoType: 'id' as const, memoValue: '9', pickedRecipient: destination,
  };
  const overrides = { ...switchProps(), account: other, payerDraft };
  if (unavailable === 'inactive') {
    jest.mocked(loadPaymentSourceBalance).mockResolvedValueOnce({ status: 'inactive', address: other.address });
  }
  draw(undefined, overrides);
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();

  const status = () => screen(draw(undefined, overrides), SendEntryStatus).props;
  expect(status().state.kind).toBe('blocked');
  expect(status().onRetry).toEqual(expect.any(Function));
  const select = () => screen(status().payerPicker, SendPayerPicker).props;
  expect(select().value).toBe(other.id);

  jest.mocked(recheckRequestPayer).mockResolvedValueOnce({ kind: 'blocked', reason: 'account-ineligible' });
  select().onValueChange(account.id);
  await settle();
  expect(status().recoveryError).toBe('send.step.payerUnavailable');
  expect(overrides.onChangePayer).not.toHaveBeenCalled();

  jest.mocked(recheckRequestPayer).mockResolvedValueOnce({ kind: 'ready', account });
  select().onValueChange(account.id);
  await settle();
  expect(recheckRequestPayer).toHaveBeenLastCalledWith(overrides.dependencies, {
    asset: credit, networkId: network.id, networkPassphrase: network.networkPassphrase,
  }, account, expect.any(Function));
  expect(overrides.onChangePayer).toHaveBeenCalledWith(account, payerDraft);
  expect(buildSendReview).not.toHaveBeenCalled();
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('rechecks an unavailable switched payer in place and restores the draft when its asset becomes available', async () => {
  const credit = { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' };
  const payerDraft = { asset: credit, amount: '2', destination, memoType: 'id' as const, memoValue: '9' };
  const overrides = { ...switchProps(), account: other, payerDraft };
  draw(undefined, overrides);
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();

  const retry = screen(draw(undefined, overrides), SendEntryStatus).props.onRetry;
  expect(retry).toEqual(expect.any(Function));
  retry?.();
  const entryEffectIndex = jest.mocked(useEffect).mock.calls.length;
  expect(screen(draw(undefined, overrides), SendEntryStatus).props.state.kind).toBe('loading');
  jest.mocked(loadPaymentSourceBalance).mockResolvedValueOnce({
    status: 'active', address: other.address, nativeAvailable: '4', canPayFee: true, hiddenLiquidityPoolShareCount: 0,
    balances: [{ asset: credit, balance: '5', sellingLiabilities: '0', isAuthorized: true }],
  });
  jest.mocked(useEffect).mock.calls[entryEffectIndex][0]();
  await settle();

  expect(screen(draw(undefined, overrides), SendFormScreen).props).toMatchObject({
    accountLabel: other.label, selectedAsset: credit, amount: '2', destination, memoType: 'id', memoValue: '9',
  });
  expect(overrides.onChangePayer).not.toHaveBeenCalled();
  expect(buildSendReview).not.toHaveBeenCalled();
});

it('passes the exact Mainnet asset amount from direct input through recipient to review', async () => {
  const main = { id: 'stellar-mainnet', networkPassphrase: 'Public Global Stellar Network ; September 2015' };
  const mainAccount = { ...account, networkId: main.id };
  const options = { account: mainAccount, dependencies: { ...dependencies, network: main } };
  const form = () => screen(draw(undefined, options), SendFormScreen).props;
  draw(undefined, options);
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();

  expect(form()).not.toHaveProperty('fiatEntry');
  form().onChangeAmount('1.2345678');
  form().onContinue();
  expect(form()).toMatchObject({ amount: '1.2345678' });
  form().onChangeDestination(destination);
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(options.dependencies, mainAccount,
    expect.objectContaining({ amount: '1.2345678', asset: native }));
  expect(submitSendReview).not.toHaveBeenCalled();
});

it.each(['paste', 'scan'] as const)('blocks a same-address %s before review and accepts a different recipient', async ingress => {
  const contacts = { network } as NonNullable<Parameters<typeof SendFlowScreen>[0]['contacts']>;
  const scanner = {
    ScannerView: () => null,
    ingress: { checkCameraPermission: jest.fn(), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn() },
  };
  const options = { contacts, scanner };
  const render = () => draw(undefined, options);
  const form = () => screen(render(), SendFormScreen).props;
  render();
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();
  form().onChangeAmount('1');
  form().onContinue();

  if (ingress === 'scan') {
    form().onScanRecipient?.();
    screen(render(), RecipientScanSheet).props.onSelect({ address: account.address });
  } else {
    form().onChangeDestination(` ${account.address} `);
  }
  expect(form().recipientError).toBe('send.form.selfRecipient');
  form().onContinue();
  expect(buildSendReview).not.toHaveBeenCalled();

  form().onChooseRecipient?.();
  expect(screen(render(), DestinationPicker).props.excludedAddress).toBe(account.address);
  screen(render(), DestinationPicker).props.onClose();
  form().onChangeDestination(destination);
  expect(form().recipientError).toBeUndefined();
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(dependencies, account, expect.objectContaining({ destination }));
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('keeps empty or invalid recipient text out of review and clears the inline error on edit', async () => {
  const gateway = { ...dependencies.gateway, isClassicAccountAddress: (address: string) => address === destination };
  const options = { dependencies: { ...dependencies, gateway } };
  const form = () => screen(draw(undefined, options), SendFormScreen).props;
  draw(undefined, options);
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();
  form().onChangeAmount('1');
  form().onContinue();
  expect(buildSendReview).not.toHaveBeenCalled();

  form().onChangeDestination('bad-address');
  form().onBlurRecipient?.();
  expect(form().recipientError).toBe('send.form.invalidRecipient');
  form().onContinue();
  expect(buildSendReview).not.toHaveBeenCalled();

  form().onChangeDestination(destination);
  form().onBlurRecipient?.();
  expect(form().recipientError).toBeUndefined();
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(options.dependencies, account, expect.objectContaining({ destination }));
});


it('preserves typed precision in the draft and uses the original reviewed amount for approval and result', async () => {
  const form = await startOrdinary();
  jest.mocked(buildSendReview).mockImplementationOnce(async (deps, payer, draft) => ({
    transactionXdrBase64: 'fixed-example-envelope',
    networkId: deps.network.id,
    source: payer.address,
    amount: '1.2000000',
    fee: '100',
    operation: 'payment',
    destination: draft.destination,
    asset: draft.asset,
  }));
  jest.mocked(submitSendReview).mockResolvedValueOnce({ status: 'submitted', hash: 'a'.repeat(64), authorization: 'passphrase' });
  form().onChangeAmount('1.20');
  form().onContinue();
  expect(form().amount).toBe('1.20');
  form().onChangeDestination(destination);
  form().onContinue();
  await settle();
  const review = screen(draw(undefined), SendReviewScreen).props;
  expect(review.review.amount).toBe('1.2000000');
  review.passphraseInput.current = { consume: jest.fn(() => 'test'), clear: jest.fn() };
  review.onConfirm();
  await settle();
  expect(jest.mocked(submitSendReview).mock.calls[0][2]).toBe(review.review);
  expect(screen(draw(undefined), SendResultScreen).props).toMatchObject({
    payment: { amount: '1.2000000' },
  });
});

it('revalidates a restored draft against the new payer, not the old payer or home account', async () => {
  const form = await startOrdinary({ account: other,
    payerDraft: { asset: native, destination: other.address, amount: '1', memoType: 'none', memoValue: '' } });
  form().onContinue();
  expect(form().recipientError).toBe('send.form.selfRecipient');
  form().onContinue();
  expect(buildSendReview).not.toHaveBeenCalled();
  form().onChangeDestination(account.address);
  expect(form().recipientError).toBeUndefined();
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(dependencies, other, expect.objectContaining({ destination: account.address }));
});

it('keeps the same Send review and offers explicit retry after a native biometric cancellation', async () => {
  const walletAuthentication = {
    prepare: jest.fn(), offered: () => true, isBiometricSigning: () => false,
  } as unknown as WalletReviewAuthentication;
  const props = { dependencies: { ...dependencies, walletAuthentication } };
  const form = await startOrdinary(props);
  form().onChangeAmount('1');
  form().onContinue();
  form().onChangeDestination(destination);
  form().onContinue();
  await settle();
  const currentReview = () => screen(draw(undefined, props), SendReviewScreen).props;
  const first = currentReview().review;
  jest.mocked(submitSendReview).mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'user-cancel' }));
  currentReview().onConfirm();
  await settle();
  expect(currentReview().review).toBe(first);
  expect(currentReview()).toMatchObject({ passphraseRequired: false, submitting: false, error: undefined });
  expect(submitSendReview).toHaveBeenCalledTimes(1);
  jest.mocked(submitSendReview).mockResolvedValueOnce({ status: 'submitted', hash: 'fresh-hash', authorization: 'system-auth' });
  currentReview().onConfirm();
  await settle();
  expect(submitSendReview).toHaveBeenCalledTimes(2);
  expect(jest.mocked(submitSendReview).mock.calls.every(call => call[3] === undefined)).toBe(true);
  expect(draw(undefined, props).type).toBe(SendResultScreen);
});

it.each([true, false])('restores only draft fields after background (previous review still fresh: %s)', async fresh => {
  const restoredReview = {
    draft: { asset: native, destination, amount: '1.25', memoType: 'text' as const, memoValue: 'memo' },
    expiresAtUnixSeconds: Math.floor(Date.now() / 1000) + (fresh ? 60 : -60),
  };
  const props = { restoredReview };
  const form = await startOrdinary(props);
  expect(form()).toMatchObject({ amount: '1.25', destination, memoValue: 'memo' });
  jest.mocked(useEffect).mock.calls.at(-1)![0]();
  await settle();
  if (fresh) {
    expect(buildSendReview).toHaveBeenCalledWith(dependencies, account, {
      asset: native, destination, amount: '1.25', memo: { type: 'text', value: 'memo' },
    });
    expect(screen(draw(undefined, props), SendReviewScreen).props.active).toBe(true);
  } else {
    expect(buildSendReview).not.toHaveBeenCalled();
    expect(form()).toMatchObject({ amount: '1.25', destination });
  }
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('returns to an empty recipient step without a scanner, amount, review or submit after camera permission', async () => {
  const onDone = jest.fn();
  const props = {
    initialRecipientStep: true, onDone,
    contacts: { network } as NonNullable<Parameters<typeof SendFlowScreen>[0]['contacts']>,
    scanner: {
      ScannerView: () => null,
      ingress: { checkCameraPermission: jest.fn(), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn() },
    },
  };
  // Camera-permission recovery remains a blank recipient route, never a temporary amount editor.
  const loading = draw(undefined, props);
  expect(screen(loading, SendEntryStatus).props.state.kind).toBe('loading');
  jest.mocked(useEffect).mock.calls[0][0]();
  await settle();
  const restored = draw(undefined, props);
  const form = screen(restored, SendFormScreen).props;
  expect(form).toMatchObject({ amount: '', destination: '', memoType: 'none', memoValue: '' });
  expect(props.scanner.ingress.requestCameraPermission).not.toHaveBeenCalled();
  expect(form.onScanRecipient).toBeDefined();
  form.onContinue();
  expect(buildSendReview).not.toHaveBeenCalled();
  expect(submitSendReview).not.toHaveBeenCalled();
  expect(form.onChangeAmount).toBeDefined();
  expect(onDone).not.toHaveBeenCalled();
});

it('keeps a fresh QR recipient and memo through amount entry after camera permission', async () => {
  const props = {
    initialRecipientStep: true,
    contacts: { network } as NonNullable<Parameters<typeof SendFlowScreen>[0]['contacts']>,
    scanner: {
      ScannerView: () => null,
      ingress: { checkCameraPermission: jest.fn(), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn() },
    },
  };
  const form = await startOrdinary(props);
  form().onScanRecipient!();
  const memo = { type: 'id' as const, value: '42' };
  screen(draw(undefined, props), RecipientScanSheet).props.onSelect({ address: destination, memo });
  expect(form()).toMatchObject({ destination, amount: '', memoType: 'id', memoValue: '42' });
  form().onContinue();
  form().onChangeAmount('1');
  expect(form()).toMatchObject({ destination, amount: '1', memoType: 'id', memoValue: '42' });
  expect(buildSendReview).not.toHaveBeenCalled();
  form().onContinue();
  await settle();
  expect(buildSendReview).toHaveBeenCalledWith(dependencies, account, { asset: native, destination, amount: '1', memo });
  expect(screen(draw(undefined, props), SendReviewScreen).props.active).toBe(true);
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('reopens a fresh scanner exactly once after permission and account revalidation, without restoring or submitting a payment', async () => {
  const claim = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
  const props = {
    initialRecipientStep: true, contacts: { network } as NonNullable<SendProps['contacts']>,
    scanner: { ScannerView: () => null, ingress: { claimGrantedScan: claim,
      checkCameraPermission: jest.fn(), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn() } },
  };
  draw(undefined, props);
  const [load] = jest.mocked(useEffect).mock.calls[0];
  const [mount] = jest.mocked(useEffect).mock.calls[1];
  load(); mount();
  expect(claim).not.toHaveBeenCalled();
  await settle();
  jest.mocked(useEffect).mockClear();
  draw(undefined, props);
  jest.mocked(useEffect).mock.calls[1][0]();
  const after = draw(undefined, props);
  const scan = screen(after, RecipientScanSheet);
  expect(scan.props.scanner.recheckPermissionOnly).toBe(true);
  expect(scan.props.active).toBe(true);
  expect(screen(after, SendFormScreen).props).toMatchObject({ amount: '', destination: '', memoValue: '' });
  scan.props.onClose();
  jest.mocked(useEffect).mock.calls[1][0]();
  const closed = draw(undefined, props);
  expect(React.Children.toArray(closed.props.children).some(node => React.isValidElement(node) && node.type === RecipientScanSheet)).toBe(false);
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('selects a contact before entering an amount, and clears its Memo without losing the amount', async () => {
  const props = { contacts: { network } as NonNullable<Parameters<typeof SendFlowScreen>[0]['contacts']> };
  const form = await startOrdinary(props);
  form().onChooseRecipient!();
  screen(draw(undefined, props), DestinationPicker).props.onSelect({ address: destination, memo: { type: 'id', value: '42' } });
  form().onChangeAmount('1.25');
  expect(form()).toMatchObject({ destination, memoType: 'id', memoValue: '42', amount: '1.25' });
  screen(form().recipientCard, SendRecipientField).props.onClear();
  expect(form()).toMatchObject({ destination: '', memoType: 'none', memoValue: '', amount: '1.25' });
  expect(buildSendReview).not.toHaveBeenCalled();
});

it('opens Memo on a required-memo error and only prepares another review after explicit retry', async () => {
  const form = await startOrdinary();
  form().onChangeDestination(destination);
  form().onChangeAmount('1');
  jest.mocked(buildSendReview).mockRejectedValueOnce(new Error('payment-destination-requires-memo'));
  form().onContinue();
  await settle();
  expect(form()).toMatchObject({ memoType: 'text', memoValue: '', error: 'send.memo.error.required' });
  form().onChangeMemoValue('invoice');
  expect(buildSendReview).toHaveBeenCalledTimes(1);
  form().onContinue();
  await settle();
  expect(screen(draw(undefined), SendReviewScreen).props.review.memo).toEqual({ type: 'text', value: 'invoice' });
  expect(form().active).toBe(false);
  expect(submitSendReview).not.toHaveBeenCalled();
});

it('toggles Memo without losing a draft, removing a value only through None', async () => {
  const form = await startOrdinary();
  form().onToggleMemo();
  expect(form().memoType).toBe('text');
  form().onToggleMemo();
  expect(form().memoType).toBe('none');
  form().onToggleMemo();
  form().onChangeMemoValue('invoice');
  form().onToggleMemo();
  expect(form()).toMatchObject({ memoCollapsed: true, memoValue: 'invoice' });
  form().onToggleMemo();
  expect(form()).toMatchObject({ memoCollapsed: false, memoValue: 'invoice' });
  form().onSelectMemoType('none');
  expect(form()).toMatchObject({ memoType: 'none', memoValue: '' });
});
