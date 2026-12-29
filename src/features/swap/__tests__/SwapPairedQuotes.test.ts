import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { AppSwitch } from '@ui/components/AppSwitch';
import { createLocalization } from '../../../locale/localization';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { ActivityRow } from '../../activity/ActivityScreen';
import { OperationDetailsScreen } from '../../activity/OperationDetailsScreen';
import type { ActivityLocalSwap } from '../../activity/activityLocalSwap';
import { BottomSheet } from '@ui/components';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { PassphrasePrompt } from '../../../ui/components/PassphrasePrompt/PassphrasePrompt';
import React from 'react';
import { FlatList, Modal, Pressable, Text, TextInput } from 'react-native';
import { listSwapHistory, reconcileSwapPending, submitSwapReview } from '../swapSubmissionProductFlow';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import type { AccountRecord } from '@capabilities/account/types';
import { loadHistoryPage } from '@capabilities/history/loadHistoryPage';
import type { HistoryPage, HistoryPathPaymentEntry } from '@capabilities/history/types';
import type { PathPaymentQuote, PreparedPathPaymentReview } from '@capabilities/path-payment/types';
import type { StellarPaymentAsset } from '@capabilities/stellar/types';
import { NativeButton } from '@ui/components/NativeButton';
import { AssetPicker } from '../../assets/AssetPicker';
import { SwapAmountInput } from '../SwapAmountInput';
import { SwapQuoteDetails, SwapQuoteLine } from '../SwapQuoteDetails';
import { type SwapPassphraseInputHandle } from '../SwapPassphraseInput';
import { SwapPreviewScreen } from '../SwapPreviewScreen';
import {
  loadSwapPreviewAssets,
  loadSwapSourceSpendable,
  prepareSwapPreviewReview,
  requestSwapPreviewQuotes,
} from '../swapPreviewProductFlow';

const mockT = (key: string) => key;
let mockFormatNumber = createLocalization('en').formatNumber;
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
let mockSlots: Slot[] = [];
let mockCursor = 0;
let mockEffects: Array<() => void> = [];
const mockSame = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
  a?.length === b.length && a.every((value, i) => Object.is(value, b[i]));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const i = mockCursor++;
    if (!mockSlots[i]) mockSlots[i] = { value: typeof initial === 'function' ? initial() : initial };
    return [
      mockSlots[i].value,
      (value: unknown) => {
        mockSlots[i].value = typeof value === 'function' ? value(mockSlots[i].value) : value;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const i = mockCursor++;
    if (!mockSlots[i]) mockSlots[i] = { value: { current: initial } };
    return mockSlots[i].value;
  },
  useCallback: (fn: unknown, deps: readonly unknown[]) => {
    const i = mockCursor++;
    if (!mockSame(mockSlots[i]?.deps, deps)) mockSlots[i] = { value: fn, deps };
    return mockSlots[i].value;
  },
  useEffect: (effect: () => (() => void) | undefined, deps: readonly unknown[]) => {
    const i = mockCursor++;
    if (mockSame(mockSlots[i]?.deps, deps)) return;
    const previous = mockSlots[i]?.cleanup;
    mockSlots[i] = { deps };
    mockEffects.push(() => {
      previous?.();
      mockSlots[i].cleanup = effect();
    });
  },
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: mockT, formatNumber: mockFormatNumber }) }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../swapPreviewProductFlow', () => ({
  loadSwapPreviewAssets: jest.fn(),
  loadSwapSourceSpendable: jest.fn(),
  requestSwapPreviewQuotes: jest.fn(),
  prepareSwapPreviewReview: jest.fn(),
}));
jest.mock('../swapSubmissionProductFlow', () => ({
  listSwapHistory: jest.fn(() => []),
  reconcileSwapPending: jest.fn(),
  submitSwapReview: jest.fn(),
}));
jest.mock('@capabilities/history/loadHistoryPage', () => ({ loadHistoryPage: jest.fn() }));
const load = jest.mocked(loadSwapPreviewAssets);
const spendable = jest.mocked(loadSwapSourceSpendable);
const request = jest.mocked(requestSwapPreviewQuotes);
const prepare = jest.mocked(prepareSwapPreviewReview);
const account = {
  id: 'a',
  address: 'GA',
  networkId: 'stellar-testnet',
  identityKind: 'classic',
  hidden: false,
  label: 'A',
} as AccountRecord;
const pendingSwap: PendingSubmissionRecord = {
  id: 'pending',
  networkId: account.networkId,
  accountId: account.id,
  sourceAddress: account.address,
  transactionHash: 'exact-original-hash',
  intentKind: 'path-payment',
  intentKey: 'original-intent',
  state: 'uncertain',
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const assets: Awaited<ReturnType<typeof loadSwapPreviewAssets>> = [
  { kind: 'native', balance: '10' },
  { kind: 'credit', code: 'usd', issuer: 'GISSUER', balance: '20' },
  { kind: 'credit', code: 'EUR', issuer: 'GOTHER', balance: '0' },
];
function quote(source = '2.0000000', destination = '3.0000000'): PathPaymentQuote {
  return {
    request: { sourceAsset: assets[0], destinationAsset: assets[1] },
    sourceAmount: source,
    destinationAmount: destination,
    path: [],
    expiresAtUnixMs: 2_000_000_000_000,
  } as unknown as PathPaymentQuote;
}
function result(best = quote()) {
  return { quotes: [best], best };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}
type NodeProps = {
  selectedAsset?: React.ComponentProps<typeof AssetPicker>['selectedAsset'];
  children?: React.ReactNode;
  testID?: string;
  label?: string;
  accessibilityLabel?: string;
  entry?: import('@capabilities/history/types').HistoryEntry;
  localSwap?: ActivityLocalSwap;
  onOpen?: () => void;
  data?: readonly import('@capabilities/history/types').HistoryEntry[];
  renderItem?: (info: { item: import('@capabilities/history/types').HistoryEntry; index: number }) => React.ReactNode;
  ListHeaderComponent?: React.ReactNode;
  value?: string | boolean;
  disabled?: boolean;
  onChangeAmount?: (value: string) => void;
  onPress?: () => void;
  onValueChange?: (value: boolean) => void;
  selected?: boolean;
  asset?: StellarPaymentAsset;
  style?: unknown;
};
function find(
  root: React.ReactNode,
  predicate: (node: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps> | undefined {
  if (!React.isValidElement<NodeProps>(root)) return undefined;
  if (predicate(root)) return root;
  if (root.type === FlatList) {
    return find(root.props.ListHeaderComponent, predicate) ??
      root.props.data?.map((item, index) => find(root.props.renderItem?.({ item, index }), predicate)).find(Boolean);
  }
  let found: React.ReactElement<NodeProps> | undefined;
  React.Children.forEach(root.props.children, child => {
    found ??= find(child, predicate);
  });
  return found;
}
function quoteRefresh(root: React.ReactNode) {
  const header = find(root, node => node.type === CenteredPageHeader);
  const sheet = find(root, node => node.type === TransactionReviewSheet);
  const actions = React.isValidElement<React.ComponentProps<typeof TransactionReviewSheet>>(sheet)
    ? sheet.props.headerActions
    : React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header) ? header.props.actions : undefined;
  const refresh = actions?.find(item => item.label === 'swap.preview.requote');
  if (!refresh) throw new Error('missing quote refresh in header');
  return refresh;
}
function button(root: React.ReactNode, label: string) {
  if (label === 'common.back') {
    const header = find(root, node => node.type === CenteredPageHeader);
    if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header) || !header.props.onBack)
      throw new Error('missing-button:' + label);
    return React.createElement(NativeButton, {
      label,
      onPress: header.props.onBack,
      disabled: header.props.backDisabled,
    }) as React.ReactElement<NodeProps>;
  }
  const found = find(
    root,
    node => (node.type === NativeButton || node.type === NativeIconButton) && node.props.label === label,
  );
  if (!found) throw new Error('missing-button:' + label);
  return found;
}
function input(root: React.ReactNode, side: 'pay' | 'receive') {
  const found = find(
    root,
    node => node.type === SwapAmountInput && node.props.accessibilityLabel === `swap.form.${side}Amount`,
  );
  if (!found) throw new Error('missing-input:' + side);
  return found;
}
function multiPathSwitch(root: React.ReactNode) {
  const found = find(root, node => node.type === AppSwitch && node.props.accessibilityLabel === 'swap.form.multiPath');
  if (!found) throw new Error('missing-multi-path-switch');
  return found;
}
function setup(
  initialSourceAsset?: StellarPaymentAsset,
  historyOnly = false,
  dependencies: React.ComponentProps<typeof SwapPreviewScreen>['dependencies'] = {} as never,
) {
  let session = 0;
  const props: React.ComponentProps<typeof SwapPreviewScreen> = {
    account,
    initialSourceAsset,
    historyOnly,
    active: true,
    foreground: true,
    selectedAccountId: account.id,
    dependencies,
    execution: {} as never,
    captureSession: () => {
      const current = session;
      return () => current === session;
    },
    onDone: jest.fn(),
    copyPublicText: jest.fn(),
    openExternalUrl: jest.fn(),
  };
  const draw = (changes: Partial<typeof props> = {}) => {
    Object.assign(props, changes);
    mockCursor = 0;
    const root = SwapPreviewScreen(props);
    const effects = mockEffects;
    mockEffects = [];
    effects.forEach(effect => effect());
    return root;
  };
  const mount = async () => {
    draw();
    await settle();
    return draw();
  };
  const dispose = () => mockSlots.forEach(slot => slot.cleanup?.());
  return {
    props,
    draw,
    mount,
    dispose,
    expire: () => {
      session++;
    },
  };
}
beforeEach(() => {
  mockFormatNumber = createLocalization('en').formatNumber;
  jest.useFakeTimers();
  mockSlots = [];
  mockCursor = 0;
  mockEffects = [];
  load.mockReset().mockResolvedValue(assets);
  jest.mocked(loadHistoryPage).mockReset();
  spendable.mockReset().mockResolvedValue('10.0000000');
  request.mockReset().mockResolvedValue(result());
  prepare.mockReset();
  jest.mocked(submitSwapReview).mockReset();
  jest.mocked(listSwapHistory).mockReset().mockReturnValue([]);
  jest.mocked(reconcileSwapPending).mockReset().mockResolvedValue({ pending: [], checked: [] });
});
afterEach(() => {
  mockSlots.forEach(slot => slot.cleanup?.());
  jest.useRealTimers();
});

