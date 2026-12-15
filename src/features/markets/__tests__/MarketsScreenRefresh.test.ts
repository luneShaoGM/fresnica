import React from 'react';
import { ActivityIndicator, AppState, RefreshControl, ScrollView } from 'react-native';
import type { Markets } from '@capabilities/markets/createMarkets';
import { account, native, usd } from '@platform/stellar/__tests__/marketFixtures';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { NativeButton } from '@ui/components/NativeButton';
import { OrderAssetFilter } from '../OrderAssetFilter';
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

it('marks a formerly-live list last known after passive failure and retries without losing search or filter', async () => {
  await loaded();
  listSearch(render()).onChangeText('123');
  assetFilter(render()).onSelect(usd);
  const before = render();
  const oldRow = before.find(candidate => candidate.key === order.id);
  if (!React.isValidElement<{ onPress: () => void }>(oldRow)) throw new Error('Missing original row');
  const oldCreate = button(before, 'market.create');
  read.mockRejectedValueOnce(new Error('offline'));
  invalidate({ invalidationRevision: 2 });
  await settle();

  // A queued press from the previously live screen cannot enter the editor.
  oldRow.props.onPress();
  oldCreate.onPress?.();
  const offline = render();
  expect(contains(offline, 'market.loadError')).toBe(true);
  expect(contains(offline, 'market.orders.cached')).toBe(true);
  expect(hasOrder(offline, order.id)).toBe(true);
  expect(listSearch(offline).value).toBe('123');
  expect(assetFilter(offline).asset).toEqual(usd);
  expect(button(offline, 'market.create').disabled).toBe(true);
  expect(offline.find(candidate => candidate.key === order.id)?.props).toMatchObject({ disabled: true });
  expect(skeleton(offline)).toBe(false);
  expect(spinner(offline)).toBe(false);
  expect(read).toHaveBeenCalledTimes(2);

  button(offline, 'activity.retry').onPress?.();
  await settle();
  const restored = render();
  expect(contains(restored, 'market.loadError')).toBe(false);
  expect(contains(restored, 'market.orders.cached')).toBe(false);
  expect(hasOrder(restored, order.id)).toBe(true);
  expect(listSearch(restored).value).toBe('123');
  expect(assetFilter(restored).asset).toEqual(usd);
  expect(button(restored, 'market.create').disabled).toBe(false);
  expect(restored.find(candidate => candidate.key === order.id)?.props).toMatchObject({ disabled: false });
});

