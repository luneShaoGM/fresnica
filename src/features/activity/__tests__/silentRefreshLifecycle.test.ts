import React from 'react';
import { Pressable, FlatList } from 'react-native';
import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import type { AccountRecord } from '@capabilities/account/types';
import type { HistoryProductDependencies } from '@capabilities/history/HistoryCacheHydration';
import { loadHistoryPage } from '@capabilities/history/loadHistoryPage';
import { loadHistoryOperationDetails } from '@capabilities/history/loadHistoryOperationDetails';
import type { HistoryPage, HistoryEntry } from '@capabilities/history/types';
import { ActivityScreen, ActivityContent } from '../ActivityScreen';
import { OperationDetailsScreen, type ActivityDetailListSeed } from '../OperationDetailsScreen';
jest.mock('@capabilities/history/loadHistoryWindow', () => ({
  ...jest.requireActual('@capabilities/history/loadHistoryWindow'),
  backfillHistory: jest.fn(async () => undefined),
}));
jest.mock('@capabilities/history/loadHistoryPage', () => ({ loadHistoryPage: jest.fn() }));
jest.mock('@capabilities/history/loadHistoryOperationDetails', () => ({ loadHistoryOperationDetails: jest.fn() }));
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
let mockSlots: Slot[] = [];
let mockCursor = 0;
let mockEffects: Array<() => void> = [];
const mockSameDeps = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
  a !== undefined && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
jest.mock('../../assets/tokenIconContext', () => ({ useTokenIconContext: () => ({ snapshot: { enabled: false, revision: 0, retryRevision: 0 } }) }));

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (factory: () => unknown) => factory(),
  useState: (initial: unknown) => {
    const index = mockCursor++;
    if (!mockSlots[index]) mockSlots[index] = { value: initial };
    return [
      mockSlots[index].value,
      (next: unknown) => {
        mockSlots[index].value = typeof next === 'function' ? next(mockSlots[index].value) : next;
      },
    ];
  },
  useRef: (value: unknown) => {
    const index = mockCursor++;
    if (!mockSlots[index]) mockSlots[index] = { value: { current: value } };
    return mockSlots[index].value;
  },
  useCallback: (callback: unknown, deps: readonly unknown[]) => {
    const index = mockCursor++;
    if (!mockSameDeps(mockSlots[index]?.deps, deps)) mockSlots[index] = { value: callback, deps };
    return mockSlots[index].value;
  },
  useEffect: (effect: () => (() => void) | undefined, deps: readonly unknown[]) => {
    const index = mockCursor++;
    if (mockSameDeps(mockSlots[index]?.deps, deps)) return;
    const previous = mockSlots[index]?.cleanup;
    mockSlots[index] = { deps };
    mockEffects.push(() => {
      previous?.();
      mockSlots[index].cleanup = effect();
    });
  },
}));

jest.mock('@fresnica/ui-native', () => ({ StateView: () => null, Button: () => null }));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => {
  const localization = jest.requireActual('../../../locale/localization').createLocalization('en');
  return { useLocalization: () => localization };
});

