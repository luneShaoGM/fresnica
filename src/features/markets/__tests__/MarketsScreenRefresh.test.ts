import React from 'react';
import { ActivityIndicator, AppState } from 'react-native';
import type { Markets } from '@capabilities/markets/createMarkets';
import { account, native, usd } from '@platform/stellar/__tests__/marketFixtures';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { MarketsScreen } from '../MarketsScreen';

const mockWrite = jest.fn();
let mockState = 0;
let mockRef = 0;
let mockStates: unknown[] = [];
let mockRefs: { current: unknown }[] = [];
let mockEffects: (() => void | (() => void))[] = [];
let mockListRefresh: (() => void | (() => void)) | undefined;
let mockBlur: (() => void) | undefined;
let mockFocused = true;

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const index = mockState++;
    if (!(index in mockStates)) mockStates[index] = typeof initial === 'function' ? initial() : initial;
    return [
      mockStates[index],
      (next: unknown) => {
        mockWrite();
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
  useEffect: (effect: () => void | (() => void), dependencies?: readonly unknown[]) => {
    mockEffects.push(effect);
    if (dependencies?.some(value => typeof value === 'function' && value.name === 'loadList')) mockListRefresh = effect;
  },
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: (callback: () => () => void) => {
    mockBlur = callback();
  },
}));
jest.mock('@ui/components', () => ({ Screen: () => null, AppModal: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

type Node = React.ReactElement<{ children?: React.ReactNode; accessibilityRole?: string }>;
type ScreenProps = React.ComponentProps<typeof MarketsScreen>;
type Data = Awaited<ReturnType<Markets['list']>>;
const order = { id: '123', seller: account.address, selling: native, buying: usd, amount: '3', price: { n: 2, d: 1 } };
const initial = { balances: [], offers: [order], positions: [] };
let read: jest.Mock<Promise<Data>, Parameters<Markets['list']>>;
let product: Markets;

function nodes(root: React.ReactNode): Node[] {
  const result: Node[] = [];
  React.Children.forEach(root, child => {
    if (!React.isValidElement<Node['props']>(child)) return;
    result.push(child, ...nodes(child.props.children));
  });
  return result;
}
function render(overrides: Partial<ScreenProps> = {}) {
  mockState = 0;
  mockRef = 0;
  mockEffects = [];
  mockListRefresh = undefined;
  return nodes(
    MarketsScreen({
      account,
      product,
      selectionRevision: 0,
      captureSession: current => current,
      kind: 'orders',
      active: true,
      canSign: true,
      invalidationRevision: 0,
      isCurrentAccount: () => true,
      onRecover: async () => undefined,
      onBack: jest.fn(),
      ...overrides,
    }),
  );
}
function action(tree: Node[]) {
  const header = tree.find(node => node.type === CenteredPageHeader);
  if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header) || !header.props.action)
    throw new Error('Expected the Orders refresh action');
  return header.props.action;
}
const spinner = (tree: Node[]) => tree.some(node => node.type === ActivityIndicator);
const skeleton = (tree: Node[]) => tree.some(node => node.type === ListLoadingPlaceholder);
const contains = (tree: Node[], text: string) => tree.some(node => node.props.children === text);
const hasOrder = (tree: Node[], id: string) => tree.some(node => node.key === id);
function invalidate(overrides: Partial<ScreenProps> = {}) {
  render(overrides);
  if (!mockListRefresh) throw new Error('Expected the Orders refresh effect');
  mockListRefresh();
}
async function settle() {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}
function defer() {
  let resolve!: (value: Data) => void;
  let reject!: (error: unknown) => void;
  const pending = new Promise<Data>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { pending, resolve, reject };
}
async function loaded() {
  const cold = render();
  expect(skeleton(cold)).toBe(true);
  expect(spinner(cold)).toBe(false);
  expect(action(cold)).toMatchObject({ busy: false, disabled: true });
  mockEffects.forEach(effect => effect());
  await settle();
  expect(hasOrder(render(), order.id)).toBe(true);
}

beforeEach(() => {
  mockStates = [];
  mockRefs = [];
  mockEffects = [];
  mockFocused = true;
  mockBlur = undefined;
  mockWrite.mockClear();
  read = jest.fn<Promise<Data>, Parameters<Markets['list']>>(async () => initial);
  product = { networkId: account.networkId, list: read } as unknown as Markets;
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());

it('keeps the mounted rows and refresh button static through an unchanged shared-account invalidation', async () => {
  await loaded();
  const passive = defer();
  read.mockReturnValueOnce(passive.pending);
  mockWrite.mockClear();
  invalidate({ invalidationRevision: 1 });
  await settle();
  const during = render();
  expect(hasOrder(during, order.id)).toBe(true);
  expect(spinner(during)).toBe(false);
  expect(skeleton(during)).toBe(false);
  expect(action(during)).toMatchObject({ busy: false, disabled: false });
  passive.resolve({ balances: [], offers: [{ ...order }], positions: [] });
  await settle();
  expect(mockWrite).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(2);
});

it('keeps a cached list unchanged on a passive failure but shows a cold failure', async () => {
  read.mockRejectedValueOnce(new Error('offline'));
  invalidate();
  await settle();
  let tree = render();
  expect(contains(tree, 'market.loadError')).toBe(true);
  expect(spinner(tree)).toBe(false);
  expect(skeleton(tree)).toBe(false);

  invalidate({ invalidationRevision: 1 });
  await settle();
  expect(hasOrder(render(), order.id)).toBe(true);
  mockWrite.mockClear();
  read.mockRejectedValueOnce(new Error('offline'));
  invalidate({ invalidationRevision: 2 });
  await settle();
  tree = render();
  expect(hasOrder(tree, order.id)).toBe(true);
  expect(contains(tree, 'market.loadError')).toBe(false);
  expect(mockWrite).not.toHaveBeenCalled();
});

it('supersedes an older silent request and coalesces passive invalidations during manual refresh', async () => {
  await loaded();
  const stale = defer();
  const manual = defer();
  read.mockReturnValueOnce(stale.pending).mockReturnValueOnce(manual.pending);
  invalidate({ invalidationRevision: 1 });
  await settle();
  action(render()).onPress();
  await settle();
  const refreshing = render();
  expect(action(refreshing).busy).toBe(true);
  expect(spinner(refreshing)).toBe(false);
  expect(skeleton(refreshing)).toBe(false);
  expect(hasOrder(refreshing, order.id)).toBe(true);
  invalidate({ invalidationRevision: 2 });
  invalidate({ invalidationRevision: 3 });
  await settle();
  expect(read).toHaveBeenCalledTimes(3);
  stale.resolve({ ...initial, offers: [{ ...order, id: 'stale' }] });
  await settle();
  expect(hasOrder(render(), 'stale')).toBe(false);
  manual.reject(new Error('offline'));
  read.mockRejectedValueOnce(new Error('still offline'));
  await settle();
  expect(read).toHaveBeenCalledTimes(4);
  expect(hasOrder(render(), order.id)).toBe(true);
  expect(action(render()).busy).toBe(false);
  expect(contains(render(), 'market.loadError')).toBe(true);
});

it('never displays a prior account/network result, even before the replacement effect or after blur', async () => {
  await loaded();
  const stale = defer();
  read.mockReturnValueOnce(stale.pending);
  invalidate({ invalidationRevision: 1 });
  await settle();
  const newAccount = { ...account, id: 'other-account', networkId: 'another-network' };
  const replacement = defer();
  const nextRead = jest.fn(() => replacement.pending);
  const newProduct = { ...product, networkId: newAccount.networkId, list: nextRead };
  const newScope = { account: newAccount, product: newProduct, selectionRevision: 1 };
  expect(hasOrder(render(newScope), order.id)).toBe(false);
  stale.resolve({ ...initial, offers: [{ ...order, id: 'stale' }] });
  await settle();
  invalidate(newScope);
  await settle();
  expect(nextRead).toHaveBeenCalledWith(newAccount.id, 'orders');
  mockBlur?.();
  mockFocused = false;
  replacement.resolve({ ...initial, offers: [{ ...order, id: 'late' }] });
  await settle();
  expect(hasOrder(render(newScope), 'late')).toBe(false);
  expect(hasOrder(render(newScope), 'stale')).toBe(false);
});