it('replaces formerly live empty wording with last-checked empty wording on failure', async () => {
  read.mockResolvedValueOnce({ ...initial, offers: [] });
  invalidate();
  await settle();
  expect(contains(render(), 'market.orders.empty')).toBe(true);
  read.mockRejectedValueOnce(new Error('offline'));
  invalidate({ invalidationRevision: 1 });
  await settle();
  const offline = render();
  expect(contains(offline, 'market.loadError')).toBe(true);
  expect(contains(offline, 'market.orders.cachedEmpty')).toBe(true);
  expect(contains(offline, 'market.orders.empty')).toBe(false);
  expect(button(offline, 'activity.retry').disabled).toBe(false);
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


it('does not let a retired refresh failure stale an already-live replacement scope', async () => {
  await loaded();
  const earlier = defer();
  read.mockReturnValueOnce(earlier.pending);
  invalidate({ invalidationRevision: 1 });
  await settle();
  const newAccount = { ...account, id: 'other-account', networkId: 'another-network' };
  const replacement = { ...initial, offers: [{ ...order, id: '789' }] };
  const nextRead = jest.fn(async () => replacement);
  const newScope = { account: newAccount, selectionRevision: 1,
    product: { ...product, networkId: newAccount.networkId, list: nextRead } };
  invalidate(newScope);
  await settle();
  earlier.reject(new Error('offline'));
  await settle();
  const live = render(newScope);
  expect(hasOrder(live, '789')).toBe(true);
  expect(contains(live, 'market.orders.cached')).toBe(false);
  expect(contains(live, 'market.loadError')).toBe(false);
  expect(button(live, 'market.create').disabled).toBe(false);
});


function listSearch(tree: Node[]) {
  const field = tree.find(node => node.type === ListSearchField);
  if (!React.isValidElement<React.ComponentProps<typeof ListSearchField>>(field)) throw new Error('Missing order search');
  return field.props;
}
function assetFilter(tree: Node[]) {
  const field = tree.find(node => node.type === OrderAssetFilter);
  if (!React.isValidElement<React.ComponentProps<typeof OrderAssetFilter>>(field)) throw new Error('Missing asset filter');
  return field.props;
}

it('intersects order search and a full asset identity locally and keeps both through detail/back and refresh', async () => {
  const other = { ...usd, issuer: account.address };
  read.mockResolvedValue({ ...initial, offers: [order, { ...order, id: '923', selling: other, buying: native }] });
  await loaded();
  expect(render().some(node => node.type === ListSearchField)).toBe(true);
  expect(render().findIndex(node => node.type === ListSearchField)).toBeLessThan(render().findIndex(node => node.type === OrderAssetFilter));
  expect(render().findIndex(node => node.type === OrderAssetFilter)).toBeLessThan(render().findIndex(node => node.key === order.id));
  listSearch(render()).onChangeText('XLM/usd');
  expect(hasOrder(render(), '923')).toBe(true);
  assetFilter(render()).onSelect(other);
  expect(hasOrder(render(), '123')).toBe(false);
  expect(hasOrder(render(), '923')).toBe(true);
  listSearch(render()).onChangeText('123');
  expect(contains(render(), 'market.orders.noMatches')).toBe(true);
  expect(contains(render(), 'market.orders.empty')).toBe(false);
  expect(read).toHaveBeenCalledTimes(1);
  const clear = render().find(node => node.type === NativeButton &&
    React.isValidElement<{ label: string }>(node) && node.props.label === 'common.clearSearchAndFilters');
  if (!React.isValidElement<React.ComponentProps<typeof NativeButton>>(clear) || !clear.props.onPress) throw new Error('Missing reset action');
  clear.props.onPress();
  expect(hasOrder(render(), '123')).toBe(true);
  listSearch(render()).onChangeText('923');
  assetFilter(render()).onSelect(other);
  const item = render().find(node => node.key === '923');
  if (!React.isValidElement<{ onPress: () => void }>(item)) throw new Error('Missing the selected order');
  item.props.onPress();
  const back = render().find(node => node.type === CenteredPageHeader &&
    React.isValidElement<{ title: string }>(node) && node.props.title === 'market.orderDetails');
  if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(back)) throw new Error('Missing order detail header');
  back.props.onBack?.();
  await settle();
  expect(listSearch(render()).value).toBe('923');
  expect(assetFilter(render()).asset).toEqual(other);
  expect(hasOrder(render(), order.id)).toBe(false);
  action(render()).onPress();
  await settle();
  expect(listSearch(render()).value).toBe('923');
  expect(assetFilter(render()).asset).toEqual(other);
});

it('resets query on account/network change and ignores delayed events from the old account', async () => {
  await loaded();
  const oldSearch = listSearch(render());
  const oldFilter = assetFilter(render());
  oldSearch.onChangeText('123');
  oldFilter.onSelect(usd);
  const next = { account: { ...account, id: 'other', networkId: 'other-network' }, selectionRevision: 1 };
  invalidate(next);
  await settle();
  expect(listSearch(render(next)).value).toBe('');
  expect(assetFilter(render(next)).asset).toBeUndefined();
  listSearch(render(next)).onChangeText('current');
  oldSearch.onChangeText('late');
  oldFilter.onSelect(usd);
  expect(listSearch(render(next)).value).toBe('current');
  expect(assetFilter(render(next)).asset).toBeUndefined();
});

it('distinguishes no open orders from a search miss without changing read-only access', async () => {
  read.mockResolvedValue({ ...initial, offers: [] });
  invalidate({ canSign: false });
  await settle();
  const tree = render({ canSign: false });
  expect(contains(tree, 'market.orders.empty')).toBe(true);
  expect(contains(tree, 'market.orders.noMatches')).toBe(false);
  expect(contains(tree, 'market.readOnly')).toBe(true);
});

it('uses the same scoped refresh for a pull and the toolbar and retains filtered rows on failure', async () => {
  await loaded();
  listSearch(render()).onChangeText('123');
  const manual = defer();
  read.mockReturnValueOnce(manual.pending);
  const list = render().find(node => node.type === ScrollView);
  if (!React.isValidElement<React.ComponentProps<typeof ScrollView>>(list) ||
      !React.isValidElement<React.ComponentProps<typeof RefreshControl>>(list.props.refreshControl)) {
    throw new Error('Missing Orders pull-to-refresh');
  }
  list.props.refreshControl.props.onRefresh?.();
  action(render()).onPress();
  await settle();
  expect(read).toHaveBeenCalledTimes(2);
  manual.reject(new Error('offline'));
  await settle();
  const tree = render();
  expect(contains(tree, 'market.loadError')).toBe(true);
  expect(hasOrder(tree, order.id)).toBe(true);
  expect(listSearch(tree).value).toBe('123');
});

function button(tree: Node[], label: string) {
  const node = tree.find(candidate => candidate.type === NativeButton &&
    React.isValidElement<{ label: string }>(candidate) && candidate.props.label === label);
  if (!React.isValidElement<React.ComponentProps<typeof NativeButton>>(node))
    throw new Error('Missing button: ' + label);
  return node.props;
}

it('shows last-checked orders without a skeleton, lets users search, but does not let cached rows open an editor', async () => {
  const live = defer();
  read.mockReturnValueOnce(live.pending);
  const remember = jest.fn();
  const prepare = jest.fn();
  product = { ...product, prepare, rememberVerifiedOrders: remember,
    readCachedOrders: jest.fn(() => ({ savedAt: Date.now(), offers: [order] })) };
  const tree = render();
  expect(hasOrder(tree, order.id)).toBe(true);
  expect(skeleton(tree)).toBe(false);
  expect(contains(tree, 'market.orders.cached')).toBe(true);
  expect(button(tree, 'market.create').disabled).toBe(true);
  const row = tree.find(candidate => candidate.key === order.id);
  if (!React.isValidElement<{ disabled: boolean; onPress: () => void }>(row)) throw new Error('Missing cached row');
  expect(row.props.disabled).toBe(true);
  row.props.onPress();
  expect(prepare).not.toHaveBeenCalled();
  invalidate();
  await settle();
  listSearch(render()).onChangeText('123');
  expect(hasOrder(render(), order.id)).toBe(true);
  expect(read).toHaveBeenCalledTimes(1);
  live.resolve({ ...initial, offers: [] });
  await settle();
  expect(contains(render(), 'market.orders.cached')).toBe(false);
  expect(contains(render(), 'market.orders.empty')).toBe(true);
  expect(hasOrder(render(), order.id)).toBe(false);
  expect(listSearch(render()).value).toBe('123');
  expect(remember).toHaveBeenCalledWith(account.id, account.address, []);
  row.props.onPress();
  expect(button(render(), 'market.create').disabled).toBe(false);
});

it('distinguishes a last-checked empty list from current confirmed empty and keeps Retry available offline', async () => {
  read.mockRejectedValueOnce(new Error('offline'));
  product = { ...product, readCachedOrders: jest.fn(() => ({ savedAt: Date.now(), offers: [] })) };
  invalidate();
  await settle();
  const offline = render();
  expect(contains(offline, 'market.orders.cachedEmpty')).toBe(true);
  expect(contains(offline, 'market.orders.empty')).toBe(false);
  expect(contains(offline, 'market.loadError')).toBe(true);
  button(offline, 'activity.retry').onPress?.();
  await settle();
  expect(hasOrder(render(), order.id)).toBe(true);
  expect(contains(render(), 'market.orders.cachedEmpty')).toBe(false);
});

it('keeps cache hydration and cache writes scoped to the current session', async () => {
  const earlier = defer();
  read.mockReturnValueOnce(earlier.pending);
  const remember = jest.fn();
  const readCachedOrders = jest.fn((id: string) =>
    id === account.id ? { savedAt: Date.now(), offers: [order] } : undefined);
  product = { ...product, rememberVerifiedOrders: remember, readCachedOrders };
  invalidate();
  await settle();
  const newAccount = { ...account, id: 'different-owner', networkId: 'stellar-mainnet' };
  const newScope = { account: newAccount, selectionRevision: 1 };
  read.mockResolvedValueOnce({ ...initial, offers: [] });
  expect(hasOrder(render(newScope), order.id)).toBe(false);
  invalidate(newScope);
  await settle();
  earlier.resolve(initial);
  await settle();
  expect(readCachedOrders).toHaveBeenCalledWith(newAccount.id, newAccount.address);
  expect(remember).toHaveBeenCalledTimes(1);
  expect(remember).toHaveBeenCalledWith(newAccount.id, newAccount.address, []);
});