const account: AccountRecord = {
  id: 'a',
  address: 'GA',
  networkId: 'stellar-testnet',
  identityKind: 'classic',
  label: 'A',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const dependencies: HistoryProductDependencies = {
  networkId: account.networkId,
  now: () => new Date(0),
  cache: { getSnapshot: jest.fn(), replaceSnapshot: jest.fn(), clearPartition: jest.fn() },
  gateway: { loadAccountOperations: jest.fn(), loadOperation: jest.fn() },
};
const pageLoad = jest.mocked(loadHistoryPage);
const detailLoad = jest.mocked(loadHistoryOperationDetails);
const entry = (id: string): HistoryEntry => ({
  id,
  pagingToken: id,
  operationType: 'future',
  occurredAt: '2026-10-30T00:00:00Z',
  transactionHash: 'tx',
  sourceAccount: 'GA',
  kind: 'unsupported',
  reason: 'operation-type',
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
async function settle() {
  for (let i = 0; i < 15; i++) await Promise.resolve();
}
function effects() {
  const pending = mockEffects;
  mockEffects = [];
  pending.forEach(effect => effect());
}
const manualRefresh = jest.fn(async (): Promise<unknown> => undefined);
const diagnostic = jest.fn();
function activity(revision = 0, selectedAccount: AccountRecord = account) {
  mockCursor = 0;
  return ActivityScreen({
    account: selectedAccount,
    dependencies,
    active: true,
    invalidationRevision: revision,
    onOpenOperation: jest.fn(),
    onManualRefresh: manualRefresh,
    onRefreshDiagnostic: diagnostic,
  });
}
function detail(revision = 0, operationId = '1', initialListEntry?: ActivityDetailListSeed) {
  mockCursor = 0;
  return OperationDetailsScreen({
    account,
    accounts: [account],
    operationId,
    initialListEntry,
    dependencies,
    active: true,
    invalidationRevision: revision,
    onBack: jest.fn(),
    openExternalUrl: async () => undefined,
    copyPublicText: async () => undefined,
    projectExplorerUrl: () => undefined,
  });
}
function children(node: React.ReactNode): React.ReactElement<{
  children?: React.ReactNode;
  onLoadMore?: () => void;
  onPress?: () => void;
  refreshControl?: React.ReactElement<{ refreshing: boolean; onRefresh: () => void }>;
  ListHeaderComponent?: React.ReactNode;
  ListFooterComponent?: React.ReactNode;
}>[] {
  if (
    !React.isValidElement<{
      children?: React.ReactNode;
      onLoadMore?: () => void;
      ListHeaderComponent?: React.ReactNode;
      ListFooterComponent?: React.ReactNode;
    }>(node)
  )
    return [];
  return [
    node,
    ...React.Children.toArray([
      node.props.children,
      node.props.ListHeaderComponent,
      node.props.ListFooterComponent,
    ]).flatMap(children),
  ];
}
afterEach(() => {
  mockSlots.forEach(slot => slot.cleanup?.());
});
beforeEach(() => {
  mockSlots = [];
  mockCursor = 0;
  mockEffects = [];
  jest.clearAllMocks();
  pageLoad.mockReset();
  detailLoad.mockReset();
});
it('silently revalidates a paged activity list, blocks concurrent pagination, then publishes a changed head', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('1')], nextCursor: 'tail' });
  children(activity())
    .find(node => node.type === ActivityContent)
    ?.props.onLoadMore?.();
  await settle();
  const ready = mockSlots[0].value;
  expect(ready).toMatchObject({ entries: [entry('2'), entry('1')], nextCursor: 'tail' });
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toBe(ready);
  children(activity(1))
    .find(node => node.type === ActivityContent)
    ?.props.onLoadMore?.();
  expect(pageLoad).toHaveBeenCalledTimes(3);
  pending.resolve(head);
  await settle();
  expect(mockSlots[0].value).toBe(ready);
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('3'), entry('2')], nextCursor: 'new' });
  activity(2);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({
    entries: [entry('3'), entry('2'), entry('1')],
    nextCursor: 'tail',
    refreshing: false,
  });
  pageLoad.mockRejectedValueOnce(new Error('offline'));
  activity(3);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({
    entries: [entry('3'), entry('2'), entry('1')],
    stale: true,
    refreshFailed: true,
  });
});
it('prioritizes one manual refresh over background revalidation and ignores the retired response', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')] };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();

  const background = deferred<HistoryPage>();
  const foreground = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(background.promise).mockReturnValueOnce(foreground.promise);
  activity(1);
  effects();
  await settle();

  const frame = () => children(activity(1));
  const headerAction = () => (frame().find(node => node.type === HeaderActionButton)?.props as
    React.ComponentProps<typeof HeaderActionButton> | undefined)?.action;
  const pull = frame().find(node => node.type === FlatList)?.props.refreshControl;
  expect(headerAction()).toMatchObject({ busy: false });
  headerAction()?.onPress();
  pull?.props.onRefresh();
  await settle();
  expect(manualRefresh).toHaveBeenCalledTimes(1);
  expect(pageLoad).toHaveBeenCalledTimes(3);
  expect(headerAction()).toMatchObject({ busy: true });
  expect(frame().find(node => node.type === FlatList)?.props.refreshControl?.props.refreshing).toBe(true);

  background.resolve({ status: 'active', entries: [entry('retired')], nextCursor: 'retired-cursor' });
  await settle();
  expect(pageLoad).toHaveBeenCalledTimes(3);
  expect(mockSlots[0].value).toMatchObject({ entries: head.entries, refreshing: true });

  foreground.resolve({ status: 'active', entries: [entry('3'), ...head.entries] });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [entry('3'), ...head.entries], refreshing: false });
  expect(headerAction()).toMatchObject({ busy: false });
});

