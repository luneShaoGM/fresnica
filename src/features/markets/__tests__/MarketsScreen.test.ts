import { ParticipantCard } from '../../contacts/ParticipantCard';
import type { ContactBook } from '../../contacts/contactBook';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import React from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type AppStateStatus, type StyleProp, type ViewStyle } from 'react-native';
import { NativeButton } from '@ui/components/NativeButton';
import { AppIcon } from '@ui/components/AppIcon';
import { defaultTheme } from '@ui/theme';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { PassphraseInput } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { compactReviewValue, ReviewDetails, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { TransactionResult } from '@ui/components/TransactionResult';
import type { Markets } from '@capabilities/markets/createMarkets';
import type { MarketReview, Offer } from '@capabilities/markets/types';
import { account, pool, poolId, native, usd } from '@platform/stellar/__tests__/marketFixtures';
import * as iconContext from '../../assets/tokenIconContext';
import { CopyAddressButton } from '../../accounts/CopyAddressButton';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { TokenAssetPair } from '../../assets/TokenAssetPair';
import { AssetPicker } from '../../assets/AssetPicker';
import { MarketsScreen } from '../MarketsScreen';

let mockState = 0,
  mockRef = 0;
let mockStates: unknown[] = [],
  mockRefs: { current: unknown }[] = [];
let mockEffects: (() => void | (() => void))[] = [];
let mockBlur: (() => void) | undefined;
let mockFocused = true;
let mockSelectionRevision = 0;
let mockKind: 'orders' | 'pools' = 'pools';
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const index = mockState++;
    if (!(index in mockStates))
      mockStates[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [
      mockStates[index],
      (next: unknown) => {
        mockStates[index] =
          typeof next === 'function' ? (next as (mockPrevious: unknown) => unknown)(mockStates[index]) : next;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = mockRef++;
    return mockRefs[index] ?? (mockRefs[index] = { current: initial });
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    mockEffects.push(effect);
  },
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: (callback: () => () => void) => {
    mockBlur = callback();
  },
}));
jest.mock('@ui/components', () => ({ Screen: () => null, AppModal: () => null }));
jest.mock('@ui/components/NativeButton', () => ({ NativeButton: () => null }));
jest.mock('@ui/components/PassphraseInput', () => ({ PassphraseInput: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

type Node = React.ReactElement<Record<string, unknown>>;
function nodes(root: React.ReactNode): Node[] {
  const result: Node[] = [];
  React.Children.forEach(root, child => {
    if (!React.isValidElement<Record<string, unknown>>(child)) return;
    result.push(child);
    result.push(...nodes(child.props.children as React.ReactNode));
  });
  return result;
}
const review = {
  kind: 'exit',
  accountId: account.id,
  source: account.address,
  networkId: account.networkId,
  transactionXdrBase64: 'exact',
  fee: '100',
  operation: { type: 'exit', pool, shares: '5', minA: '9', minB: '19', close: false },
  facts: [
    { key: 'minimumA', value: '9' },
    { key: 'minimumB', value: '19' },
  ],
} as MarketReview;
const list = {
  balances: [
    { asset: { ...native, code: 'XLM' as const }, balance: '1000' },
    { asset: usd, balance: '1000' },
  ],
  offers: [],
  positions: [
    {
      id: poolId,
      shares: '5',
      pool,
      ownership: { percent: '10.0000000', belowPrecision: false },
      underlyingA: '10',
      underlyingB: '20',
    },
  ],
};
const existingOffer: Offer = {
  id: '42',
  seller: account.address,
  selling: native,
  buying: usd,
  amount: '9.0000000',
  price: { n: 1, d: 3 },
};
const recover = jest.fn(async () => undefined);
const readFavoriteAssetKeys = jest.fn<readonly string[], []>();
let product: Markets;
let prepare: jest.Mock, submit: jest.Mock, clear: jest.Mock;
let background: ((state: AppStateStatus) => void) | undefined;
function render(canSign = true, discreet = false, hideListHeading = false, copyPublicText?: (value: string) => Promise<void>, hideBalances?: boolean, contacts?: ContactBook) {
  mockState = 0;
  mockRef = 0;
  mockEffects = [];
  const result = nodes(
    MarketsScreen({
      account,
      contacts,
      product,
      readFavoriteAssetKeys,
      selectionRevision: mockSelectionRevision,
      captureSession: focus => {
        const revision = mockSelectionRevision;
        return () => focus() && revision === mockSelectionRevision;
      },
      kind: mockKind,
      hideListHeading,
      active: true,
      canSign,
      discreet,
      hideBalances,
      invalidationRevision: 0,
      isCurrentAccount: () => true,
      onRecover: recover,
      copyPublicText,
    }),
  );
  return result;
}
function button(tree: Node[], label: string) {
  return tree.find(node => node.type === NativeButton && node.props.label === label)!;
}
function backFromOrder(tree: Node[]) {
  const header = tree.find(node => node.type === CenteredPageHeader && node.props.title === 'market.orderDetails');
  if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header))
    throw new Error('missing-order-detail-header');
  expect(header.props.action).toBeUndefined();
  const back = nodes(CenteredPageHeader(header.props)).find(node =>
    node.type === Pressable && node.props.accessibilityLabel === 'common.back',
  );
  if (!back) throw new Error('missing-order-detail-back');
  expect(back.props.disabled).toBe(false);
  const backContent = back.props.children as (state: { pressed: boolean }) => React.ReactNode;
  expect(nodes(backContent({ pressed: false })).some(icon => icon.type === AppIcon && icon.props.name === 'arrowLeft')).toBe(true);
  press(back);
}
function press(node: Node) {
  (node.props.onPress as () => void)();
}
async function settle() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}
async function openPosition() {
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const tree = render();
  const row = tree.find(
    node =>
      node.props.accessibilityRole === 'button' &&
      node.key === poolId,
  )!;
  press(row);
  return render();
}
async function openExistingOrder() {
  mockKind = 'orders';
  jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers: [existingOffer] });
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const row = render().find(node => node.key === existingOffer.id && node.props.accessibilityRole === 'button');
  expect(row?.props.accessibilityLabel).toBe('XLM → usd, 1 XLM ≈ 0.333333333 usd, 9 XLM');
  if (!row) throw new Error('missing-existing-order');
  expect(nodes(row).find(node => node.type === TokenAssetPair)?.props).toMatchObject({
    first: { ...native, code: 'XLM' }, second: usd, active: true,
  });
  press(row);
  return render();
}
function orderInput(tree: Node[], label: string) {
  const input = tree.find(node => node.type === TextInput && node.props.accessibilityLabel === label);
  if (!input) throw new Error('missing-order-input: ' + label);
  return input;
}
function editOrder(tree: Node[], field: 'amount' | 'price', text: string) {
  (orderInput(tree, 'market.' + field).props.onChangeText as (value: string) => void)(text);
  return render();
}
function showsText(tree: Node[], pattern: RegExp) {
  return tree.some(
    node => node.type === Text && typeof node.props.children === 'string' && pattern.test(node.props.children),
  );
}
function reviewAction(tree: Node[]) {
  const sheet = tree.find(node => node.type === TransactionReviewSheet);
  return nodes(sheet).find(node => node.type === NativeButton && ['market.create', 'market.update', 'market.cancelOffer', 'market.op.withdraw'].includes(String(node.props.label)))!;
}
function prompt(tree: Node[]) {
  const node = tree.find(node => node.type === PassphrasePrompt);
  if (!node) throw new Error('missing-review-prompt');
  return node.props as unknown as React.ComponentProps<typeof PassphrasePrompt>;
}
function authorize(tree: Node[]) {
  expect(prompt(tree).visible).toBe(false);
  const next = reviewAction(tree);
  expect(next.props.disabled).toBe(false);
  expect(tree.some(node => node.type === PassphraseInput)).toBe(false);
  press(next);
  expect(submit).not.toHaveBeenCalled();
  const visible = prompt(render());
  expect(visible.visible).toBe(true);
  clear = jest.fn();
  visible.inputRef.current = { clear, consume: jest.fn(() => 'transient') };
  visible.onPresenceChange(true);
  return prompt(render());
}
async function openReview() {
  const detail = await openPosition();
  press(button(detail, 'market.exit'));
  await settle();
  return authorize(render());
}
beforeEach(() => {
  readFavoriteAssetKeys.mockReset().mockReturnValue([]);
  recover.mockClear();
  mockStates = [];
  mockRefs = [];
  mockEffects = [];
  mockFocused = true;
  mockSelectionRevision = 0;
  mockKind = 'pools';
  mockBlur = undefined;
  prepare = jest.fn(async () => review);
  submit = jest.fn(async () => ({ status: 'submitted', hash: 'hash' }));
  product = {
    networkId: account.networkId,
    list: jest.fn(async () => list),
    readOwnedOffer: jest.fn(),
    prepare,
    submit,
    outcome: () => 'uncertain',
  } as unknown as Markets;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    background = callback;
    return { remove: jest.fn() };
  });
});
afterEach(() => jest.restoreAllMocks());

