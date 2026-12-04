import React from 'react';
import { AppState, Text, TextInput, type AppStateStatus } from 'react-native';
import { NativeButton } from '@ui/components/NativeButton';
import { PassphraseInput } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { compactReviewValue, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { TransactionResult } from '@ui/components/TransactionResult';
import type { Markets } from '@capabilities/markets/createMarkets';
import type { MarketReview, Offer } from '@capabilities/markets/types';
import { account, pool, poolId, native, usd } from '@platform/stellar/__tests__/marketFixtures';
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
  amount: '9',
  price: { n: 1, d: 3 },
};
const recover = jest.fn(async () => undefined);
let product: Markets;
let prepare: jest.Mock, submit: jest.Mock, clear: jest.Mock;
let background: ((state: AppStateStatus) => void) | undefined;
function render(canSign = true, discreet = false) {
  mockState = 0;
  mockRef = 0;
  mockEffects = [];
  const result = nodes(
    MarketsScreen({
      account,
      product,
      selectionRevision: mockSelectionRevision,
      captureSession: focus => {
        const revision = mockSelectionRevision;
        return () => focus() && revision === mockSelectionRevision;
      },
      kind: mockKind,
      active: true,
      canSign,
      discreet,
      invalidationRevision: 0,
      isCurrentAccount: () => true,
      onRecover: recover,
    }),
  );
  return result;
}
function button(tree: Node[], label: string) {
  return tree.find(node => node.type === NativeButton && node.props.label === label)!;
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
      node.type !== NativeButton &&
      (node.props.children as unknown[])?.length === 3,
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
  if (!row) throw new Error('missing-existing-order');
  press(row);
  return render();
}
function orderInput(tree: Node[], label: string) {
  const input = tree.find(node => node.type === TextInput && node.props.accessibilityLabel === label);
  if (!input) throw new Error('missing-order-input: ' + label);
  return input;
}
function showsText(tree: Node[], pattern: RegExp) {
  return tree.some(
    node => node.type === Text && typeof node.props.children === 'string' && pattern.test(node.props.children),
  );
}
function prompt(tree: Node[]) {
  const node = tree.find(node => node.type === PassphrasePrompt);
  if (!node) throw new Error('missing-review-prompt');
  return node.props as unknown as React.ComponentProps<typeof PassphrasePrompt>;
}
function authorize(tree: Node[]) {
  expect(prompt(tree).visible).toBe(false);
  const next = button(tree, 'passphrase.review.continue');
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
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({ poolId, mode: 'all', slippageBps: 50, close: false }),
      expect.any(Function),
    );
  });
  it('shows pool totals separately from the account share and its assets', async () => {
    const tree = await openPosition();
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
    ).toBe('1.2500000');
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
        shares: '1.2500000',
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

  it('keeps read-only withdrawal disabled', async () => {
    await openPosition();
    const tree = render(false);
    expect(button(tree, 'market.exit').props.disabled).toBe(true);
  });
  it('consumes the uncontrolled native field and submits only the exact reviewed object', async () => {
    const authorization = await openReview();
    expect(authorization.hasValue).toBe(true);
    authorization.onConfirm();
    await settle();
    expect(submit).toHaveBeenCalledWith(review, 'transient', expect.any(Function));
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('opens offer review without a password and cannot submit until the separate prompt confirms', async () => {
    mockKind = 'orders';
    const offerReview = {
      ...review,
      kind: 'offer',
      operation: { type: 'sell', selling: native, buying: usd, amount: '3', price: { n: 2, d: 1 }, offerId: '0' },
    } as MarketReview;
    prepare.mockResolvedValueOnce(offerReview);
    render();
    mockEffects.forEach(effect => effect());
    await settle();
    press(button(render(), 'market.create'));
    const detail = render();
    const amount = orderInput(detail, 'market.amount');
    const price = orderInput(detail, 'market.price');
    expect(amount.props.value).toBe('');
    expect(price.props.value).toBe('');
    (amount.props.onChangeText as (value: string) => void)('3');
    (price.props.onChangeText as (value: string) => void)('2');
    const createButtons = render().filter(node => node.type === NativeButton && node.props.label === 'market.create');
    press(createButtons[createButtons.length - 1]);
    await settle();
    expect(prepare).toHaveBeenCalledWith(account.id, expect.objectContaining({ kind: 'offer', action: 'create', amount: '3', price: '2' }), expect.any(Function));
    const authorization = authorize(render());
    authorization.onConfirm();
    await settle();
    expect(submit).toHaveBeenCalledWith(offerReview, 'transient', expect.any(Function));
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
    press(button(render(), 'passphrase.review.continue'));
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
    const detail = await openExistingOrder();
    expect(orderInput(detail, 'market.amount').props.value).toMatch(/^9(?:\.0+)?$/);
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
        amount: '9',
        price: { n: 1, d: 3 },
        offerId: existingOffer.id,
      },
    } satisfies MarketReview);

    press(button(detail, 'market.update'));
    await settle();
    expect(prepare).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({
        kind: 'offer',
        action: 'update',
        base: native,
        counter: usd,
        side: 'sell',
        amount: '9',
        price: '1/3',
        offerId: existingOffer.id,
        expectedOffer: existingOffer,
      }),
      expect.any(Function),
    );
    const reviewTree = render();
    expect(button(reviewTree, 'passphrase.review.continue')).toBeDefined();
    expect(prompt(reviewTree).visible).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });

  it('passes an explicit replacement limit price to review', async () => {
    const detail = await openExistingOrder();
    (orderInput(detail, 'market.price').props.onChangeText as (value: string) => void)('0.625');
    const updated = render();
    expect(showsText(updated, /^5\.6250* usd$/i)).toBe(true);
    press(button(updated, 'market.update'));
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
    press(button(render(), 'market.update'));
    await settle();

    const stale = render();
    expect(orderInput(stale, 'market.amount').props.value).toBe('12');
    expect(orderInput(stale, 'market.price').props.value).toBe('1/3');
    expect(button(stale, 'market.update').props.disabled).toBe(true);
    expect(showsText(stale, /^market\.editStale$/)).toBe(true);
    expect(product.readOwnedOffer).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();

    const fresh = { ...existingOffer, amount: '6', price: { n: 1, d: 2 } };
    jest.mocked(product.readOwnedOffer).mockResolvedValueOnce(fresh);
    press(button(stale, 'market.reloadOffer'));
    await settle();
    expect(product.readOwnedOffer).toHaveBeenCalledWith(account.id, existingOffer.id);
    const reloaded = render();
    expect(orderInput(reloaded, 'market.amount').props.value).toMatch(/^6(?:\.0+)?$/);
    expect(orderInput(reloaded, 'market.price').props.value).toBe('0.5');
    expect(button(reloaded, 'market.update').props.disabled).not.toBe(true);
    expect(prepare).toHaveBeenCalledTimes(1);
    press(button(reloaded, 'market.update'));
    await settle();
    expect(prepare).toHaveBeenLastCalledWith(
      account.id,
      expect.objectContaining({ action: 'update', expectedOffer: fresh, amount: '6', price: '0.5' }),
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(['close', 'selection'] as const)('ignores a queued reload after %s retires its editor', async change => {
    const detail = await openExistingOrder();
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(detail, 'market.update'));
    await settle();
    const stale = render();
    const reload = button(stale, 'market.reloadOffer');
    if (change === 'close') {
      press(button(stale, 'common.close'));
    } else {
      mockSelectionRevision += 1;
      render();
    }

    jest.mocked(product.readOwnedOffer).mockResolvedValueOnce(existingOffer);
    press(reload);
    await settle();

    expect(product.readOwnedOffer).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    if (change === 'close') expect(button(render(), 'market.update')).toBeUndefined();
  });

  it('does not reopen the editor when a reload result arrives after closing', async () => {
    const detail = await openExistingOrder();
    prepare.mockRejectedValueOnce(new Error('offer_state_changed'));
    press(button(detail, 'market.update'));
    await settle();
    let finishReload!: (offer: Offer) => void;
    jest.mocked(product.readOwnedOffer).mockReturnValueOnce(new Promise(resolve => {
      finishReload = resolve;
    }));
    const stale = render();
    press(button(stale, 'market.reloadOffer'));
    expect(product.readOwnedOffer).toHaveBeenCalledTimes(1);
    press(button(render(), 'common.close'));
    finishReload(existingOffer);
    await settle();

    expect(button(render(), 'market.update')).toBeUndefined();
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
      },
      expect.any(Function),
    );
    expect(submit).not.toHaveBeenCalled();
  });
});