it('keeps earlier history when a new head has no overlap and only resumes online pagination after recovery', async () => {
  const older = [entry('2'), entry('1')];
  const newEntry = { ...entry('3'), occurredAt: '2026-10-31T00:00:00Z' };
  const replaceSnapshot = jest.mocked(dependencies.cache.replaceSnapshot);
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: older });
  activity();
  effects();
  await settle();
  expect(replaceSnapshot).toHaveBeenCalledTimes(1);

  const partial = { status: 'active', entries: [newEntry] } as const;
  pageLoad
    .mockResolvedValueOnce(partial)
    .mockResolvedValueOnce(partial)
    .mockResolvedValueOnce({ status: 'active', entries: [] });
  for (const revision of [1, 2, 3]) {
    activity(revision);
    effects();
    await settle();
    expect(mockSlots[0].value).toMatchObject({
      entries: [newEntry, ...older],
      stale: true,
      refreshFailed: false,
    });
    expect(mockSlots[0].value).not.toHaveProperty('nextCursor');
    expect(replaceSnapshot).toHaveBeenCalledTimes(1);
  }

  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [newEntry, older[0]], nextCursor: 'current' });
  activity(4);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({
    entries: [newEntry, ...older],
    nextCursor: 'current',
    stale: false,
    refreshFailed: false,
  });
  expect(replaceSnapshot).toHaveBeenCalledTimes(2);
});

it('keeps the previous history and cache when head catch-up reaches its page limit', async () => {
  const older = entry('1');
  jest.mocked(dependencies.cache.getSnapshot).mockReturnValueOnce({
    schemaVersion: 1,
    entries: [older],
    details: [],
    lastSuccessfulHorizonUpdateAt: new Date(0),
  });
  let id = 500;
  pageLoad.mockImplementation(async () => {
    const next = String(id--);
    return { status: 'active', entries: [entry(next)], nextCursor: next };
  });
  activity();
  effects();
  for (let page = 0; page < 120; page++) await settle();
  const state = mockSlots[0].value;
  expect(pageLoad).toHaveBeenCalledTimes(120);
  expect(state).toMatchObject({
    entries: [entry('500'), ...Array.from({ length: 119 }, (_, offset) => entry(String(499 - offset))), older],
    stale: true,
    refreshFailed: false,
  });
  expect(state).not.toHaveProperty('nextCursor');
  expect(dependencies.cache.replaceSnapshot).not.toHaveBeenCalled();
});

it('keeps restored history and its timestamp on the first incomplete online read', async () => {
  const cached = {
    schemaVersion: 1 as const,
    entries: [entry('2'), entry('1')],
    details: [],
    lastSuccessfulHorizonUpdateAt: new Date('2026-10-30T00:00:00Z'),
  };
  jest.mocked(dependencies.cache.getSnapshot).mockReturnValueOnce(cached);
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('3')] });
  activity();
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({
    entries: [entry('3'), ...cached.entries],
    lastSuccessfulHorizonUpdateAt: cached.lastSuccessfulHorizonUpdateAt,
    source: 'cache',
    stale: true,
    refreshFailed: false,
  });
  expect(dependencies.cache.replaceSnapshot).not.toHaveBeenCalled();
});