it.each([false, true])('prefers native XLM among unselected Swap assets (explicit pay asset=%s)', async explicit => {
  load.mockResolvedValueOnce([assets[1], assets[2], assets[0]]);
  const root = await setup(explicit ? assets[1] : undefined).mount();
  const selected = (side: 'source' | 'destination') => {
    const picker = find(root, node => node.type === AssetPicker && node.props.label === `swap.preview.${side}`);
    return (picker?.props as React.ComponentProps<typeof AssetPicker> | undefined)?.selectedAsset;
  };
  expect(selected('source')).toMatchObject(explicit ? { kind: 'credit', code: 'usd' } : { kind: 'native' });
  expect(selected('destination')).toMatchObject(explicit ? { kind: 'credit', code: 'EUR' } : { kind: 'credit', code: 'usd' });
});

it('keeps the explicit pay asset, prefers an available starred receive asset and does not reset the draft on rerender', async () => {
  const h = setup(assets[1]);
  const reader = jest.fn(() => ['EUR:GOTHER']);
  Object.assign(h.props, { readFavoriteAssetKeys: reader });
  let tree = await h.mount();
  const selected = (side: string) =>
    find(tree, node => node.type === AssetPicker && node.props.label === 'swap.preview.' + side)?.props.selectedAsset;
  expect(selected('source')).toMatchObject({ code: 'usd', issuer: 'GISSUER' });
  expect(selected('destination')).toMatchObject({ code: 'EUR', issuer: 'GOTHER' });
  input(tree, 'pay').props.onChangeAmount?.('2');
  tree = h.draw({ readFavoriteAssetKeys: () => ['XLM'] });
  expect(input(tree, 'pay').props.value).toBe('2');
  expect(selected('destination')).toMatchObject({ code: 'EUR', issuer: 'GOTHER' });
  expect(reader).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledTimes(1);
});

it('does not preselect a blocked testnet USDC even if it is both official and starred', async () => {
  const unavailable = { kind: 'credit', code: 'USDC', issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    balance: '0', defaultReceiveUnavailable: true } as const;
  load.mockResolvedValueOnce([unavailable, assets[0]]);
  const h = setup();
  Object.assign(h.props, { readFavoriteAssetKeys: () => ['USDC:' + unavailable.issuer] });
  const tree = await h.mount();
  const selected = find(tree, node => node.type === AssetPicker && node.props.label === 'swap.preview.destination');
  expect(selected).toBeDefined();
  expect(selected?.props.selectedAsset).toBeUndefined();
  expect(find(tree, node => node.props.label === 'swap.form.switchAssets')?.props.disabled).toBe(true);
  input(tree, 'pay').props.onChangeAmount?.('1');
  const blocked = h.draw();
  expect(button(blocked, 'swap.preview.review').props.disabled).toBe(true);
  jest.advanceTimersByTime(500);
  await settle();
  expect(request).not.toHaveBeenCalled();
});

it('debounces rapid Pay edits into one exact strict-send request and projects Receive', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('1');
  root = h.draw();
  jest.advanceTimersByTime(300);
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(499);
  expect(request).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  await settle();
  root = h.draw();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][2]).toEqual({
    mode: 'strict_send',
    fixedAmount: '2',
    sourceAsset: assets[0],
    destinationAsset: assets[1],
  });
  expect(input(root, 'pay').props.value).toBe('2');
  expect(input(root, 'receive').props.value).toBe('3');
});
it('editing Receive fixes that amount and invalidates the old derived Pay value', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  input(root, 'receive').props.onChangeAmount?.('8');
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('');
  expect(input(root, 'receive').props.value).toBe('8');
  request.mockResolvedValueOnce(result(quote('6.0000000', '8.0000000')));
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(request.mock.calls[1][2]).toMatchObject({ mode: 'strict_receive', fixedAmount: '8' });
  expect(input(root, 'pay').props.value).toBe('6');
  expect(input(root, 'receive').props.value).toBe('8');
});
it('automatic quote uses the debounce and a failure does not create a retry loop', async () => {
  const h = setup();
  let root = await h.mount();
  request.mockRejectedValueOnce(new Error('route_unavailable'));
  input(root, 'pay').props.onChangeAmount?.('2');
  root = h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  jest.advanceTimersByTime(10_000);
  await settle();
  h.draw();
  expect(request).toHaveBeenCalledTimes(1);
  quoteRefresh(root).onPress?.();
  await settle();
  h.draw();
  expect(request).toHaveBeenCalledTimes(2);
});
it('keeps edits usable during a read and ignores obsolete completion without unlocking a newer request', async () => {
  const first = deferred<ReturnType<typeof result>>();
  const second = deferred<ReturnType<typeof result>>();
  request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  root = h.draw();
  expect(input(root, 'pay').props.disabled).toBe(false);
  input(root, 'pay').props.onChangeAmount?.('4');
  h.draw();
  jest.advanceTimersByTime(500);
  first.resolve(result(quote('2', '99')));
  await settle();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('');
  expect(button(root, 'swap.preview.review').props).toMatchObject({ disabled: true, loading: true });
  second.resolve(result(quote('4', '7')));
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('4');
  expect(input(root, 'receive').props.value).toBe('7');
});
it('discards late quotes when switching to direct routes and allows switching back after no match', async () => {
  const previous = deferred<ReturnType<typeof result>>();
  const direct = deferred<ReturnType<typeof result>>();
  request.mockReturnValueOnce(previous.promise).mockReturnValueOnce(direct.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'receive').props.onChangeAmount?.('3');
  h.draw();
  jest.advanceTimersByTime(500);
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  expect(multiPathSwitch(root).props.value).toBe(true);
  expect(multiPathSwitch(root).props.disabled).toBe(false);
  multiPathSwitch(root).props.onValueChange?.(false);
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('3');

  jest.advanceTimersByTime(500);
  expect(request.mock.calls[0][2]).not.toHaveProperty('directOnly');
  expect(request.mock.calls[0][3]()).toBe(false);
  expect(request.mock.calls[1][2]).toMatchObject({
    mode: 'strict_receive',
    fixedAmount: '3',
    sourceAsset: assets[0],
    destinationAsset: assets[1],
    directOnly: true,
  });
  previous.resolve(result(quote('0.01', '3')));
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('');
  expect(button(root, 'swap.preview.review').props).toMatchObject({ disabled: true, loading: true });

  direct.reject(new Error('swap-direct-route-unavailable'));
  await settle();
  root = h.draw();
  expect(find(root, node => node.type === Text && node.props.children === 'swap.error.directRoutes')).toBeDefined();
  expect(find(root, node => node.props.label === 'swap.preview.rate')).toBeUndefined();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(true);
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  multiPathSwitch(root).props.onValueChange?.(true);
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(request.mock.calls[2][2]).not.toHaveProperty('directOnly');
  expect(input(root, 'pay').props.value).toBe('2');
  expect(input(root, 'receive').props.value).toBe('3');
});

it('keeps the lower settings entry after a quote is unavailable without showing a quote', async () => {
  request.mockRejectedValueOnce(new Error('quote_unavailable'));
  const h = setup();
  const form = await h.mount();
  input(form, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  const unavailable = h.draw();
  expect(input(unavailable, 'pay').props.value).toBe('2');
  expect(find(unavailable, node => node.props.label === 'swap.preview.rate')).toBeUndefined();
  button(unavailable, 'swap.settings.open').props.onPress?.();
  const settings = h.draw();
  expect(multiPathSwitch(settings).props.disabled).toBe(false);
  expect(find(settings, node => node.type === BottomSheet)).toBeDefined();
  expect(prepare).not.toHaveBeenCalled();
});

it('invalidates the displayed route and its queued Review callback when toggled', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const queuedReview = button(root, 'swap.preview.review').props.onPress;
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  multiPathSwitch(root).props.onValueChange?.(false);
  queuedReview?.();
  await settle();
  root = h.draw();
  expect(prepare).not.toHaveBeenCalled();
  expect(input(root, 'receive').props.value).toBe('');
  expect(input(root, 'pay').props.value).toBe('2');
});