it('hides pool holdings and issuer in Home discreet mode but leaves intentional pool details unchanged', async () => {
  render(true, true);
  mockEffects.forEach(effect => effect());
  await settle();
  const list = render(true, true);
  const shares = list.find(node => node.props.accessibilityLabel === 'home.privacy.balanceHidden')!;
  expect(shares.props.children).toBe('market.shares: ••••');
  expect(list.some(node => typeof node.props.children === 'string' && node.props.children.includes(usd.issuer))).toBe(false);
  expect(list.some(node => node.props.children === '10 / 20')).toBe(false);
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
    facts: [{ key: 'action', value: 'cancel' }, { key: 'buying', value: buyingFact }],
  } as MarketReview);
  render();
  mockEffects.forEach(effect => effect());
  await settle();
  const row = render().find(node => node.key === offer.id && node.props.accessibilityRole === 'button')!;
  press(row);
  press(button(render(), 'market.cancelOffer'));
  await settle();
  expect(prepare).toHaveBeenCalledWith(account.id, expect.objectContaining({ action: 'cancel', offerId: offer.id }), expect.any(Function));
  const values = render().filter(node => node.type === ReviewPublicValue);
  expect(values.find(node => node.props.value === source)?.props.forceFull).toBe(collides);
  expect(values.find(node => node.props.value === buyingFact)?.props.forceFull).toBe(collides);
  expect(compactReviewValue(source)).toBe('GABC...CDEF');
  expect(submit).not.toHaveBeenCalled();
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
    const approve = button(screen, 'passphrase.review.continue');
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
    press(button(render(), 'passphrase.review.continue'));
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