describe('S12 product lifetime and native input boundary', () => {
  it('resolves an explicit visible slippage and all/keep choice from LP detail before review', async () => {
    const tree = await openPosition();
    expect(
      tree.some(
        node =>
          node.type === TextInput && node.props.accessibilityLabel === 'market.slippage' && node.props.value === '50',
      ),
    ).toBe(true);
    press(button(tree, 'market.exit'));
    await settle();
    const book = { network: { id: account.networkId } } as ContactBook;
    expect(render(true, false, false, undefined, undefined, book).find(node => node.type === ParticipantCard)?.props)
      .toMatchObject({ address: account.address, compact: true, details: 'review', editable: false });
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({ poolId, mode: 'all', slippageBps: 50, close: false }),
      expect.any(Function),
    );
  });
  it('shows pool totals separately from the account share and its assets', async () => {
    const tree = await openPosition();
    const poolModal = tree.find(node => node.type === Modal);
    expect(nodes(poolModal).find(node => node.type === TokenAssetPair)?.props).toMatchObject({
      first: { ...native, code: 'XLM' }, second: usd, active: true,
    });
    const text = tree.map(node => node.props.children);
    expect(text).toEqual(
      expect.arrayContaining([
        'market.shareOfPool',
        '10.0000000%',
        'market.ownedUnderlyingA',
        '10 XLM',
        'market.ownedUnderlyingB',
        '20 usd',
        'market.poolReserveA',
        '100 XLM',
        'market.poolReserveB',
        '200 usd',
      ]),
    );
  });

  it('fills an exact preset without arming trustline cleanup and reviews the chosen shares', async () => {
    const detail = await openPosition();
    const cleanup = detail.find(node => node.props.accessibilityLabel === 'market.closeLine')!;
    (cleanup.props.onValueChange as (value: boolean) => void)(true);
    press(button(render(), '25%'));
    const partial = render();
    expect(
      partial.find(node => node.type === TextInput && node.props.accessibilityLabel === 'market.shares')?.props.value,
    ).toBe('1.25');
    expect(
      partial.find(node => node.props.accessibilityLabel === 'market.closeLine')?.props,
    ).toMatchObject({ disabled: true, value: false });
    press(button(partial, 'market.exit'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      {
        kind: 'exit',
        poolId,
        mode: 'exact_shares',
        shares: '1.25',
        slippageBps: 50,
        close: false,
      },
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it('uses the existing live all-shares mode for the 100 percent preset after a partial entry', async () => {
    const detail = await openPosition();
    press(button(detail, '75%'));
    const partial = render();
    press(button(partial, '100%'));
    press(button(render(), 'market.exit'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({ poolId, mode: 'all', close: false }),
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it('shows read-only pool facts without withdrawal or trustline controls', async () => {
    await openPosition();
    const tree = render(false);
    expect(tree.map(node => node.props.children)).toEqual(expect.arrayContaining([
      'market.readOnly', '5', '10.0000000%', '10 XLM', '100 XLM', '200 usd',
    ]));
    expect(tree.some(node => node.type === TextInput || node.props.accessibilityRole === 'radio' ||
      node.props.accessibilityLabel === 'market.closeLine')).toBe(false);
    expect(button(tree, 'market.exit')).toBeUndefined();
    expect(prepare).not.toHaveBeenCalled();
  });

  it('shows the original order and exact price without exposing an editable draft to read-only accounts', async () => {
    const editor = await openExistingOrder();
    (orderInput(editor, 'market.amount').props.onChangeText as (value: string) => void)('99');
    const tree = render(false);
    expect(tree.map(node => node.props.children)).toEqual(expect.arrayContaining([
      'market.readOnly', '9 XLM',
    ]));
    expect(tree.some(node => node.type === TextInput)).toBe(false);
    expect(tree.some(node => node.props.value === '1/3')).toBe(true);
    expect(showsText(tree, /^3(?:\.0+)? usd$/i)).toBe(true);
    expect(button(tree, 'market.saveChanges')).toBeUndefined();
    expect(button(tree, 'market.cancelOffer')).toBeUndefined();
    expect(prepare).not.toHaveBeenCalled();
  });
  it.each([true, false])('uses the visible Back arrow to return to Orders (canSign: %s)', async canSign => {
    await openExistingOrder();
    jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers: [existingOffer] });
    backFromOrder(render(canSign));
    await settle();
    const tree = render(canSign);
    expect(tree.some(node => node.type === CenteredPageHeader && node.props.title === 'market.orderDetails')).toBe(false);
    expect(tree.some(node => node.key === existingOffer.id && node.props.accessibilityRole === 'button')).toBe(true);
    expect(product.list).toHaveBeenCalledTimes(2);
    expect(product.list).toHaveBeenLastCalledWith(account.id, 'orders');
    expect(prepare).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('consumes the uncontrolled native field and submits only the exact reviewed object', async () => {
    const authorization = await openReview();
    expect(authorization.hasValue).toBe(true);
    authorization.onConfirm();
    await settle();
    expect(submit).toHaveBeenCalledWith(review, 'transient', expect.any(Function));
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('defaults new order pairs to an available favorite', async () => {
    const eur = { ...usd, code: 'EUR' };
    readFavoriteAssetKeys.mockReturnValue(['EUR:' + eur.issuer]);
    product = { ...product, list: jest.fn(async () => ({
      ...list, offers: [existingOffer], balances: [...list.balances, { asset: eur, balance: '0' }],
    })) };
    mockKind = 'orders';
    render();
    mockEffects.forEach(effect => effect());
    await settle();
    press(button(render(), 'market.create'));
    expect(render().find(node => node.type === AssetPicker && node.props.label === 'market.counter')
      ?.props.selectedAsset).toEqual(eur);
    expect(readFavoriteAssetKeys).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('uses the separate review prompt and reports a partial fill (remainder open: %s)', async remainingOpen => {
    mockKind = 'orders';
    const offerReview = {
      ...review,
      kind: 'offer',
      operation: { type: 'sell', selling: native, buying: usd, amount: '3', price: { n: 2, d: 1 }, offerId: '0' },
    } as MarketReview;
    prepare.mockResolvedValueOnce(offerReview);
    const execution = jest.fn(async () => ({ status: 'partial' as const, remainingOpen }));
    product = { ...product, readOfferExecution: execution };
    render();
    mockEffects.forEach(effect => effect());
    await settle();
    press(button(render(), 'market.create'));
    const detail = render();
    const pair = detail.find(node => node.props.testID === 'market-order-pair');
    expect(detail.some(node => node.props.testID === 'market-order-amounts')).toBe(true);
    expect(button(detail, 'market.reviewOffer').props.disabled).toBe(true);
    const picker = nodes(pair).find(node => node.type === AssetPicker && node.props.label === 'market.counter');
    expect(picker?.props.selectedAsset).toEqual(usd);
    expect(picker?.props.balances).toEqual(list.balances);
    const picked = render();
    const amount = orderInput(picked, 'market.orderSellAmount');
    const counterAmount = orderInput(picked, 'market.limitTotalReceive');
    expect(amount.props.value).toBe('');
    expect(counterAmount.props.value).toBe('');
    expect(counterAmount.props.accessibilityHint).toBe('usd');
    (amount.props.onChangeText as (value: string) => void)('3');
    expect(button(render(), 'market.reviewOffer').props.disabled).toBe(true);
    (counterAmount.props.onChangeText as (value: string) => void)('6');
    const priced = render();
    expect(priced.find(node => node.type === Text && node.props.children === '1 XLM = 2 usd')?.props.selectable)
      .toBe(true);
    expect(priced.filter(node => node.type === TextInput)).toHaveLength(2);
    press(button(priced, 'market.reviewOffer'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(account.id, {
      kind: 'offer', action: 'create', amount: '3', counterAmount: '6', side: 'sell',
      base: expect.objectContaining({ kind: 'native' }), counter: usd,
    }, expect.any(Function));
    const authorization = authorize(render());
    authorization.onConfirm();
    await settle();
    expect(submit).toHaveBeenCalledWith(offerReview, 'transient', expect.any(Function));
    expect(render().find(node => node.type === TransactionResult)?.props.title).toBe('market.orderExecution.unavailable');
    mockEffects.forEach(effect => effect());
    await settle();
    expect(execution).toHaveBeenCalledWith(account.id, 'hash', offerReview.operation);
    expect(render().find(node => node.type === TransactionResult)?.props).toMatchObject({
      title: 'market.orderExecution.partial', subtitle: remainingOpen ? 'market.orderExecution.partialOpen' : 'market.orderExecution.partialClosed',
    });
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('clears both amounts when changing the pair and reviews a buy with the same base/counter ratio', async () => {
    mockKind = 'orders';
    render();
    mockEffects.forEach(effect => effect());
    await settle();
    press(button(render(), 'market.create'));
    const select = (label: string) => render().find(node => node.type === AssetPicker && node.props.label === label)
      ?.props.onSelect as (asset: typeof usd | typeof list.balances[0]['asset']) => void;
    const change = (label: string, value: string) =>
      (orderInput(render(), label).props.onChangeText as (draft: string) => void)(value);
    change('market.orderSellAmount', '1');
    change('market.limitTotalReceive', '2147.4836471');
    expect(render().some(node => node.type === Text && node.props.children === 'market.orderRatioOutOfRange')).toBe(true);
    expect(button(render(), 'market.reviewOffer').props.disabled).toBe(true);
    select('market.base')(usd);
    expect(orderInput(render(), 'market.orderSellAmount').props.value).toBe('');
    expect(orderInput(render(), 'market.limitTotalReceive').props.value).toBe('');
    press(render().find(node => node.type === Pressable && node.props.accessibilityRole === 'radio' &&
      nodes(node).some(child => child.type === Text && child.props.children === 'market.buy'))!);
    change('market.orderBuyAmount', '3');
    change('market.limitTotalPay', '1');
    press(button(render(), 'market.reviewOffer'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(account.id, expect.objectContaining({
      action: 'create', side: 'buy', base: usd, counter: expect.objectContaining({ kind: 'native' }),
      amount: '3', counterAmount: '1',
    }), expect.any(Function));
    expect(submit).not.toHaveBeenCalled();
  });
  it('reconciles an uncertain result only by the submitted hash without signing again', async () => {
    const authorization = await openReview();
    submit.mockResolvedValueOnce({ status: 'uncertain', transactionHash: 'original-hash' });
    const outcome = jest.fn(() => 'confirmed' as const);
    product = { ...product, outcome };
    authorization.onConfirm();
    await settle();
    const receipt = () => render().find(node => node.type === TransactionResult)?.props as
      React.ComponentProps<typeof TransactionResult>;
    expect(receipt()).toMatchObject({ tone: 'unverified', details: [{ label: 'market.hash', value: 'original-hash' }] });
    const check = receipt().actions[0];
    check.onPress();
    check.onPress();
    await settle();
    expect(recover).toHaveBeenCalledTimes(1);
    expect(outcome).toHaveBeenCalledWith('original-hash');
    expect(receipt()).toMatchObject({ tone: 'success', actions: [], details: [{ value: 'original-hash' }] });
    expect(submit).toHaveBeenCalledTimes(1);
    receipt().primaryAction.onPress();
    expect(receipt()).toBeUndefined();
  });
  it.each(['previous-confirmed', 'previous-rejected', 'submitted-draft'] as const)(
    'does not use a new draft to classify an older receipt (%s)', async testCase => {
      const oldHash = testCase !== 'submitted-draft';
      const hash = oldHash ? 'earlier-order-hash' : 'current-order-hash';
      mockKind = 'orders';
      const orderReview = {
        ...review,
        kind: 'offer',
        operation: { type: 'sell', selling: native, buying: usd, amount: '9', price: { n: 2, d: 1 }, offerId: '0' },
      } as const satisfies MarketReview;
      prepare.mockResolvedValueOnce(orderReview);
      submit.mockResolvedValueOnce({
        status: 'uncertain', transactionHash: hash, ...(oldHash ? { reason: 'pending-reconciliation' } : {}),
      });
      const outcome = jest.fn(() => testCase === 'previous-rejected' ? 'rejected' as const : 'confirmed' as const);
      const readOfferExecution = jest.fn(async () => ({ status: 'partial' as const, remainingOpen: true }));
      product = { ...product, readOfferExecution, outcome };
      render();
      mockEffects.forEach(effect => effect());
      await settle();
      press(button(render(), 'market.create'));
      const picker = render().find(node => node.type === AssetPicker && node.props.label === 'market.counter');
      expect(picker?.props.selectedAsset).toEqual(usd);
      (orderInput(render(), 'market.orderSellAmount').props.onChangeText as (text: string) => void)('9');
      (orderInput(render(), 'market.limitTotalReceive').props.onChangeText as (text: string) => void)('18');
      press(button(render(), 'market.reviewOffer'));
      await settle();
      authorize(render()).onConfirm();
      await settle();
      const receipt = () => render().find(node => node.type === TransactionResult)?.props as
        React.ComponentProps<typeof TransactionResult>;
      const pending = receipt();
      expect(pending.title).toBe(oldHash ? 'market.previousSubmission.uncertain' : 'market.status.uncertain');
      if (oldHash) expect(pending.subtitle).toBe('market.previousSubmission.notSent');
      pending.actions?.[0]?.onPress();
      await settle();
      expect(outcome).toHaveBeenCalledWith(hash);
      receipt();
      mockEffects.forEach(effect => effect());
      await settle();
      if (oldHash) {
        expect(readOfferExecution).not.toHaveBeenCalled();
        expect(receipt()).toMatchObject({
          title: `market.previousSubmission.${testCase === 'previous-rejected' ? 'rejected' : 'submitted'}`,
          subtitle: 'market.previousSubmission.notSent',
          details: [{ label: 'market.hash', value: hash }],
          actions: [],
        });
      } else {
        expect(readOfferExecution).toHaveBeenCalledWith(account.id, hash, orderReview.operation);
        expect(receipt().title).toBe('market.orderExecution.partial');
      }
      expect(submit).toHaveBeenCalledTimes(1);
    },
  );
  it('cancel clears the credential and retires old prompt callbacks even when reopened for the same review', async () => {
    const first = await openReview();
    first.onCancel();
    expect(clear).toHaveBeenCalled();
    const second = authorize(render());
    first.onConfirm();
    expect(submit).not.toHaveBeenCalled();
    second.onConfirm();
    await settle();
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('does not authorize an expired review', async () => {
    prepare.mockResolvedValueOnce({ ...review, expiresAtUnixSeconds: Math.floor(Date.now() / 1000) - 1 });
    const detail = await openPosition();
    press(button(detail, 'market.exit'));
    await settle();
    press(reviewAction(render()));
    expect(submit).not.toHaveBeenCalled();
    expect(render().some(node => node.type === PassphrasePrompt && node.props.visible === true)).toBe(false);
  });
  it.each(['blur', 'background', 'unmount'])('retires a captured confirmation on %s before any submit', async cause => {
    const authorization = await openReview();
    if (cause === 'blur') mockBlur?.();
    else if (cause === 'background') background?.('inactive');
    else {
      const cleanup = mockEffects[1]?.();
      if (typeof cleanup === 'function') cleanup();
    }
    authorization.onConfirm();
    await settle();
    expect(submit).not.toHaveBeenCalled();
    expect(clear).toHaveBeenCalled();
  });
  it('does not revive a captured review after A -> B -> A before React commits', async () => {
    const authorization = await openReview();
    mockSelectionRevision += 2;
    authorization.onConfirm();
    await settle();
    expect(submit).not.toHaveBeenCalled();
  });
  it.each(['background', 'account revision'])(
    'retires an already-running authorization on %s and ignores its late result',
    async cause => {
      const authorization = await openReview();
      let resolve!: (value: unknown) => void;
      submit.mockReturnValueOnce(
        new Promise(done => {
          resolve = done;
        }),
      );
      authorization.onConfirm();
      const current = submit.mock.calls[0][2] as () => boolean;
      expect(current()).toBe(true);
      if (cause === 'background') background?.('background');
      else mockSelectionRevision += 2;
      expect(current()).toBe(false);
      resolve({ status: 'submitted', hash: 'late' });
      await settle();
      expect(
        mockStates.some(value => !!value && typeof value === 'object' && 'kind' in value && value.kind === 'result'),
      ).toBe(false);
    },
  );
});

describe('existing SDEX order edit', () => {
  it('prefills the remaining selling amount and limit price, and opens review without signing', async () => {
    readFavoriteAssetKeys.mockReturnValue(['XLM']);
    const detail = await openExistingOrder();
    expect(readFavoriteAssetKeys).not.toHaveBeenCalled();
    expect(orderInput(detail, 'market.amount').props.value).toBe('9');
    expect(orderInput(detail, 'market.price').props.value).toBe('1/3');
    expect(showsText(detail, /^market\.estimatedCounterTotal$/)).toBe(true);
    expect(showsText(detail, /^3(?:\.0+)? usd$/i)).toBe(true);
    expect(prepare).not.toHaveBeenCalled();
    prepare.mockResolvedValueOnce({
      ...review,
      kind: 'offer',
      operation: {
        type: 'sell',
        selling: native,
        buying: usd,
        amount: '8',
        price: { n: 1, d: 3 },
        offerId: existingOffer.id,
      },
    } satisfies MarketReview);

    const updated = editOrder(detail, 'amount', '8');
    expect(button(updated, 'market.saveChanges').props.disabled).toBe(false);
    press(button(updated, 'market.saveChanges'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({
        kind: 'offer',
        action: 'update',
        base: native,
        counter: usd,
        side: 'sell',
        amount: '8',
        price: '1/3',
        offerId: existingOffer.id,
        expectedOffer: existingOffer,
      }),
      expect.any(Function),
    );
    const book = { network: { id: account.networkId } } as ContactBook;
    const reviewTree = render(true, false, false, undefined, undefined, book);
    expect(reviewTree.find(node => node.type === ParticipantCard)?.props).toMatchObject({
      address: account.address, compact: true, details: 'review', editable: false, externalLabel: true,
    });
    const continueButton = reviewAction(reviewTree);
    const modal = nodes(reviewTree.find(node => node.type === TransactionReviewSheet));
    const body = modal.find(node => node.type === ScrollView);
    const footer = modal.find(node =>
      node.type === View && React.Children.toArray(node.props.children as React.ReactNode)
        .some(child => React.isValidElement(child) && child.type === continueButton.type && child.props === continueButton.props),
    );
    const horizontalInset = defaultTheme.spacing.md;
    expect(StyleSheet.flatten(body?.props.contentContainerStyle as StyleProp<ViewStyle>)).toMatchObject({
      paddingHorizontal: horizontalInset,
    });
    expect(StyleSheet.flatten(footer?.props.style as StyleProp<ViewStyle>)).toMatchObject({
      paddingHorizontal: horizontalInset,
    });
    expect(prompt(reviewTree).visible).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });

  it('does not prepare an unchanged, reverted or incomplete edit', async () => {
    let tree = await openExistingOrder();
    const assertBlocked = () => {
      const save = button(tree, 'market.saveChanges');
      expect(save.props.disabled).toBe(true);
      press(save);
      expect(prepare).not.toHaveBeenCalled();
    };
    assertBlocked();
    for (const value of ['9.0000000', '0', '', '1.23456789']) {
      tree = editOrder(tree, 'amount', value);
      expect(orderInput(tree, 'market.amount').props.value).toBe(value);
      assertBlocked();
    }
    tree = editOrder(tree, 'amount', '12');
    expect(button(tree, 'market.saveChanges').props.disabled).toBe(false);
    tree = editOrder(tree, 'amount', '9');
    assertBlocked();
    tree = editOrder(tree, 'price', '0.5');
    expect(button(tree, 'market.saveChanges').props.disabled).toBe(false);
    for (const value of ['1/3', '', '0']) {
      tree = editOrder(tree, 'price', value);
      assertBlocked();
    }
  });

  it('groups current snapshot, editable inputs, estimate and order information without inventing fills or market quotes', async () => {
    const copy = jest.fn(async () => undefined);
    await openExistingOrder();
    const tree = render(true, false, false, copy);
    const hero = nodes(tree.find(node => node.props.testID === 'market-order-snapshot'));
    expect(hero.find(node => node.type === TokenAssetPair)?.props).toMatchObject({
      first: { ...native, code: 'XLM' }, second: usd, active: true,
    });
    expect(hero.map(node => node.props.children)).toEqual(expect.arrayContaining([
      'XLM / usd', 'market.sellingLeg XLM', 'market.openAtLastCheck', '9 XLM', '1 XLM ≈ 0.333333333 usd',
    ]));
    const form = nodes(tree.find(node => node.props.testID === 'market-order-editor')).filter(node => node.type === TextInput);
    expect(form.map(node => [node.props.accessibilityLabel, node.props.accessibilityHint])).toEqual([
      ['market.price', 'usd / XLM'], ['market.amount', 'XLM'],
    ]);
    const sections = tree.filter(node => node.type === ReviewDetails);
    expect(sections.map(section => section.props.label)).toEqual(['market.amendmentEstimate', 'market.orderInformation']);
    const id = nodes(sections[1]).find(node => node.type === CopyAddressButton);
    expect(id?.props).toMatchObject({ address: existingOffer.id, kind: 'order-id', copyPublicText: copy });
    expect(copy).not.toHaveBeenCalled();
    expect(button(tree, 'market.cancelOffer').props.variant).toBe('danger-outline');
    (form[1].props.onChangeText as (text: string) => void)('2');
    const next = render();
    expect(showsText(nodes(next.find(node => node.props.testID === 'market-order-snapshot')), /^9 XLM$/)).toBe(true);
    expect(orderInput(next, 'market.amount').props.value).toBe('2');
  });

  it('passes an explicit replacement limit price to review', async () => {
    const detail = await openExistingOrder();
    (orderInput(detail, 'market.price').props.onChangeText as (value: string) => void)('0.625');
    const updated = render();
    expect(showsText(updated, /^5\.6250* usd$/i)).toBe(true);
    press(button(updated, 'market.saveChanges'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({
        action: 'update',
        offerId: existingOffer.id,
        price: '0.625',
        expectedOffer: existingOffer,
      }),
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps a stale draft until the user explicitly reloads the remaining order', async () => {
    const detail = await openExistingOrder();
    (orderInput(detail, 'market.amount').props.onChangeText as (value: string) => void)('12');
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(render(), 'market.saveChanges'));
    await settle();

    const stale = render();
    expect(orderInput(stale, 'market.amount').props.value).toBe('12');
    expect(orderInput(stale, 'market.price').props.value).toBe('1/3');
    expect(button(stale, 'market.saveChanges').props.disabled).toBe(true);
    expect(showsText(stale, /^market\.openAtLastCheck$/)).toBe(false);
    expect(showsText(stale, /^market\.editStale$/)).toBe(true);
    expect(product.readOwnedOffer).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();

    const fresh = { ...existingOffer, amount: '6', price: { n: 2, d: 4 } };
    jest.mocked(product.readOwnedOffer).mockResolvedValueOnce(fresh);
    press(button(stale, 'market.reloadOffer'));
    await settle();
    expect(product.readOwnedOffer).toHaveBeenCalledWith(account.id, existingOffer.id);
    const reloaded = render();
    expect(orderInput(reloaded, 'market.amount').props.value).toBe('6');
    expect(orderInput(reloaded, 'market.price').props.value).toBe('0.5');
    expect(button(reloaded, 'market.saveChanges').props.disabled).toBe(true);
    const equivalent = editOrder(reloaded, 'price', '0.5000000');
    expect(button(equivalent, 'market.saveChanges').props.disabled).toBe(true);
    expect(prepare).toHaveBeenCalledTimes(1);
    press(button(editOrder(equivalent, 'amount', '7'), 'market.saveChanges'));
    await settle();
    expect(prepare).toHaveBeenLastCalledWith(
      account.id,
      expect.objectContaining({ action: 'update', expectedOffer: fresh, amount: '7', price: '0.5' }),
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(['back', 'selection'] as const)('ignores a queued reload after %s retires its editor', async change => {
    const detail = await openExistingOrder();
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(editOrder(detail, 'amount', '8'), 'market.saveChanges'));
    await settle();
    const stale = render();
    const reload = button(stale, 'market.reloadOffer');
    if (change === 'back') {
      backFromOrder(stale);
    } else {
      mockSelectionRevision += 1;
      render();
    }

    jest.mocked(product.readOwnedOffer).mockResolvedValueOnce(existingOffer);
    press(reload);
    await settle();

    expect(product.readOwnedOffer).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    if (change === 'back') expect(button(render(), 'market.saveChanges')).toBeUndefined();
  });

  it.each(['system back', 'header back'] as const)('does not reopen the editor when a reload result arrives after %s', async action => {
    const detail = await openExistingOrder();
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(editOrder(detail, 'amount', '8'), 'market.saveChanges'));
    await settle();
    let finishReload!: (offer: Offer) => void;
    jest.mocked(product.readOwnedOffer).mockReturnValueOnce(new Promise(resolve => {
      finishReload = resolve;
    }));
    const stale = render();
    press(button(stale, 'market.reloadOffer'));
    expect(product.readOwnedOffer).toHaveBeenCalledTimes(1);
    if (action === 'header back') backFromOrder(render());
    else (render().find(node => node.type === Modal)!.props.onRequestClose as () => void)();
    finishReload(existingOffer);
    await settle();

    expect(button(render(), 'market.saveChanges')).toBeUndefined();
    expect(submit).not.toHaveBeenCalled();
  });

  it('opens cancellation from the live list with the exact offer and no submission', async () => {
    mockKind = 'orders';
    jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers: [existingOffer] });
    render();
    mockEffects.forEach(effect => effect());
    await settle();
    press(button(render(), 'market.cancelOffer'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({ action: 'cancel', offerId: existingOffer.id, expectedOffer: existingOffer }),
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps cancellation explicit and independent of the prefilled draft', async () => {
    const detail = await openExistingOrder();
    (orderInput(detail, 'market.amount').props.onChangeText as (value: string) => void)('12');
    (orderInput(detail, 'market.price').props.onChangeText as (value: string) => void)('0.625');
    press(button(render(), 'market.cancelOffer'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      {
        kind: 'offer',
        action: 'cancel',
        base: native,
        counter: usd,
        side: 'sell',
        amount: '0',
        price: '1',
        offerId: existingOffer.id,
        expectedOffer: existingOffer,
      },
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it('does not open a cancellation review if the displayed order changed', async () => {
    const detail = await openExistingOrder();
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(detail, 'market.cancelOffer'));
    await settle();
    const stale = render();
    expect(reviewAction(stale)).toBeUndefined();
    expect(button(stale, 'market.cancelOffer').props.disabled).toBe(true);
    expect(button(stale, 'market.saveChanges').props.disabled).toBe(true);
    expect(button(stale, 'market.reloadOffer').props.disabled).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });
});

it('hides pool holdings and issuer in Home discreet mode but leaves intentional pool details unchanged', async () => {
  render(true, true);
  mockEffects.forEach(effect => effect());
  await settle();
  const list = render(true, true);
  const shares = list.find(node => node.props.children === 'market.shares: ••••')!;
  expect(shares.props.children).toBe('market.shares: ••••');
  expect(list.some(node => typeof node.props.children === 'string' && node.props.children.includes(usd.issuer))).toBe(false);
  expect(list.some(node => node.props.children === '10 / 20')).toBe(false);
  const shown = render(true, true, false, undefined, false);
  expect(shown.some(node => node.props.children === '10 / 20')).toBe(true);
  expect(shown.some(node => typeof node.props.children === 'string' && node.props.children.includes(usd.issuer))).toBe(false);
  const row = list.find(node => node.props.accessibilityRole === 'button' && node.props.onPress)!;
  press(row);
  expect(render(true, true).some(node => node.props.children === 'market.exit' || node.props.label === 'market.exit')).toBe(true);
});

it('shows only a non-sensitive warning for unavailable pool holdings in discreet mode', async () => {
  jest.mocked(product.list).mockResolvedValueOnce({
    ...list,
    positions: [{ id: poolId, shares: '9876' }],
  });
  render(true, true);
  mockEffects.forEach(effect => effect());
  await settle();

  const tree = render(true, true);
  expect(showsText(tree, /^market\.poolUnavailable$/)).toBe(true);
  expect(showsText(tree, /^market\.shares: ••••$/)).toBe(true);
  expect(showsText(tree, /9876/)).toBe(false);
  expect(
    tree.some(node => node.type === Text &&
      typeof node.props.children === 'string' && node.props.children.includes(poolId)),
  ).toBe(false);
});

it.each([
  { side: 'buy', counter: '2.0000000', limit: 'market.limitTotalPay', selling: usd, buying: native },
  { side: 'sell', counter: '2.0000000', limit: 'market.limitTotalReceive', selling: native, buying: usd },
  { side: 'sell', counter: '1.9999999', limit: 'market.requiredBuying', selling: native, buying: usd },
] as const)('shows the actual selling and buying assets, limit and exact approved quantity: $side/$limit', async item => {
  const editor = await openExistingOrder();
  prepare.mockResolvedValueOnce({
    ...review, kind: 'offer', operation: { type: item.side, selling: item.selling, buying: item.buying,
      amount: '3.0000000', price: { n: 2, d: 3 }, offerId: existingOffer.id },
    facts: [{ key: 'action', value: 'update' },
      { key: item.side === 'buy' ? 'requiredSelling' : 'requiredBuying', value: item.counter }],
  } satisfies MarketReview);
  press(button(editOrder(editor, 'amount', '3'), 'market.saveChanges'));
  await settle();
  const hero = nodes(render().find(node => node.props.testID === 'market-reviewed-order'));
  expect(hero.filter(node => node.type === TokenAssetIcon).map(node => node.props.asset)).toEqual(
    [item.selling, item.buying].map(asset => asset.kind === 'native' ? { ...asset, code: 'XLM' } : asset),
  );
  for (const text of ['market.update', '9 XLM', '1 XLM ≈ 0.333333333 usd', item.limit, '3 XLM', (item.counter === '2.0000000' ? '2' : '1.9999999') + ' usd',
    '1 XLM ≈ 0.666666667 usd']) {
    expect(hero.some(node => node.type === Text && node.props.children === text)).toBe(true);
  }
  expect(submit).not.toHaveBeenCalled();
});

it.each([
  [true, 'USD Coin', 'USD Coin (usd)'],
  [true, undefined, 'usd'],
  [false, 'USD Coin', 'usd'],
] as const)('shows token names in order details without replacing exact issuer (%s, %s)', async (enabled, cachedName, expected) => {
  const domain = jest.fn(() => 'issuer.example');
  const readName = jest.fn(() => cachedName);
  jest.spyOn(iconContext, 'useTokenIconContext').mockReturnValue({
    snapshot: { enabled, revision: 0, retryRevision: 0 },
    service: { available: true, getSnapshot: jest.fn(), subscribe: jest.fn(), setEnabled: jest.fn(),
      setReadable: jest.fn(), readIcon: jest.fn(), readDomain: domain, readName, rejectIcon: jest.fn(),
      loadIcon: jest.fn(), close: jest.fn() },
  });
  const detail = await openExistingOrder();
  const assetRows = detail.find(node => typeof node.type === 'function' && node.type.name === 'MarketOfferAssets')!;
  const renderAssets = assetRows.type as (props: Node['props']) => React.ReactNode;
  const shown = nodes(renderAssets(assetRows.props));
  expect(showsText(shown, /^XLM$/)).toBe(true);
  expect(shown.find(node => node.type === ReviewPublicValue)?.props).toMatchObject({
    value: usd.issuer, summaryLabel: expected,
  });
  if (enabled) expect(readName).toHaveBeenCalledWith(usd);
  else expect(readName).not.toHaveBeenCalled();
  expect(domain).not.toHaveBeenCalled();
});

it.each([false, true])('distinguishes an issued asset across orders sharing a ticker and domain (compact collision=%s)', async collision => {
  const first = { ...usd, issuer: 'GABC' + 'A'.repeat(48) + 'CDEF' };
  const second = { ...usd, issuer: (collision ? 'GABC' : 'GBCD') + 'B'.repeat(48) + 'CDEF' };
  const offers = [
    { ...existingOffer, id: '101', buying: first },
    { ...existingOffer, id: '102', buying: second },
    { ...existingOffer, id: '103', selling: second, buying: first },
    { ...existingOffer, id: '104', buying: { ...first, code: 'EUR' } },
  ];
  mockKind = 'orders';
  jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers });
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const tree = render();
  jest.spyOn(iconContext, 'useTokenIconContext').mockReturnValue({
    snapshot: { enabled: true, revision: 0, retryRevision: 0 },
    service: { available: true, getSnapshot: jest.fn(), subscribe: jest.fn(), setEnabled: jest.fn(),
      setReadable: jest.fn(), readIcon: jest.fn(), readDomain: () => 'shared.example', rejectIcon: jest.fn(),
      loadIcon: jest.fn(), close: jest.fn() },
  });
  for (const offer of offers) {
    const row = tree.find(node => node.key === offer.id && node.props.accessibilityRole === 'button')!;
    const visible = nodes(row).filter(node => typeof node.type === 'function' && node.type.name === 'MarketOfferIssuerSummary')
      .map(node => (node.type as (props: Node['props']) => Node)(node.props));
    const legs = (['selling', 'buying'] as const).flatMap(leg => {
      const asset = offer[leg];
      return asset.kind === 'credit' && asset.code === usd.code ? [{ leg, asset }] : [];
    });
    expect(visible).toHaveLength(legs.length);
    legs.forEach(({ leg, asset }, index) => {
      const prefix = 'market.' + leg + ': ' + asset.code;
      const abbreviated = compactReviewValue(asset.issuer);
      const expected = collision ? asset.issuer : abbreviated;
      expect(visible[index].props.children).toBe(prefix + ' · shared.example · ' + expected);
      expect(visible[index].props.numberOfLines).toBeUndefined();
      expect(row.props.accessibilityLabel).toContain(prefix + ' · ' + asset.issuer);
    });
    if (!legs.length) expect(row.props.accessibilityLabel).not.toContain('market.');
  }
});

it('labels native XLM separately from issued XLM when they appear in different orders', async () => {
  mockKind = 'orders';
  const issued = { ...usd, code: 'XLM' };
  jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers: [
    existingOffer, { ...existingOffer, id: '43', selling: issued },
  ] });
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const tree = render();
  const label = (key: string) => tree.find(node => node.key === key && node.props.accessibilityRole === 'button')!.props.accessibilityLabel;
  expect(label('42')).toContain('market.selling: XLM · assets.picker.native');
  expect(label('43')).toContain('market.selling: XLM · ' + issued.issuer);
});

it('shows both names and exact issuers when the order uses two assets with the same code', async () => {
  jest.spyOn(iconContext, 'useTokenIconContext').mockReturnValue({
    snapshot: { enabled: true, revision: 0, retryRevision: 0 },
    service: { available: true, getSnapshot: jest.fn(), subscribe: jest.fn(), setEnabled: jest.fn(),
      setReadable: jest.fn(), readIcon: jest.fn(), readDomain: () => 'same.example', readName: () => 'USD Coin',
      rejectIcon: jest.fn(), loadIcon: jest.fn(), close: jest.fn() },
  });
  const first = { ...usd, issuer: 'GABC' + 'A'.repeat(48) + 'CDEF' };
  const second = { ...usd, issuer: 'GABC' + 'B'.repeat(48) + 'CDEF' };
  mockKind = 'orders';
  jest.mocked(product.list).mockResolvedValueOnce({
    ...list, offers: [{ ...existingOffer, selling: first, buying: second }],
  });
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  press(render().find(node => node.key === existingOffer.id && node.props.accessibilityRole === 'button')!);
  const preview = nodes(render().find(node => node.props.testID === 'market-order-snapshot'));
  const assetRows = preview.find(node => typeof node.type === 'function' && node.type.name === 'MarketOfferAssets')!;
  const renderAssets = assetRows.type as (props: Node['props']) => React.ReactNode;
  const shown = nodes(renderAssets(assetRows.props));
  expect(shown.filter(node => node.type === Text && node.props.children === 'USD Coin (usd)')).toHaveLength(2);
  expect(shown.filter(node => node.type === ReviewPublicValue).map(node => [node.props.value, node.props.forceFull]))
    .toEqual([[first.issuer, true], [second.issuer, true]]);
});

it('keeps same-code, same-domain assets distinguishable on the order summary itself', async () => {
  const editor = await openExistingOrder();
  const assets = ['A', 'B'].map(fill => ({ ...usd, issuer: 'GABC' + fill.repeat(48) + 'CDEF' }));
  prepare.mockResolvedValueOnce({
    ...review, kind: 'offer', operation: { type: 'sell', selling: assets[0], buying: assets[1],
      amount: '3', price: { n: 1, d: 1 }, offerId: existingOffer.id }, facts: [{ key: 'action', value: 'update' }],
  } satisfies MarketReview);
  press(button(editOrder(editor, 'amount', '3'), 'market.saveChanges'));
  await settle();
  const hero = nodes(render().find(node => node.props.testID === 'market-reviewed-order'));
  const metadata = jest.spyOn(iconContext, 'useTokenIconContext').mockReturnValue({
    snapshot: { enabled: true, revision: 0, retryRevision: 0 },
    service: { available: true, getSnapshot: jest.fn(), subscribe: jest.fn(), setEnabled: jest.fn(),
      setReadable: jest.fn(), readIcon: jest.fn(), readDomain: () => 'same.example', rejectIcon: jest.fn(),
      loadIcon: jest.fn(), close: jest.fn() },
  });
  try {
    for (const asset of assets) {
      const identity = hero.find(node => node.props.asset === asset && node.type !== TokenAssetIcon)!;
      const value = (identity.type as (props: Node['props']) => Node)(identity.props);
      expect(value.type).toBe(ReviewPublicValue);
      expect(value.props).toMatchObject({ value: asset.issuer, forceFull: true, summaryLabel: asset.issuer });
    }
  } finally {
    metadata.mockRestore();
  }
});

it.each([false, true])('reviews the cancellation source and issuer without ambiguous abbreviations (collision=%s)', async collides => {
  mockKind = 'orders';
  const source = 'GABC' + 'A'.repeat(48) + 'CDEF';
  const issuer = (collides ? 'GABC' : 'GXYZ') + 'B'.repeat(48) + 'CDEF';
  const buying = { ...usd, issuer };
  const offer = { id: '123', seller: source, selling: native, buying, amount: '2', price: { n: 3, d: 1 } };
  jest.mocked(product.list).mockResolvedValueOnce({ ...list, offers: [offer] });
  const buyingFact = 'USD:' + issuer;
  prepare.mockResolvedValueOnce({
    ...review,
    source,
    kind: 'offer',
    operation: { type: 'sell', selling: native, buying, amount: '0', price: { n: 3, d: 1 }, offerId: offer.id },
    facts: [{ key: 'action', value: 'cancel' }, { key: 'buying', value: buyingFact }, { key: 'remainingSelling', value: '1.2500000' }],
  } as MarketReview);
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const row = render().find(node => node.key === offer.id && node.props.accessibilityRole === 'button')!;
  press(row);
  press(button(render(), 'market.cancelOffer'));
  await settle();
  expect(prepare).toHaveBeenCalledWith(account.id, expect.objectContaining({ action: 'cancel', offerId: offer.id }), expect.any(Function));
  const tree = render();
  const hero = nodes(tree.find(node => node.props.testID === 'market-reviewed-order'));
  expect(showsText(hero, /^market\.remainingSelling$/)).toBe(true);
  expect(showsText(hero, /^1\.25 XLM$/)).toBe(true);
  expect(showsText(hero, /^0 XLM$/)).toBe(false);
  const values = tree.filter(node => node.type === ReviewPublicValue);
  expect(values.find(node => node.props.value === source)?.props.forceFull).toBe(collides);
  expect(values.find(node => node.props.value === buyingFact)?.props.forceFull).toBe(collides);
  expect(compactReviewValue(source)).toBe('GABC...CDEF');
  expect(submit).not.toHaveBeenCalled();
});

it.each([false, true])('retires a changed cancellation review and requires explicit reload (biometric=%s)', async biometric => {
  product = { ...product, biometricOffered: () => biometric };
  const reviewed = { ...review, kind: 'offer', operation: {
    type: 'sell', selling: native, buying: usd, amount: '0', price: { n: 1, d: 3 }, offerId: existingOffer.id,
  }, facts: [{ key: 'action', value: 'cancel' }] } as MarketReview;
  prepare.mockResolvedValueOnce(reviewed);
  submit.mockRejectedValueOnce(new Error('offer_state_changed'));
  const order = await openExistingOrder();
  press(button(order, 'market.cancelOffer'));
  await settle();
  const screen = render();
  const approve = reviewAction(screen);
  if (biometric) press(approve);
  const pending = biometric ? undefined : authorize(screen);
  pending?.onConfirm();
  await settle();
  const stale = render();
  expect(reviewAction(stale)).toBeUndefined();
  expect(button(stale, 'market.cancelOffer').props.disabled).toBe(true);
  expect(button(stale, 'market.reloadOffer').props.disabled).toBe(false);
  press(approve);
  pending?.onConfirm();
  expect(submit).toHaveBeenCalledTimes(1);
});

it.each(['success', 'fallback', 'cancel'] as const)(
  'after a native order cancellation review, one confirmation starts exactly one strict attempt: %s',
  async outcome => {
    product = { ...product, biometricOffered: () => true };
    const shown = { ...review, kind: 'offer', operation: {
      type: 'sell', selling: native, buying: usd, amount: '0', price: { n: 1, d: 3 }, offerId: existingOffer.id,
    }, facts: [{ key: 'action', value: 'cancel' }] } as MarketReview;
    prepare.mockResolvedValueOnce(shown);
    if (outcome === 'cancel') submit.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'user-cancel' }));
    if (outcome === 'fallback') submit.mockResolvedValueOnce({ status: 'passphrase-required' });
    const order = await openExistingOrder();
    press(button(order, 'market.cancelOffer'));
    await settle();
    const screen = render();
    expect(prompt(screen).visible).toBe(false);
    expect(submit).not.toHaveBeenCalled();
    const approve = reviewAction(screen);
    press(approve); press(approve);
    await settle();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(shown, undefined, expect.any(Function), 'market.cancelOffer');
    if (outcome === 'fallback') {
      expect(prompt(render()).visible).toBe(true);
      expect(submit).toHaveBeenCalledTimes(1);
    } else {
      expect(render().some(n => n.type === PassphrasePrompt && n.props.visible)).toBe(false);
    }
  },
);

it.each(['inactive', 'background'] as const)(
  'preserves a confirmed biometric order only through transient inactivity: %s',
  async transition => {
    let signing = false;
    product = { ...product, biometricOffered: () => true, isBiometricSigning: () => signing };
    const order = await openExistingOrder();
    press(button(order, 'market.cancelOffer'));
    await settle();
    let complete!: (result: unknown) => void;
    submit.mockImplementationOnce(() => {
      signing = true;
      return new Promise(resolve => { complete = resolve; });
    });
    press(reviewAction(render()));
    expect(submit).toHaveBeenCalledTimes(1);
    const current = submit.mock.calls[0][2] as () => boolean;
    background?.('inactive');
    expect(current()).toBe(true);
    if (transition === 'background') background?.('background');
    background?.('active');
    expect(current()).toBe(transition !== 'background');
    signing = false;
    complete({ status: 'submitted', hash: 'original-hash' });
    await settle();
    const result = render().find(node => node.type === TransactionResult);
    expect(result?.props.details).toEqual(
      transition === 'background' ? undefined : [{ label: 'market.hash', value: 'original-hash' }],
    );
  },
);

it('suppresses the embedded pool title without hiding the liquidity rows', async () => {
  mockKind = 'pools';
  render(true, false, true);
  mockEffects.forEach(effect => effect());
  await settle();
  const tree = render(true, false, true);
  expect(tree.some(node => node.props.children === 'market.pools')).toBe(false);
  expect(tree.some(node => node.key === poolId && node.props.accessibilityRole === 'button')).toBe(true);
  for (const discreet of [false, true]) {
    expect(render(true, discreet, true).find(node => node.type === TokenAssetPair)?.props).toMatchObject({
      first: { ...native, code: 'XLM' }, second: usd, active: !discreet,
    });
  }
});