it.each(['0', '-5', '1.23456789', '922337203685.4775808'])('never quotes invalid input %s', async value => {
  const h = setup();
  const root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.(value);
  h.draw();
  jest.advanceTimersByTime(1000);
  expect(request).not.toHaveBeenCalled();
});
it('switches assets while clearing the economic amount and quote', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.form.switchAssets').props.onPress?.();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('');
  expect(input(root, 'receive').props.value).toBe('');
  input(root, 'pay').props.onChangeAmount?.('4');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request.mock.calls[1][2]).toEqual({
    mode: 'strict_send',
    fixedAmount: '4',
    sourceAsset: assets[1],
    destinationAsset: assets[0],
  });
});
it('cancels backgrounded reads, refreshes on return and blocks late background results', async () => {
  const first = deferred<ReturnType<typeof result>>();
  request.mockReturnValueOnce(first.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  h.draw({ foreground: false });
  first.resolve(result(quote('2', '99')));
  await settle();
  h.draw();
  jest.advanceTimersByTime(2000);
  expect(request).toHaveBeenCalledTimes(1);
  root = h.draw({ foreground: true });
  expect(input(root, 'receive').props.value).toBe('');
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(request).toHaveBeenCalledTimes(2);
  expect(input(root, 'receive').props.value).toBe('3');
});
it('clears debounce on close and on route/account lifetime disposal', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  root = h.draw();
  button(root, 'common.back').props.onPress?.();
  jest.advanceTimersByTime(500);
  expect(request).not.toHaveBeenCalled();
  input(root, 'pay').props.onChangeAmount?.('3');
  h.draw();
  h.expire();
  h.dispose();
  jest.advanceTimersByTime(500);
  expect(request).not.toHaveBeenCalled();
});
it('prepares only the explicitly selected quote and disables paired editing during preparation', async () => {
  const selected = quote('2', '3');
  request.mockResolvedValueOnce({ quotes: [selected], best: selected });
  const pending = deferred<PreparedPathPaymentReview>();
  prepare.mockReturnValueOnce(pending.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.preview.review').props.onPress?.();
  root = h.draw();
  expect(prepare).toHaveBeenCalledWith(h.props.dependencies, account, selected, 50, expect.any(Function));
  expect(input(root, 'pay').props.disabled).toBe(true);
  expect(input(root, 'receive').props.disabled).toBe(true);
});

it('blocks a quote that is already expired before the user requests Review', async () => {
  const stale = { ...quote('2', '3'), expiresAtUnixMs: Date.now() - 1 };
  request.mockResolvedValueOnce({ quotes: [stale], best: stale });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();

  expect(button(root, 'swap.preview.review').props.disabled).toBe(true);
  button(root, 'swap.preview.review').props.onPress?.();
  await settle();
  expect(prepare).not.toHaveBeenCalled();
  const retry = quoteRefresh(h.draw());
  expect(retry.disabled).toBe(false);
  const fresh = quote('2', '3');
  request.mockResolvedValueOnce({ quotes: [fresh], best: fresh });
  retry.onPress?.();
  await settle();
  root = h.draw();
  expect(find(root, node => node.type === Text && node.props.children === 'swap.error.expired')).toBeUndefined();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(false);
  h.dispose();
});

it('expires an open quote while the screen remains foregrounded and requires Requote', async () => {
  const soon = { ...quote('2', '3'), expiresAtUnixMs: Date.now() + 800 };
  request.mockResolvedValueOnce({ quotes: [soon], best: soon });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(false);
  // The mounted quote screen must arm its own expiry-triggered rerender.
  expect(jest.getTimerCount()).toBeGreaterThan(0);
  const queuedReview = button(root, 'swap.preview.review').props.onPress;

  jest.advanceTimersByTime(300);
  await settle();
  root = h.draw();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(true);
  // A previously queued callback must also recheck expiry at invocation time.
  queuedReview?.();
  expect(prepare).not.toHaveBeenCalled();
  expect(quoteRefresh(root).disabled).toBe(false);
  h.dispose();
});

it('disposes the earlier quote expiry timer after choosing a fresh route', async () => {
  const oldRoute = { ...quote('2', '3'), expiresAtUnixMs: Date.now() + 800 };
  const freshRoute = { ...quote('2', '4'), expiresAtUnixMs: Date.now() + 1800 };
  request.mockResolvedValueOnce({ quotes: [oldRoute, freshRoute], best: oldRoute });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const newer = find(root, node => node.type === Pressable && node.key === '1');
  newer?.props.onPress?.();
  root = h.draw();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(false);

  jest.advanceTimersByTime(300);
  await settle();
  root = h.draw();
  expect(button(root, 'swap.preview.review').props.disabled).toBe(false);
  expect(input(root, 'receive').props.value).toBe('4');
  h.dispose();
});

it('manual Requote after an existing quote does not leave a second automatic request armed', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const retry = deferred<ReturnType<typeof result>>();
  request.mockReturnValueOnce(retry.promise);
  quoteRefresh(root).onPress?.();
  h.draw();
  retry.reject(new Error('offline'));
  await settle();
  h.draw();
  jest.advanceTimersByTime(2000);
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
});

it('keeps empty, invalid and cleared drafts free of quote fields and settings', async () => {
  const h = setup();
  let root = await h.mount();
  const settings = (tree: React.ReactNode) => find(tree, node => node.props.label === 'swap.settings.open');
  expect(settings(root)).toBeUndefined();
  expect(find(root, node => node.props.label === 'swap.preview.rate')).toBeUndefined();
  expect(find(root, node => node.props.label === 'swap.preview.slippagePercent')).toBeUndefined();
  expect(find(root, node => node.props.label === 'swap.preview.estimatedFee')).toBeUndefined();

  input(root, 'pay').props.onChangeAmount?.('0');
  root = h.draw();
  expect(settings(root)).toBeUndefined();
  expect(find(root, node => node.type === BottomSheet)).toBeUndefined();

  input(root, 'pay').props.onChangeAmount?.('2');
  root = h.draw();
  const order: string[] = [];
  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(node)) return;
    if (node.type === SwapAmountInput && node.props.accessibilityLabel) order.push(node.props.accessibilityLabel);
    if (node.props.label === 'swap.settings.open') order.push(node.props.label);
    React.Children.forEach(node.props.children, visit);
  };
  visit(root);
  expect(order).toEqual(['swap.form.payAmount', 'swap.form.receiveAmount', 'swap.settings.open']);
  const staleOpen = button(root, 'swap.settings.open').props.onPress;
  input(root, 'pay').props.onChangeAmount?.('');
  staleOpen?.();
  root = h.draw();
  expect(settings(root)).toBeUndefined();
  expect(find(root, node => node.type === BottomSheet)).toBeUndefined();
  expect(prepare).not.toHaveBeenCalled();
});

it('shows settings only below a valid pair while retaining live quote details and a single footer action', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(find(root, node => node.props.label === 'swap.preview.rate')).toBeDefined();
  const footer = find(root, node => node.props.testID === 'swap-primary-footer');
  expect(footer).toBeDefined();
  expect(find(footer, node => node.props.label === 'swap.preview.review')).toBeDefined();
  expect(find(footer, node => node.props.label === 'swap.preview.requote')).toBeUndefined();
  expect(find(footer, node => node.props.label === 'common.back')).toBeUndefined();
  expect(quoteRefresh(root)).toBeDefined();
  expect(JSON.stringify(root)).not.toContain('swap.preview.account');
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  expect(find(root, node => node.props.accessibilityLabel === 'swap.settings.customSlippage')).toBeDefined();
  expect(multiPathSwitch(root).props.value).toBe(true);
});