it('resets an inactive account result before loading a different account partition', async () => {
  pageLoad.mockResolvedValueOnce({ status: 'inactive' });
  activity();
  effects();
  await settle();
  expect(mockSlots[0].value).toEqual({ kind: 'inactive' });

  const selectedAccount = { ...account, id: 'b', address: 'GB', label: 'B' };
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(0, selectedAccount);
  effects();
  await settle();

  expect(mockSlots[0].value).toEqual({ kind: 'loading' });
  expect(pageLoad).toHaveBeenLastCalledWith(dependencies, selectedAccount);
  pending.resolve({ status: 'active', entries: [entry('3')] });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'ready', entries: [entry('3')] });
});
it('never merges old account rows into a new account with an overlapping operation ID', async () => {
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('shared'), entry('old-only')] });
  activity();
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'ready', entries: [entry('shared'), entry('old-only')] });

  const selectedAccount = { ...account, id: 'b', address: 'GB', label: 'B' };
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('shared')] });
  activity(0, selectedAccount);
  effects();
  await settle();

  expect(mockSlots[0].value).toMatchObject({ kind: 'ready', entries: [entry('shared')] });
});
it('keeps inactive activity mounted during polling and updates it on activation', async () => {
  pageLoad.mockResolvedValueOnce({ status: 'inactive' });
  activity();
  effects();
  await settle();
  const ready = mockSlots[0].value;
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toBe(ready);
  pending.resolve({ status: 'inactive' });
  await settle();
  expect(mockSlots[0].value).toBe(ready);
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [] });
  activity(2);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'ready', entries: [] });
});
it('publishes an empty unpaginated head instead of preserving obsolete rows', async () => {
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('1')] });
  activity();
  effects();
  await settle();
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [] });
  activity(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [] });
});
it('keeps live operation details steady through revalidation and rejects a previous operation response', async () => {
  const result = { status: 'ready' as const, entry: entry('1') };
  detailLoad.mockResolvedValueOnce(result);
  detail();
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result, refreshing: false, stale: false });
  const pending = deferred<typeof result>();
  detailLoad.mockReturnValueOnce(pending.promise);
  detail(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result, refreshing: true });
  pending.resolve(result);
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result, refreshing: false });
  const old = deferred<typeof result>();
  detailLoad.mockReturnValueOnce(old.promise);
  detail(2);
  effects();
  await settle();
  detailLoad.mockResolvedValueOnce({ status: 'not-found' });
  detail(2, '2');
  effects();
  await settle();
  old.resolve(result);
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'not-found' } });
});
it('retains details with honest failure state until a retry succeeds', async () => {
  const result = { status: 'ready' as const, entry: entry('1') };
  detailLoad.mockResolvedValueOnce(result);
  detail();
  effects();
  await settle();
  detailLoad.mockRejectedValueOnce(new Error('offline'));
  detail(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result, stale: true, refreshFailed: true });
  detailLoad.mockResolvedValueOnce(result);
  detail(2);
  effects();
  expect(mockSlots[0].value).toMatchObject({ result, refreshing: true });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result, stale: false, refreshFailed: false });
});

it('retires an interrupted pagination result while preserving rows through the new head check', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  const old = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(old.promise);
  children(activity())
    .find(node => node.type === ActivityContent)
    ?.props.onLoadMore?.();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ loadingMore: true });
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [entry('2')], loadingMore: false, refreshing: false });
  old.resolve({ status: 'active', entries: [entry('1')], nextCursor: 'tail' });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [entry('2')], nextCursor: 'head' });
  pending.resolve(head);
  await settle();
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('1')] });
  children(activity(1))
    .find(node => node.type === ActivityContent)
    ?.props.onLoadMore?.();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [entry('2'), entry('1')], loadingMore: false });
});
it('keeps a no-cache operation error visible during automatic retries', async () => {
  detailLoad.mockRejectedValueOnce(new Error('offline'));
  detail();
  effects();
  await settle();
  const failed = mockSlots[0].value;
  const pending = deferred<{ status: 'not-found' }>();
  detailLoad.mockReturnValueOnce(pending.promise);
  detail(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toBe(failed);
  pending.resolve({ status: 'not-found' });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'loaded', result: { status: 'not-found' } });
});

it('coalesces automatic invalidation behind an explicit manual refresh without duplicate reads', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  const old = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(old.promise);
  const root = activity();
  const scroll = children(root).find(node => node.type === FlatList);
  const { refreshControl } = scroll?.props as { refreshControl: React.ReactElement<{ onRefresh: () => void }> };
  refreshControl.props.onRefresh();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ refreshing: true });
  pageLoad.mockResolvedValueOnce(head);
  activity(1);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ refreshing: true, entries: [entry('2')] });
  expect(pageLoad).toHaveBeenCalledTimes(2);
  old.resolve(head);
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'ready', refreshing: false });
});

function pagination(revision = 0) {
  const content = children(activity(revision)).find(node => node.type === ActivityContent);
  if (!content) throw new Error('Expected activity content');
  const props = content.props as React.ComponentProps<typeof ActivityContent>;
  const button = children(ActivityContent({ ...props, listChrome: 'footer' })).find(node => node.type === Pressable);
  if (!button) throw new Error('Expected pagination button');
  return {
    props: button.props as {
      disabled: boolean;
      accessibilityState: { disabled: boolean; busy: boolean };
      style: (state: { pressed: boolean }) => unknown[];
      onPress: () => void;
    },
    disabledStyle: props.styles.disabled,
  };
}
it('keeps pagination appearance steady during background head reads while internally blocking duplicate requests', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  const ready = mockSlots[0].value;
  expect(pagination().props.disabled).toBe(false);
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(1);
  effects();
  await settle();
  const checking = pagination(1);
  expect(checking.props.disabled).toBe(false);
  expect(checking.props.accessibilityState).toEqual({ disabled: false, busy: false });
  expect(checking.props.style({ pressed: false })).not.toContain(checking.disabledStyle);
  const calls = pageLoad.mock.calls.length;
  checking.props.onPress();
  expect(pageLoad).toHaveBeenCalledTimes(calls);
  expect(mockSlots[0].value).toBe(ready);
  pending.resolve(head);
  await settle();
  expect(pagination(1).props.disabled).toBe(false);
  expect(pagination(1).props.accessibilityState).toEqual({ disabled: false, busy: false });
  expect(mockSlots[0].value).toBe(ready);
  pageLoad.mockResolvedValueOnce({ status: 'active', entries: [entry('1')] });
  pagination(1).props.onPress();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: [entry('2'), entry('1')] });
});
it('keeps pagination blocked for the latest head read and clears busy on failure and recovery', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  const old = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(old.promise);
  activity(1);
  effects();
  await settle();
  const pending = deferred<HistoryPage>();
  pageLoad.mockReturnValueOnce(pending.promise);
  activity(2);
  effects();
  await settle();
  old.resolve(head);
  await settle();
  expect(pagination(2).props.accessibilityState).toEqual({ disabled: false, busy: false });
  pending.resolve(head);
  await settle();
  expect(pagination(2).props.disabled).toBe(false);
  pageLoad.mockRejectedValueOnce(new Error('offline'));
  activity(3);
  effects();
  await settle();
  expect(pagination(3).props.accessibilityState).toEqual({ disabled: true, busy: false });
  pageLoad.mockResolvedValueOnce(head);
  activity(4);
  effects();
  await settle();
  expect(pagination(4).props.accessibilityState).toEqual({ disabled: false, busy: false });
});

it('resumes a pending background fill after an unchanged head instead of stopping at the first page', async () => {
  const windowModule = jest.requireMock('@capabilities/history/loadHistoryWindow') as { backfillHistory: jest.Mock };
  const waiting = deferred<void>();
  windowModule.backfillHistory.mockClear();
  windowModule.backfillHistory.mockReturnValueOnce(waiting.promise).mockResolvedValueOnce(undefined);
  const head: HistoryPage = { status: 'active', entries: [entry('2')], nextCursor: 'head' };
  pageLoad.mockResolvedValueOnce(head).mockResolvedValueOnce(head);
  activity();
  effects();
  await settle();
  expect(windowModule.backfillHistory).toHaveBeenCalledTimes(1);
  activity(1);
  effects();
  await settle();
  expect(windowModule.backfillHistory).toHaveBeenCalledTimes(2);
  waiting.resolve();
  await settle();
});