it('shares the quote card and header refresh action without confusing estimated and reviewed values', async () => {
  const current = { ...quote('2', '3'), expiresAtUnixMs: Date.now() + 5_000 };
  request.mockResolvedValueOnce(result(current));
  spendable.mockImplementation(async (_deps, _account, _asset, _isCurrent, onEstimate) => {
    onEstimate?.(250);
    return '10';
  });
  prepare.mockResolvedValueOnce({
    source: account.address,
    destination: account.address,
    networkId: account.networkId,
    transactionXdrBase64: 'original-xdr',
    sourceAsset: assets[0],
    destinationAsset: assets[1],
    quotedSourceAmount: '2',
    quotedDestinationAmount: '3',
    path: [],
    mode: 'strict_send',
    sendAmount: '2',
    quote: current,
    destinationMinimum: '2.9',
    slippageBps: 100,
    fee: '100',
    expiresAtUnixSeconds: 2_000_000_000,
  });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const card = (tree: React.ReactNode) => find(tree, node => node.type === SwapQuoteDetails);
  const field = (tree: React.ReactNode, name: string) =>
    find(card(tree), node => node.type === SwapQuoteLine && node.props.label === name)?.props.value;
  expect(card(root)).toBeDefined();
  expect(field(root, 'swap.preview.rate')).toBe('1 XLM ≈ 1.5 usd');
  expect(field(root, 'swap.preview.estimatedFee')).toBe('0.000025 XLM');
  expect(field(root, 'swap.preview.fee')).toBeUndefined();
  const firstRefresh = quoteRefresh(root);
  expect(firstRefresh.icon).toBeDefined();
  button(root, 'swap.preview.review').props.onPress?.();
  await settle();
  root = h.draw();
  expect(card(root)).toBeDefined();
  expect(field(root, 'swap.preview.rate')).toBe('1 XLM ≈ 1.5 usd');
  expect(field(root, 'swap.preview.minReceive')).toBe('2.9 usd');
  expect(field(root, 'swap.preview.fee')).toBe('0.00001 XLM');
  expect(field(root, 'swap.preview.estimatedFee')).toBeUndefined();
  expect(field(root, 'swap.preview.expires')).toBe(new Date(current.expiresAtUnixMs).toLocaleString());
  expect(find(root, node => node.props.label === 'review.network')?.props.value).toBe('Testnet');
  expect(find(root, node => node.props.label === 'swap.preview.path')).toBeDefined();
  const reviewRefresh = quoteRefresh(root);
  expect(reviewRefresh.icon).toBe('refresh');
  expect(find(root, node => node.type === Text && node.props.children === 'swap.execution.authorizationNotice'))
    .toBeUndefined();
  firstRefresh.onPress?.();
  expect(request).toHaveBeenCalledTimes(1);
  button(root, 'swap.preview.confirm').props.onPress?.();
  root = h.draw();
  expect(find(root, node => node.props.label === 'swap.preview.requote')).toBeUndefined();
  expect(submitSwapReview).not.toHaveBeenCalled();
  jest.advanceTimersByTime(current.expiresAtUnixMs - Date.now());
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('2');
  expect(find(root, node => node.type === Text && node.props.children === 'swap.error.expired')).toBeDefined();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  expect(button(h.draw(), 'swap.preview.review')).toBeDefined();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('projects an alternate route and prepares that exact selected quote', async () => {
  const best = quote('2', '3');
  const alternate = quote('2', '4');
  request.mockResolvedValueOnce({ quotes: [best, alternate], best });
  prepare.mockReturnValueOnce(new Promise(() => undefined));
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const row = find(root, node => node.type === Pressable && node.key === '1');
  expect(row).toBeDefined();
  row?.props.onPress?.();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('2');
  expect(input(root, 'receive').props.value).toBe('4');
  button(root, 'swap.preview.review').props.onPress?.();
  expect(prepare.mock.calls[0][2]).toBe(alternate);
});

it.each([
  ['en', '1,200 → 0.0000001'],
  ['de', '1.200 → 0,0000001'],
])('presents and announces identical route amounts in the device number locale (%s)', async (numberLocale, amounts) => {
  mockFormatNumber = createLocalization('en', numberLocale).formatNumber;
  const route = quote('1200.0000000', '0.0000001');
  request.mockResolvedValueOnce({ quotes: [route], best: route });
  spendable.mockResolvedValue('2000');
  prepare.mockReturnValueOnce(new Promise(() => undefined));
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('1200');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const row = find(root, node => node.type === Pressable && node.key === '0');
  const visible = find(row, node => node.type === Text && React.Children.toArray(node.props.children).join('') === amounts);
  expect(visible).toBeDefined();
  expect(row?.props.accessibilityLabel).toBe(amounts + '. swap.preview.path: XLM → usd · GISSUER');
  row?.props.onPress?.();
  root = h.draw();
  button(root, 'swap.preview.review').props.onPress?.();
  expect(prepare.mock.calls[0][2]).toBe(route);
  expect(route.sourceAmount).toBe('1200.0000000');
  expect(route.destinationAmount).toBe('0.0000001');
});

it('distinguishes equal-value route options before selection, including abbreviated issuer collisions', async () => {
  const first = 'GABC' + 'A'.repeat(48) + 'DEFG';
  const second = 'GABC' + 'B'.repeat(48) + 'DEFG';
  const third = 'GXYZ' + 'C'.repeat(48) + 'ZYXW';
  const candidate = (issuer: string) => ({
    ...quote('2', '3'), path: [{ kind: 'credit' as const, code: 'EUR', issuer }],
  });
  const best = candidate(first);
  const alternate = candidate(second);
  const distinct = candidate(third);
  request.mockResolvedValueOnce({ best, quotes: [best, alternate, distinct] });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  [first, second, 'GXYZ...ZYXW'].forEach((issuer, index) => {
    const row = find(root, node => node.type === Pressable && node.key === String(index));
    expect(find(row, node => node.type === Text &&
      React.Children.toArray(node.props.children).join('').endsWith(`XLM → EUR · ${issuer} → usd`))).toBeDefined();
    expect(row?.props.accessibilityLabel).toContain([first, second, third][index]);
  });
  expect(prepare).not.toHaveBeenCalled();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('invalidates the old pair on explicit asset selection and preserves issuer/code identity', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const choice = find(root, node => node.type === AssetPicker && node.props.label === 'swap.preview.source');
  expect(choice).toBeDefined();
  (choice?.props as React.ComponentProps<typeof AssetPicker>).onSelect({
    kind: 'credit',
    code: 'usd',
    issuer: 'GISSUER',
  });
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('');
  jest.advanceTimersByTime(500);
  await settle();
  expect(input(root, 'pay').props.value).toBe('');
  expect(request).toHaveBeenCalledTimes(1);
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request.mock.calls[1][2]).toMatchObject({
    sourceAsset: assets[1],
    destinationAsset: assets[0],
    fixedAmount: '2',
  });
});

it('clears the draft when a focus lifecycle reloads assets', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  h.expire();
  h.draw({ active: false });
  h.draw({ active: true });
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('');
  expect(input(root, 'receive').props.value).toBe('');
  jest.advanceTimersByTime(1000);
  expect(request).not.toHaveBeenCalled();
});

it('retires a passphrase-authorized submission on real background without reviving after return', async () => {
  const reviewed = {
    transactionXdrBase64: 'UNSIGNED',
    networkId: account.networkId,
    source: account.address,
    destination: account.address,
    sourceAsset: assets[0],
    destinationAsset: assets[1],
    quotedSourceAmount: '2',
    quotedDestinationAmount: '3',
    path: [],
    mode: 'strict_send',
    sendAmount: '2',
    quote: quote(),
    destinationMinimum: '2.9',
    slippageBps: 100,
    fee: '100',
    expiresAtUnixSeconds: 2_000_000_000,
  } as PreparedPathPaymentReview;
  prepare.mockResolvedValueOnce(reviewed);
  const submitted = deferred<Awaited<ReturnType<typeof submitSwapReview>>>();
  jest.mocked(submitSwapReview).mockReturnValueOnce(submitted.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.preview.review').props.onPress?.();
  await settle();
  root = h.draw();
  const field = find(root, node => node.type === PassphrasePrompt)!;
  const secure = field.props as unknown as {
    inputRef: React.RefObject<SwapPassphraseInputHandle>;
    onConfirm(): void;
    onPresenceChange: (value: boolean) => void;
  };
  secure.inputRef.current = { consume: () => 'test app passphrase', clear: jest.fn() };
  secure.onPresenceChange(true);
  root = h.draw();
  const slide = find(root, node => node.type === NativeButton && node.props.label === 'swap.preview.confirm');
  expect(slide).toBeDefined();
  slide?.props.onPress?.();
  secure.onConfirm();
  expect(submitSwapReview).toHaveBeenCalledTimes(1);
  const current = jest.mocked(submitSwapReview).mock.calls[0][3];
  h.draw({ foreground: false });
  expect(current()).toBe(false);
  h.expire();
  submitted.resolve({ status: 'submitted', hash: 'original-hash', authorization: 'passphrase' });
  await settle();
  h.draw({ foreground: true });
  jest.advanceTimersByTime(1000);
  await settle();
  expect(submitSwapReview).toHaveBeenCalledTimes(1);
  expect(jest.mocked(submitSwapReview).mock.calls[0][2]).toBe(reviewed);
  expect(request).toHaveBeenCalledTimes(1);
  const terminal = h.draw();
  const resultView = find(terminal, node => typeof node.type === 'function' && node.type.name === 'SwapResultScreen');
  expect(resultView).toBeUndefined();
  expect(current()).toBe(false);
});

it('ignores an already queued route tap while review preparation owns the request', async () => {
  const best = quote('2', '3');
  const alternate = quote('2', '4');
  request.mockResolvedValueOnce({ quotes: [best, alternate], best });
  prepare.mockReturnValueOnce(new Promise(() => undefined));
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const row = find(root, node => node.type === Pressable && node.key === '1');
  button(root, 'swap.preview.review').props.onPress?.();
  row?.props.onPress?.();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('3');
  expect(input(root, 'receive').props.disabled).toBe(true);
  expect(prepare.mock.calls[0][2]).toBe(best);
});

it('opens Stellar-style swap settings, applies an explicit preset and closes without submitting', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(
    find(root, node => node.type === TextInput && node.props.accessibilityLabel === 'swap.settings.customSlippage'),
  ).toBeUndefined();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const preset = find(root, node => node.type === Pressable && node.key === '50');
  expect(preset).toBeDefined();
  preset?.props.onPress?.();
  root = h.draw();
  expect(
    find(root, node => node.type === TextInput && node.props.accessibilityLabel === 'swap.settings.customSlippage')
      ?.props.value,
  ).toBe('50');
  const sheet = find(root, node => node.type === BottomSheet);
  expect(sheet?.props).toMatchObject({
    variant: 'picker',
    visible: true,
    title: 'swap.settings.title',
    pickerFooterLabel: 'swap.settings.done',
  });
  if (React.isValidElement<React.ComponentProps<typeof BottomSheet>>(sheet)) sheet.props.onClose();
  root = h.draw();
  expect(
    find(root, node => node.type === TextInput && node.props.accessibilityLabel === 'swap.settings.customSlippage'),
  ).toBeUndefined();
  expect(prepare).not.toHaveBeenCalled();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('shows Pay spendable and refetches live ledger bounds before applying Max', async () => {
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  expect(spendable).toHaveBeenCalledWith(
    h.props.dependencies,
    account,
    assets[0],
    expect.any(Function),
    expect.any(Function),
  );
  spendable.mockResolvedValueOnce('8.9999900');
  button(root, 'swap.form.max').props.onPress?.();
  await settle();
  root = h.draw();
  expect(spendable).toHaveBeenCalledTimes(2);
  expect(input(root, 'pay').props.value).toBe('8.99999');
  expect(input(root, 'receive').props.value).toBe('');
  jest.advanceTimersByTime(500);
  await settle();
  expect(request.mock.calls[0][2]).toMatchObject({
    mode: 'strict_send',
    fixedAmount: '8.99999',
    sourceAsset: assets[0],
  });
  expect(prepare).not.toHaveBeenCalled();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('does not overwrite newer Pay edit from a slow Max read', async () => {
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  const pending = deferred<string | undefined>();
  spendable.mockReturnValueOnce(pending.promise);
  button(root, 'swap.form.max').props.onPress?.();
  root = h.draw();
  input(root, 'pay').props.onChangeAmount?.('3');
  h.draw();
  pending.resolve('9.0000000');
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('3');
  await settle();
  root = h.draw();
  expect(button(root, 'swap.form.max').props.disabled).toBe(false);
});

it('drops an old source Max result after a new asset and shows the new asset only', async () => {
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  const pending = deferred<string | undefined>();
  spendable.mockReturnValueOnce(pending.promise);
  button(root, 'swap.form.max').props.onPress?.();
  root = h.draw();
  const choice = find(root, node => node.type === AssetPicker && node.props.label === 'swap.preview.source');
  (choice?.props as React.ComponentProps<typeof AssetPicker>).onSelect({
    kind: 'credit',
    code: 'usd',
    issuer: 'GISSUER',
  });
  h.draw();
  await settle();
  pending.resolve('999.0000000');
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('');
  expect(spendable.mock.lastCall?.[2]).toEqual(assets[1]);
});

it('shows the amount cards, switch and footer as placeholders on the initial read only', async () => {
  const initial = deferred<typeof assets>();
  const balance = deferred<string | undefined>();
  load.mockReturnValueOnce(initial.promise);
  spendable.mockReturnValueOnce(balance.promise);
  const h = setup();
  let root = h.draw();
  const skeleton = find(root, node => node.props.testID === 'swap-form-skeleton');
  expect(find(skeleton, node => node.props.testID === 'swap-skeleton-pay')).toBeDefined();
  expect(find(skeleton, node => node.props.testID === 'swap-skeleton-receive')).toBeDefined();
  expect(find(skeleton, node => node.props.testID === 'swap-skeleton-switch')).toBeDefined();
  expect(find(root, node => node.props.testID === 'swap-skeleton-footer')).toBeDefined();
  expect(find(root, node => node.props.label === 'swap.preview.getQuotes')).toBeUndefined();
  initial.resolve(assets);
  await settle();
  root = h.draw();
  expect(find(root, node => node.props.testID === 'swap-form-skeleton')).toBeUndefined();
  expect(input(root, 'pay').props.value).toBe('');
  expect(button(root, 'swap.form.max').props.disabled).toBe(true);
  expect(find(root, node => node.props.label === 'swap.form.retrySpendable')).toBeUndefined();
});

it('holds the spendable row in place and fences old actions as direction changes', async () => {
  const h = setup();
  await h.mount();
  await settle();
  let root = h.draw();
  const previousMax = button(root, 'swap.form.max');
  const oldBalance = deferred<string | undefined>();
  const newBalance = deferred<string | undefined>();
  spendable.mockReturnValueOnce(oldBalance.promise).mockReturnValueOnce(newBalance.promise);
  button(root, 'swap.form.switchAssets').props.onPress?.();
  previousMax.props.onPress?.();
  expect(spendable).toHaveBeenCalledTimes(1);
  root = h.draw(); // Inspect the first render, before the new balance effect.
  const loadingRow = find(root, node => node.props.testID === 'swap-spendable-row');
  expect(loadingRow).toBeDefined();
  expect(find(loadingRow, node => node.props.label === 'swap.form.max')?.props.disabled).toBe(true);
  expect(find(loadingRow, node => node.props.label === 'swap.form.retrySpendable')).toBeUndefined();
  expect(JSON.stringify(loadingRow)).not.toContain('10 XLM');
  button(root, 'swap.form.switchAssets').props.onPress?.();
  root = h.draw();
  oldBalance.reject(new Error('Old source offline'));
  await settle();
  root = h.draw();
  expect(find(root, node => node.props.label === 'swap.form.retrySpendable')).toBeUndefined();
  expect(button(root, 'swap.form.max').props.disabled).toBe(true);
  newBalance.resolve('6.0000000');
  await settle();
  root = h.draw();
  expect(button(root, 'swap.form.max').props.disabled).toBe(false);
  expect(JSON.stringify(find(root, node => node.props.testID === 'swap-spendable-row'))).toContain('6 XLM');
});

it('offers a same-row retry only after the current read fails and hides it during a retry', async () => {
  spendable.mockReset().mockRejectedValueOnce(new Error('offline'));
  const h = setup();
  await h.mount();
  await settle();
  let root = h.draw();
  const unavailableRow = find(root, node => node.props.testID === 'swap-spendable-row');
  expect(find(unavailableRow, node => node.props.label === 'swap.form.retrySpendable')).toBeDefined();
  expect(find(root, node => node.props.label === 'swap.form.max')).toBeUndefined();
  const retry = deferred<string | undefined>();
  spendable.mockReturnValueOnce(retry.promise);
  const retryButton = button(root, 'swap.form.retrySpendable');
  retryButton.props.onPress?.();
  retryButton.props.onPress?.();
  root = h.draw();
  expect(spendable).toHaveBeenCalledTimes(2);
  expect(button(root, 'swap.form.max').props.disabled).toBe(true);
  expect(find(root, node => node.props.label === 'swap.form.retrySpendable')).toBeUndefined();
  retry.resolve('0.0000000');
  await settle();
  root = h.draw();
  expect(button(root, 'swap.form.max').props.disabled).toBe(true);
  expect(find(root, node => node.props.label === 'swap.form.retrySpendable')).toBeUndefined();
  expect(input(root, 'pay').props.value).toBe('');
});

it('does not start review until the current spendable balance is known', async () => {
  const pending = deferred<string | undefined>();
  spendable.mockReturnValueOnce(pending.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const review = button(root, 'swap.preview.review');
  expect(review.props.disabled).toBe(true);
  review.props.onPress?.();
  expect(prepare).not.toHaveBeenCalled();
  pending.resolve('10.0000000');
  await settle();
  expect(button(h.draw(), 'swap.preview.review').props.disabled).toBe(false);
});

it('does not allow a queued review or old route choice to run during a fresh Max read', async () => {
  const best = quote('2', '3');
  const alternative = quote('2', '4');
  request.mockResolvedValueOnce({ quotes: [best, alternative], best });
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const oldRoute = find(root, node => node.type === Pressable && node.key === '1');
  const oldReview = button(root, 'swap.preview.review');
  const delayed = deferred<string | undefined>();
  spendable.mockReturnValueOnce(delayed.promise);
  button(root, 'swap.form.max').props.onPress?.();
  oldReview.props.onPress?.();
  oldRoute?.props.onPress?.();
  expect(prepare).not.toHaveBeenCalled();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('3');
  delayed.resolve('7.5000000');
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('7.5');
  expect(prepare).not.toHaveBeenCalled();
});

it('switches explicitly edited Receive back to strict-send only after a successful Max read', async () => {
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  input(root, 'receive').props.onChangeAmount?.('4');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('4');
  spendable.mockResolvedValueOnce('6.1234567');
  button(root, 'swap.form.max').props.onPress?.();
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('6.1234567');
  expect(input(root, 'receive').props.value).toBe('');
  jest.advanceTimersByTime(500);
  await settle();
  expect(request.mock.lastCall?.[2]).toMatchObject({ mode: 'strict_send', fixedAmount: '6.1234567' });
});

it.each(['route', 'review', 'requote'] as const)(
  'ignores a pre-Max %s callback delivered after the fresh Max read has completed',
  async action => {
    const best = quote('2', '3');
    const alternate = quote('2', '4');
    request.mockResolvedValueOnce({ quotes: [best, alternate], best });
    prepare.mockReturnValueOnce(new Promise(() => undefined));
    const h = setup();
    let root = await h.mount();
    await settle();
    root = h.draw();
    input(root, 'pay').props.onChangeAmount?.('2');
    h.draw();
    jest.advanceTimersByTime(500);
    await settle();
    root = h.draw();
    button(root, 'swap.settings.open').props.onPress?.();
    root = h.draw();
    const oldRoute = find(root, node => node.type === Pressable && node.key === '1');
    expect(oldRoute).toBeDefined();
    const oldReview = button(root, 'swap.preview.review');
    const oldRequote = quoteRefresh(root);
    spendable.mockResolvedValueOnce('7.5000000');
    button(root, 'swap.form.max').props.onPress?.();
    await settle();
    root = h.draw();
    expect(input(root, 'pay').props.value).toBe('7.5');
    expect(input(root, 'receive').props.value).toBe('');

    if (action === 'route') oldRoute?.props.onPress?.();
    if (action === 'review') oldReview.props.onPress?.();
    if (action === 'requote') oldRequote.onPress?.();
    await settle();
    root = h.draw();
    expect(input(root, 'pay').props.value).toBe('7.5');
    expect(input(root, 'receive').props.value).toBe('');
    expect(prepare).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
    expect(submitSwapReview).not.toHaveBeenCalled();
  },
);

it('rejects a queued old Get Quotes callback after Max fills the new draft', async () => {
  const h = setup();
  let root = await h.mount();
  await settle();
  root = h.draw();
  input(root, 'pay').props.onChangeAmount?.('2');
  root = h.draw();
  const oldGetQuotes = button(root, 'swap.preview.review');
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  spendable.mockResolvedValueOnce('7.5000000');
  button(root, 'swap.form.max').props.onPress?.();
  await settle();
  oldGetQuotes.props.onPress?.();
  await settle();
  root = h.draw();
  expect(input(root, 'pay').props.value).toBe('7.5');
  expect(input(root, 'receive').props.value).toBe('');
  expect(request).toHaveBeenCalledTimes(1);
  expect(prepare).not.toHaveBeenCalled();
});

it('rejects the previous selected route review callback but accepts the newly selected route review', async () => {
  const best = quote('2', '3');
  const alternate = quote('2', '4');
  request.mockResolvedValueOnce({ quotes: [best, alternate], best });
  prepare.mockReturnValueOnce(new Promise(() => undefined));
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  const previousReview = button(root, 'swap.preview.review');
  const alternateRoute = find(root, node => node.type === Pressable && node.key === '1');
  expect(alternateRoute).toBeDefined();
  alternateRoute?.props.onPress?.();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('4');
  previousReview.props.onPress?.();
  expect(prepare).not.toHaveBeenCalled();
  button(root, 'swap.preview.review').props.onPress?.();
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(prepare.mock.calls[0][2]).toBe(alternate);
});

it.each(['review', 'route', 'requote'] as const)(
  'discards a pre-Requote %s callback delivered after the replacement quote fails',
  async action => {
    const best = quote('2', '3');
    const alternate = quote('2', '4');
    request.mockResolvedValueOnce({ quotes: [best, alternate], best });
    prepare.mockReturnValueOnce(new Promise(() => undefined));
    const h = setup();
    let root = await h.mount();
    input(root, 'pay').props.onChangeAmount?.('2');
    h.draw();
    jest.advanceTimersByTime(500);
    await settle();
    root = h.draw();
    button(root, 'swap.settings.open').props.onPress?.();
    root = h.draw();
    const oldReview = button(root, 'swap.preview.review');
    const oldRoute = find(root, node => node.type === Pressable && node.key === '1');
    const oldRequote = quoteRefresh(root);
    expect(oldRoute).toBeDefined();

    request.mockRejectedValueOnce(new Error('offline'));
    oldRequote.onPress?.();
    await settle();
    root = h.draw();
    expect(input(root, 'pay').props.value).toBe('2');
    expect(input(root, 'receive').props.value).toBe('');
    expect(request).toHaveBeenCalledTimes(2);

    if (action === 'review') oldReview.props.onPress?.();
    if (action === 'route') oldRoute?.props.onPress?.();
    if (action === 'requote') oldRequote.onPress?.();
    await settle();
    root = h.draw();
    expect(input(root, 'pay').props.value).toBe('2');
    expect(input(root, 'receive').props.value).toBe('');
    expect(prepare).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(2);
  },
);

it('shows the real fee, expiry and exact rounded slippage bound only after a successful quote', async () => {
  const h = setup(undefined, false, {
    quotes: { nowUnixMs: Date.now, nowMonotonicMs: () => performance.now() },
  } as never);
  const now = Date.now();
  const initial = quote('2', '3');
  const valid: PathPaymentQuote = {
    ...initial,
    request: { ...initial.request, mode: 'strict_send', fixedAmount: '2' },
    quotedAtUnixMs: now,
    expiresAtUnixMs: now + 15_000,
    quotedAtMonotonicMs: performance.now(),
  };
  request.mockResolvedValueOnce({ quotes: [valid, { ...valid, path: [assets[2]] }], best: valid });
  spendable.mockImplementation(async (_deps, _account, _asset, _isCurrent, onEstimate) => {
    onEstimate?.(250);
    return '10';
  });
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(find(root, node => node.props.label === 'swap.preview.estimatedFee')?.props.value).toBe('0.000025 XLM');
  expect(find(root, node => node.props.label === 'swap.preview.minReceive')?.props.value).toBe('2.985 usd');
  expect(find(root, node => node.props.label === 'swap.preview.quotedUntil')?.props.value).toBe(
    new Date(valid.expiresAtUnixMs).toLocaleTimeString(),
  );
});

it('does not dismiss open quote settings when a pending automatic quote becomes due', async () => {
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  root = h.draw();
  button(root, 'swap.settings.open').props.onPress?.();
  root = h.draw();
  jest.advanceTimersByTime(1000);
  await settle();
  expect(request).not.toHaveBeenCalled();
  const sheet = find(root, node => node.type === BottomSheet);
  if (!React.isValidElement<React.ComponentProps<typeof BottomSheet>>(sheet)) throw new Error('missing quote sheet');
  sheet.props.onClose();
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
});

it('leaves manual refresh feedback on the quiet action rather than duplicating the footer loader', async () => {
  const first = quote('2', '3');
  const refreshed = deferred<ReturnType<typeof result>>();
  request.mockResolvedValueOnce(result(first)).mockReturnValueOnce(refreshed.promise);
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  quoteRefresh(root).onPress?.();
  root = h.draw();
  expect(quoteRefresh(root)).toMatchObject({ disabled: true, busy: true });
  expect(button(root, 'swap.preview.review').props).toMatchObject({ disabled: true, loading: false });
  refreshed.resolve(result(quote('2', '5')));
  await settle();
  root = h.draw();
  expect(quoteRefresh(root).disabled).toBe(false);
  expect(input(root, 'receive').props.value).toBe('5');
});

it('allows a new Get Quotes action after failed Requote without reviving the discarded quote', async () => {
  const oldQuote = quote('2', '3');
  const newQuote = quote('2', '5');
  request.mockResolvedValueOnce({ quotes: [oldQuote], best: oldQuote });
  const h = setup();
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  const oldReview = button(root, 'swap.preview.review');
  request.mockRejectedValueOnce(new Error('offline'));
  quoteRefresh(root).onPress?.();
  await settle();
  root = h.draw();
  request.mockResolvedValueOnce({ quotes: [newQuote], best: newQuote });
  quoteRefresh(root).onPress?.();
  await settle();
  root = h.draw();
  expect(input(root, 'receive').props.value).toBe('5');
  oldReview.props.onPress?.();
  expect(prepare).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(3);
});

it.each([
  ['source', 1, 1, 0],
  ['source', 2, 2, 1],
  ['destination', 0, 1, 0],
  ['destination', 2, 0, 2],
] as const)(
  'selects %s asset %s with exact opposite-side exchange',
  async (side, selected, expectedSource, expectedDestination) => {
    const h = setup();
    let root = await h.mount();
    input(root, 'pay').props.onChangeAmount?.('2');
    root = h.draw();
    const picker = find(root, node => node.type === AssetPicker && node.props.label === `swap.preview.${side}`);
    const asset = assets[selected];
    (picker?.props as React.ComponentProps<typeof AssetPicker>).onSelect(
      asset.kind === 'native' ? { kind: 'native', code: 'XLM' } : asset,
    );
    root = h.draw();
    expect(input(root, 'pay').props.value).toBe('');
    expect(input(root, 'receive').props.value).toBe('');
    input(root, 'pay').props.onChangeAmount?.('1');
    h.draw();
    jest.advanceTimersByTime(500);
    await settle();
    expect(request.mock.lastCall?.[2]).toMatchObject({
      sourceAsset: assets[expectedSource],
      destinationAsset: assets[expectedDestination],
    });
  },
);

it('releases an expired Review submission only when its owner settles, then permits a fresh confirmation', async () => {
  const reviewed: PreparedPathPaymentReview = {
    source: 'GA',
    networkId: account.networkId,
    destination: account.address,
    transactionXdrBase64: 'original-xdr',
    sourceAsset: { kind: 'native' },
    destinationAsset: assets[1],
    quotedSourceAmount: '2',
    quotedDestinationAmount: '3',
    path: [],
    mode: 'strict_send',
    sendAmount: '2',
    quote: quote(),
    destinationMinimum: '2.9',
    slippageBps: 100,
    fee: '100',
    expiresAtUnixSeconds: 2_000_000_000,
  };
  prepare.mockResolvedValue(reviewed);
  const first = deferred<Awaited<ReturnType<typeof submitSwapReview>>>();
  const second = deferred<Awaited<ReturnType<typeof submitSwapReview>>>();
  jest.mocked(submitSwapReview).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const h = setup();
  await h.mount();
  const build = async (enterAmount = false) => {
    if (enterAmount) input(h.draw(), 'pay').props.onChangeAmount?.('2');
    h.draw();
    jest.advanceTimersByTime(500);
    await settle();
    button(h.draw(), 'swap.preview.review').props.onPress?.();
    await settle();
    return h.draw();
  };
  const prompt = (root: React.ReactNode) =>
    find(root, node => node.type === PassphrasePrompt)!.props as unknown as React.ComponentProps<
      typeof PassphrasePrompt
    >;
  let root = await build(true);
  let auth = prompt(root);
  auth.inputRef.current = { consume: () => 'fixture password', clear: jest.fn() };
  auth.onPresenceChange(true);
  h.draw();
  auth.onConfirm();
  expect(submitSwapReview).toHaveBeenCalledTimes(1);
  const oldCurrent = jest.mocked(submitSwapReview).mock.calls[0][3];
  auth = prompt(h.draw());
  expect(auth.busy).toBe(true);
  auth.onExpire();
  h.draw();
  expect(oldCurrent()).toBe(false);
  root = await build();
  auth = prompt(root);
  auth.inputRef.current = { consume: () => 'fresh fixture password', clear: jest.fn() };
  auth.onPresenceChange(true);
  auth.onConfirm();
  expect(submitSwapReview).toHaveBeenCalledTimes(1); // The old owner has not settled yet.
  first.reject(new Error('swap-session-stale'));
  await settle();
  auth = prompt(h.draw());
  expect(auth.busy).toBe(false);
  auth.onConfirm();
  auth.onConfirm();
  expect(submitSwapReview).toHaveBeenCalledTimes(2);
  expect(jest.mocked(submitSwapReview).mock.calls[1][3]()).toBe(true);
  second.resolve({ status: 'submitted', hash: 'FRESH_HASH', authorization: 'passphrase' });
  await settle();
  const resultView = find(h.draw(), node => typeof node.type === 'function' && node.type.name === 'SwapResultScreen');
  expect(resultView).toBeDefined();
  h.dispose();
});

it.each([
  ['prefers native XLM even when the gateway lists it last', [assets[1], assets[2], assets[0]], assets[0], assets[1]],
  ['keeps an available Pay asset when no native balance is returned', [assets[1], assets[2]], assets[1], assets[2]],
] as const)('%s in the unseeded Swap form', async (_title, orderedAssets, source, destination) => {
  load.mockResolvedValue(orderedAssets);
  const h = setup();
  const root = await h.mount();
  const picker = (side: 'source' | 'destination') =>
    find(root, node => node.type === AssetPicker && node.props.label === `swap.preview.${side}`);
  const pay = picker('source')?.props as React.ComponentProps<typeof AssetPicker>;
  const receive = picker('destination')?.props as React.ComponentProps<typeof AssetPicker>;
  expect(pay.selectedAsset).toMatchObject(
    source.kind === 'native' ? { kind: 'native', code: 'XLM' } : { code: source.code, issuer: source.issuer },
  );
  expect(receive.selectedAsset).toMatchObject({
    kind: destination.kind,
    code: destination.kind === 'native' ? 'XLM' : destination.code,
  });
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request.mock.calls[0][2]).toMatchObject({ sourceAsset: source, destinationAsset: destination });
});

it('revalidates the selected Actions Pay identity and keeps the initial destination distinct', async () => {
  const h = setup(assets[1]);
  let root = await h.mount();
  input(root, 'pay').props.onChangeAmount?.('2');
  h.draw();
  jest.advanceTimersByTime(500);
  await settle();
  root = h.draw();
  expect(request.mock.calls[0][2]).toMatchObject({ sourceAsset: assets[1], destinationAsset: assets[0] });
  expect(input(root, 'pay').props.value).toBe('2');
});

it('refuses a selected Pay asset that disappeared instead of silently selecting XLM', async () => {
  const h = setup({ kind: 'credit', code: 'usd', issuer: 'GREMOVED' });
  const root = await h.mount();
  expect(find(root, node => node.props.children === 'actions.swap.sourceUnavailable')).toBeDefined();
  expect(request).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
});

it('opens on-chain history only from the top right, discards a closed result, and preserves the Swap draft', async () => {
  const chainPage = deferred<HistoryPage>();
  jest.mocked(loadHistoryPage).mockReturnValueOnce(chainPage.promise);
  const stale = {
    kind: 'path-payment', successful: true, direction: 'self',
    id: 'old-operation', pagingToken: 'old-operation', transactionHash: 'old-hash',
    operationType: 'path_payment_strict_send', occurredAt: '2026-12-08T00:00:00.000Z', sourceAccount: account.address,
    sourceAmount: '1', sourceAsset: { kind: 'native', code: 'XLM' },
    destinationAmount: '2', destinationAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    counterparty: account.address,
    participants: [{ role: 'sender', identity: account.address }, { role: 'recipient', identity: account.address }],
  } satisfies HistoryPathPaymentEntry;
  jest.mocked(listSwapHistory).mockReturnValue([pendingSwap]);
  const currentOperation = { ...stale, transactionHash: pendingSwap.transactionHash };
  jest.mocked(loadHistoryPage).mockResolvedValueOnce({ status: 'active', entries: [currentOperation] });
  const h = setup();
  h.draw({ historyReads: {
    networkId: account.networkId,
    gateway: {} as never,
    cache: { getSnapshot: jest.fn(), replaceSnapshot: jest.fn(), clearPartition: jest.fn() },
    now: () => new Date(),
  } });
  const form = await h.mount();
  find(form, node => node.type === SwapAmountInput)?.props.onChangeAmount?.('1.20');
  expect(loadHistoryPage).not.toHaveBeenCalled();

  const openFromHeader = (root: React.ReactNode) => {
    const header = find(root, node => node.type === CenteredPageHeader);
    if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header)) throw Error('missing header');
    expect(header.props.actions?.map(item => item.label)).toEqual(['swap.history.title', 'swap.preview.requote']);
    header.props.actions?.[0].onPress();
    const modal = find(h.draw(), node => node.type === Modal);
    if (!React.isValidElement<React.ComponentProps<typeof Modal>>(modal)) throw Error('missing history modal');
    return modal;
  };

  const first = openFromHeader(h.draw());
  expect(loadHistoryPage).toHaveBeenCalledTimes(1);
  first.props.onRequestClose?.({} as never);
  const closed = h.draw();
  expect(find(closed, node => node.type === Modal)).toBeUndefined();
  expect(find(closed, node => node.type === SwapAmountInput)?.props.value).toBe('1.20');
  openFromHeader(closed);
  expect(loadHistoryPage).toHaveBeenCalledTimes(2);
  chainPage.resolve({ status: 'active', entries: [stale], nextCursor: 'old-page' });
  await settle();
  const current = h.draw();
  expect(find(current, node => node.props.children === 'old-hash')).toBeUndefined();
  expect(find(current, node => node.type === ActivityRow && node.props.localSwap !== undefined)).toBeUndefined();
  expect(loadHistoryPage).toHaveBeenCalledTimes(2);
  expect(find(current, node => node.props.children === pendingSwap.transactionHash)).toBeUndefined();
  const record = find(current, node => node.type === ActivityRow && node.props.entry?.id === currentOperation.id);
  expect(record?.props.entry).toEqual(currentOperation);
  record?.props.onOpen?.();
  const detailView = h.draw();
  const detail = find(detailView, node => node.type === OperationDetailsScreen);
  if (!React.isValidElement<React.ComponentProps<typeof OperationDetailsScreen>>(detail)) throw Error('missing Activity detail');
  expect(detail.props.operationId).toBe(currentOperation.id);
  expect(detail.props.loadingLayout).toBe('swap');
  expect(detail.props.localSwap).toBeUndefined();
  const detailModal = find(detailView, node => node.type === Modal);
  if (!React.isValidElement<React.ComponentProps<typeof Modal>>(detailModal)) throw Error('missing detail modal');
  detailModal.props.onRequestClose?.({} as never);
  await expect(detail.props.copyPublicText(currentOperation.transactionHash)).rejects.toThrow('swap-history-retired');
  const returned = h.draw();
  expect(find(returned, node => node.type === OperationDetailsScreen)).toBeUndefined();
  expect(find(returned, node => node.type === ActivityRow && node.props.entry?.id === currentOperation.id)).toBeDefined();
  const pendingCheck = deferred<Awaited<ReturnType<typeof reconcileSwapPending>>>();
  jest.mocked(reconcileSwapPending).mockReturnValueOnce(pendingCheck.promise);
  button(current, 'swap.history.check').props.onPress?.();
  expect(reconcileSwapPending).toHaveBeenCalledTimes(1);
  const busyModal = find(h.draw(), node => node.type === Modal);
  if (!React.isValidElement<React.ComponentProps<typeof Modal>>(busyModal)) throw Error('missing history modal');
  busyModal.props.onRequestClose?.({} as never);
  expect(find(h.draw(), node => node.type === Modal)).toBeUndefined();
  jest.advanceTimersByTime(500);
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(jest.mocked(reconcileSwapPending).mock.calls[0][2]()).toBe(true);
  const confirmed = { ...pendingSwap, state: 'confirmed' as const };
  jest.mocked(listSwapHistory).mockReturnValue([confirmed]);
  pendingCheck.resolve({ pending: [], checked: [confirmed] });
  await settle();
  const reQuoted = h.draw();
  expect(find(reQuoted, node => node.type === Modal)).toBeUndefined();
  expect(find(reQuoted, node => node.type === SwapAmountInput)?.props.value).toBe('1.20');
  jest.mocked(loadHistoryPage).mockResolvedValueOnce({ status: 'active', entries: [] });
  openFromHeader(reQuoted);
  await settle();
  const checked = h.draw();
  expect(find(checked, node => node.type === ActivityRow && node.props.localSwap?.state === 'confirmed')).toBeDefined();
  expect(find(checked, node => node.type === NativeButton && node.props.label === 'swap.history.check')).toBeUndefined();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('checks an uncertain transaction in the Actions recovery view without reading Pay assets or creating a trade', async () => {
  const pending = pendingSwap;
  jest
    .mocked(listSwapHistory)
    .mockReturnValueOnce([pending])
    .mockReturnValueOnce([{ ...pending, state: 'confirmed' }]);
  load.mockRejectedValue(new Error('swap-assets-unavailable'));
  const h = setup(undefined, true);
  let root = await h.mount();
  const pendingRow = find(root, node => node.type === ActivityRow && node.props.localSwap?.state === 'uncertain');
  expect(pendingRow).toBeDefined();
  expect(find(root, node => node.props.children === pending.transactionHash)).toBeUndefined();
  pendingRow?.props.onOpen?.();
  root = h.draw();
  const detail = find(root, node => node.type === OperationDetailsScreen);
  if (!React.isValidElement<React.ComponentProps<typeof OperationDetailsScreen>>(detail)) throw Error('missing shared local detail');
  expect(detail.props.localSwap).toMatchObject({
    state: 'uncertain',
    entry: { transactionHash: pending.transactionHash, kind: 'unsupported' },
  });
  expect(button(detail.props.afterDetails, 'swap.history.check')).toBeDefined();
  detail.props.onBack();
  root = h.draw();
  button(root, 'swap.history.check').props.onPress?.();
  await settle();
  root = h.draw();
  expect(reconcileSwapPending).toHaveBeenCalledWith(h.props.execution, account, expect.any(Function));
  expect(find(root, node => node.type === ActivityRow && node.props.localSwap?.state === 'confirmed')).toBeDefined();
  expect(find(root, node => node.type === SwapAmountInput)).toBeUndefined();
  expect(load).not.toHaveBeenCalled();
  expect(spendable).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it.each([
  ['resolve', 'after foreground return'],
  ['reject', 'after foreground return'],
  ['resolve', 'while backgrounded'],
  ['reject', 'while backgrounded'],
] as const)('releases the history check after an obsolete query %ss %s', async (outcome, completion) => {
  const first = deferred<Awaited<ReturnType<typeof reconcileSwapPending>>>();
  const retry = deferred<Awaited<ReturnType<typeof reconcileSwapPending>>>();
  jest.mocked(listSwapHistory).mockReturnValue([pendingSwap]);
  jest.mocked(reconcileSwapPending).mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
  const h = setup(undefined, true);
  let root = await h.mount();
  const check = button(root, 'swap.history.check').props.onPress;
  check?.();
  check?.();
  expect(reconcileSwapPending).toHaveBeenCalledTimes(1);
  root = h.draw();
  expect(button(root, 'swap.history.check').props.disabled).toBe(true);
  expect(button(root, 'common.back').props.disabled).toBe(true);

  h.draw({ foreground: false });
  if (completion === 'after foreground return') h.draw({ foreground: true });
  expect(jest.mocked(reconcileSwapPending).mock.calls[0][2]()).toBe(false);
  if (outcome === 'resolve') first.resolve({ pending: [], checked: [{ ...pendingSwap, state: 'confirmed' }] });
  else first.reject(new Error('offline'));
  await settle();
  root = h.draw({ foreground: true });
  expect(listSwapHistory).toHaveBeenCalledTimes(1);
  expect(find(root, node => node.type === ActivityRow && node.props.localSwap?.state === 'uncertain')).toBeDefined();
  expect(button(root, 'swap.history.check').props.disabled).toBe(false);
  expect(button(root, 'common.back').props.disabled).toBe(false);

  button(root, 'swap.history.check').props.onPress?.();
  expect(reconcileSwapPending).toHaveBeenCalledTimes(2);
  root = h.draw();
  expect(button(root, 'swap.history.check').props.disabled).toBe(true);
  expect(button(root, 'common.back').props.disabled).toBe(true);
  jest.mocked(listSwapHistory).mockReturnValue([{ ...pendingSwap, state: 'confirmed' }]);
  retry.resolve({ pending: [], checked: [{ ...pendingSwap, state: 'confirmed' }] });
  await settle();
  root = h.draw();
  expect(listSwapHistory).toHaveBeenCalledTimes(2);
  expect(find(root, node => node.type === ActivityRow && node.props.localSwap?.state === 'confirmed')).toBeDefined();
  expect(button(root, 'common.back').props.disabled).toBe(false);
  button(root, 'common.back').props.onPress?.();
  expect(h.props.onDone).toHaveBeenCalledTimes(1);
  expect(load).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
  expect(submitSwapReview).not.toHaveBeenCalled();
});

it('retains scoped history controls through refresh and detail-back without hiding pending recovery', async () => {
  jest.mocked(listSwapHistory).mockReturnValue([
    pendingSwap, { ...pendingSwap, id: 'failed', transactionHash: 'failed-hash', state: 'rejected' },
  ]);
  jest.mocked(loadHistoryPage).mockResolvedValue({ status: 'active', entries: [] });
  const h = setup(undefined, true);
  const reads = {
    networkId: account.networkId, gateway: {} as never,
    cache: { getSnapshot: jest.fn(), replaceSnapshot: jest.fn(), clearPartition: jest.fn() }, now: () => new Date(),
  };
  h.draw({ historyReads: reads });
  let tree = await h.mount();
  const search = () => {
    const field = find(tree, node => node.type === ListSearchField);
    if (!React.isValidElement<React.ComponentProps<typeof ListSearchField>>(field)) throw Error('missing history search');
    return field.props;
  };
  const chip = (label: string) => {
    const option = find(tree, node => node.type === SelectableChip && node.props.label === label);
    if (!option) throw Error('missing history status: ' + label);
    return option.props;
  };
  expect(search().placeholder).toBe('swap.history.searchPlaceholder');
  chip('swap.history.filter.pending').onPress?.();
  tree = h.draw();
  expect(search().placeholder).toBe('swap.history.hash');
  search().onChangeText('FAILED-hash');
  chip('activity.detail.status.failed').onPress?.();
  tree = h.draw();
  expect(search().placeholder).toBe('swap.history.hash');
  const row = () => find(tree, node => node.type === ActivityRow && node.props.localSwap?.state === 'rejected');
  expect(row()).toBeDefined();
  expect(find(tree, node => node.type === ActivityRow && node.props.localSwap?.state === 'uncertain')).toBeUndefined();
  expect(button(tree, 'swap.history.check')).toBeDefined();
  expect(loadHistoryPage).toHaveBeenCalledTimes(1);
  expect(listSwapHistory).toHaveBeenCalledTimes(1);

  const header = find(tree, node => node.type === CenteredPageHeader);
  if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header)) throw Error('missing header');
  header.props.action?.onPress();
  h.draw();
  await settle();
  tree = h.draw();
  expect(loadHistoryPage).toHaveBeenCalledTimes(2);
  expect(chip('activity.detail.status.failed').selected).toBe(true);
  expect(search().value).toBe('FAILED-hash');
  const staleSearch = search().onChangeText;
  row()?.props.onOpen?.();
  tree = h.draw();
  const detail = find(tree, node => node.type === OperationDetailsScreen);
  if (!React.isValidElement<React.ComponentProps<typeof OperationDetailsScreen>>(detail)) throw Error('missing detail');
  expect(detail.props.localSwap?.entry.transactionHash).toBe('failed-hash');
  expect(find(tree, node => node.type === ListSearchField)).toBeUndefined();
  staleSearch('late input');
  detail.props.onBack();
  tree = h.draw();
  expect(search().value).toBe('FAILED-hash');
  expect(chip('activity.detail.status.failed').selected).toBe(true);
  search().onChangeText('missing');
  tree = h.draw();
  expect(row()).toBeUndefined();
  expect(find(tree, node => node.props.children === 'swap.history.noMatches')).toBeDefined();
  expect(find(tree, node => node.props.children === 'swap.history.empty')).toBeUndefined();
  button(tree, 'swap.history.check').props.onPress?.();
  await settle();
  expect(reconcileSwapPending).toHaveBeenCalledTimes(1);
  expect(submitSwapReview).not.toHaveBeenCalled();

  h.expire();
  tree = h.draw({ account: { ...account, id: 'other' }, selectedAccountId: 'other' });
  expect(search().value).toBe('');
  expect(chip('activity.filter.all').selected).toBe(true);
  staleSearch('old-account');
  tree = h.draw({ account, selectedAccountId: account.id });
  expect(search().value).toBe('');
  search().onChangeText('testnet');
  tree = h.draw({ account: { ...account, networkId: 'stellar-mainnet' } });
  expect(search().value).toBe('');
});