it('does not misreport an in-flight node probe or retired read as a failed network, and retries on recovery', async () => {
  const head: HistoryPage = { status: 'active', entries: [entry('2')] };
  pageLoad.mockResolvedValueOnce(head);
  activity(); effects(); await settle();
  pageLoad.mockRejectedValueOnce(new NodeReadError('checking'));
  activity(1); effects(); await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: head.entries, stale: true, refreshFailed: false });
  expect(diagnostic).toHaveBeenCalledWith('node-read-checking', 'revalidate');
  manualRefresh.mockResolvedValueOnce(false);
  const action = children(activity(1)).find(node => node.type === HeaderActionButton)?.props as React.ComponentProps<typeof HeaderActionButton>;
  action.action.onPress(); await settle();
  expect(pageLoad).toHaveBeenCalledTimes(2);
  expect(mockSlots[0].value).toMatchObject({ entries: head.entries, stale: true, refreshing: false, refreshFailed: false });
  pageLoad.mockResolvedValueOnce(head);
  activity(2); effects(); await settle();
  expect(mockSlots[0].value).toMatchObject({ stale: false, refreshFailed: false });
  pageLoad.mockRejectedValueOnce(new NodeReadError('timeout'));
  activity(3); effects(); await settle();
  expect(mockSlots[0].value).toMatchObject({ entries: head.entries, stale: true, refreshFailed: true });
  expect(diagnostic).toHaveBeenCalledWith('node-read-timeout', 'revalidate');
});


it('opens an exact newly observed list row without a detail cache, preserves it on node cooldown, then verifies online', async () => {
  const seed = { accountId: account.id, accountAddress: account.address, networkId: account.networkId, entry: entry('1') };
  const pending = deferred<{ status: 'ready'; entry: HistoryEntry }>();
  detailLoad.mockRejectedValueOnce(new NodeReadError('cooldown'));
  detail(0, '1', seed);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'ready', entry: seed.entry }, source: 'cache', stale: true, refreshFailed: true });
  expect(dependencies.cache.replaceSnapshot).not.toHaveBeenCalled();
  detailLoad.mockReturnValueOnce(pending.promise);
  detail(1, '1', seed);
  effects();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'ready', entry: seed.entry }, refreshing: true });
  pending.resolve({ status: 'ready', entry: seed.entry });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'ready', entry: seed.entry }, source: 'online', stale: false, refreshFailed: false });
});

it('hydrates an exact cached list row even if this operation detail was never opened', async () => {
  jest.mocked(dependencies.cache.getSnapshot).mockReturnValueOnce({ schemaVersion: 1, entries: [entry('1')], details: [], lastSuccessfulHorizonUpdateAt: new Date(0) });
  detailLoad.mockRejectedValueOnce(new NodeReadError('cooldown'));
  detail();
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'ready', entry: entry('1') }, stale: true, refreshFailed: true });
  expect(dependencies.cache.replaceSnapshot).not.toHaveBeenCalled();
});

it.each(['accountId', 'accountAddress', 'networkId', 'entry'])('does not show a list seed with mismatched %s', async key => {
  const seed: ActivityDetailListSeed = { accountId: account.id, accountAddress: account.address, networkId: account.networkId, entry: entry('1') };
  const wrong = { ...seed, [key]: key === 'entry' ? entry('2') : 'other' };
  detailLoad.mockRejectedValueOnce(new NodeReadError('cooldown'));
  detail(0, '1', wrong);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'error' });
  expect(dependencies.cache.replaceSnapshot).not.toHaveBeenCalled();
});

it.each(['not-found', 'not-associated'] as const)('authoritative %s supersedes an exact list fallback', async status => {
  const seed = { accountId: account.id, accountAddress: account.address, networkId: account.networkId, entry: entry('1') };
  detailLoad.mockResolvedValueOnce({ status });
  detail(0, '1', seed);
  effects();
  expect(mockSlots[0].value).toMatchObject({ result: { status: 'ready', entry: seed.entry }, stale: true });
  await settle();
  expect(mockSlots[0].value).toMatchObject({ result: { status }, stale: false });
  detailLoad.mockRejectedValueOnce(new NodeReadError('cooldown'));
  detail(1, '1', seed);
  effects();
  await settle();
  expect(mockSlots[0].value).toMatchObject({ kind: 'error' });
});
