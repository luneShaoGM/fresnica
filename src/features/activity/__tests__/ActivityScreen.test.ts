import { AppIcon } from '@ui/components/AppIcon';
import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { PrimaryTabHeader } from '@ui/components/Header';
import { createPrimaryTabStyles } from '@ui/components/Header/styles';
import React, { useEffect, useState } from 'react';
import { Text, FlatList, StyleSheet, type ViewStyle } from 'react-native';
import { AccountIdentityCard, Screen } from '@ui/components';
import { WalletAvatarFrame } from '@ui/components/WalletAvatarFrame';
import { ActivitySymbol } from '../ActivityAvatar';
import { ActivityFiltersSheet, type ActivityDisplayFilters } from '../ActivityFiltersSheet';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { TokenAssetPair } from '../../assets/TokenAssetPair';

import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { NativeButton } from '@ui/components/NativeButton';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';

import type { ClaimableProduct } from '../../../capabilities/claimable/createClaimableProduct';
import type { ClaimRisk } from '../../../capabilities/claimable/records';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { HistoryProductDependencies } from '../../../capabilities/history/HistoryCacheHydration';
import { loadHistoryPage } from '../../../capabilities/history/loadHistoryPage';
import type { HistoryEntry } from '../../../capabilities/history/types';
import { effectsRecord, effectsSource } from '../../../capabilities/history/__tests__/claimableEffects.fixtures';
import { HISTORY_CACHE_SCHEMA_VERSION } from '../../../capabilities/history/HistoryCacheRepository';
import { createLocalization } from '../../../locale/localization';
import { defaultTheme } from '../../../ui/theme';
import { ActivityContent, ActivityRow, ActivityScreen, StatePanel } from '../ActivityScreen';
import { createActivityReadyState, createCachedActivityReadyState, failActivityRefresh } from '../activityReadModel';
import { createStyles } from '../styles';

jest.mock('@fresnica/ui-native', () => ({
  Field: () => null,
  Button: () => null,
}));

jest.mock('../../assets/tokenIconContext', () => ({ useTokenIconContext: () => ({ snapshot: { enabled: false, revision: 0, retryRevision: 0 } }) }));

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useCallback: (callback: unknown) => callback,
    useEffect: jest.fn(),
    useMemo: (factory: () => unknown) => factory(),
    useRef: (initial: unknown) => ({ current: initial }),
    useState: jest.fn(),
  };
});
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => {
  const actual = jest.requireActual('../../../locale/localization') as typeof import('../../../locale/localization');
  return {
    useLocalization: () => actual.createLocalization('en'),
  };
});

jest.mock('../../../capabilities/history/loadHistoryPage', () => ({
  loadHistoryPage: jest.fn(),
}));

const mockedUseState = useState as unknown as jest.Mock;
const mockedUseEffect = useEffect as unknown as jest.Mock;
const mockedLoadHistoryPage = loadHistoryPage as jest.MockedFunction<typeof loadHistoryPage>;
const now = new Date('2026-09-21T00:00:00.000Z');
const account: AccountRecord = {
  id: 'account-a',
  address: 'GACCOUNT-A',
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Primary',
  sortOrder: 0,
  hidden: false,
  createdAt: now,
  updatedAt: now,
};
const dependencies = {
  now: () => now,
} as unknown as HistoryProductDependencies;

function unsupported(id: string): HistoryEntry {
  return {
    id,
    pagingToken: id,
    operationType: 'future_operation',
    occurredAt: '2026-09-21T00:00:00Z',
    transactionHash: `tx-${id}`,
    sourceAccount: 'GSOURCE',
    kind: 'unsupported',
    reason: 'operation-type',
  };
}
function trustline(id: string, code = 'USD'): HistoryEntry {
  return {
    id,
    pagingToken: id,
    operationType: 'change_trust',
    occurredAt: '2026-09-21T00:00:00Z',
    transactionHash: `tx-${id}`,
    sourceAccount: 'GTRUSTOR',
    kind: 'change-trust',
    asset: { kind: 'credit', code, issuer: 'GISSUER' },
    limit: '100.0000000',
    participants: [
      { role: 'trustor', identity: 'GTRUSTOR' },
      { role: 'issuer', identity: 'GISSUER' },
    ],
  };
}

type NodeProps = Readonly<{
  data?: readonly HistoryEntry[];
  initialNumToRender?: number;
  removeClippedSubviews?: boolean;
  windowSize?: number;
  renderItem?: (input: { item: HistoryEntry; index: number }) => React.ReactNode;
  style?: unknown;
  resizeMode?: string;
  accessibilityHint?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: Readonly<{ selected?: boolean }>;
  autoCapitalize?: string;
  autoCorrect?: boolean;
  children?: React.ReactNode;
  ListHeaderComponent?: React.ReactNode;
  ListFooterComponent?: React.ReactNode;
  label?: string;
  size?: string;
  variant?: string;
  value?: string;
  entries?: readonly HistoryEntry[];
  state?: unknown;
  entry?: HistoryEntry;
  source?: string;
  message?: string;
  onChangeText?: (value: string) => void;
  onPress?: () => void;
  onApply?: (value: ActivityDisplayFilters) => void;
  onClose?: () => void;
  initial?: ActivityDisplayFilters;
  assets?: readonly string[];
  title?: string;
  name?: string;
  secondary?: string;
  identity?: string;
  asset?: { kind: string };
  small?: boolean;
  native?: boolean;
  timeFormatter?: Intl.DateTimeFormat;
  onOpen?: () => void;
}>;

function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach([node.props.children, node.props.ListHeaderComponent, node.props.ListFooterComponent], child =>
    visit(child, callback),
  );
}

function findElement(
  root: React.ReactNode,
  predicate: (element: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps> | undefined {
  let match: React.ReactElement<NodeProps> | undefined;
  visit(root, element => {
    if (!match && predicate(element)) match = element;
  });
  return match;
}

function renderScreen(
  entries: readonly HistoryEntry[],
  filter = 'all',
  searchText = '',
  identityNames?: ReadonlyMap<string, string>,
  showHidden = false,
  hiddenAssets: ReadonlySet<string> = new Set(),
  showHiddenAssets = false,
  managingAssets = false,
  selectedAccount: AccountRecord = account,
  showFailed = false,
  hideDust = true,
  claimables?: ClaimableProduct,
  claimableRisk?: Readonly<{ product: ClaimableProduct; accountId: string; networkId: string; address: string; risk: ReadonlyMap<string, ClaimRisk> }>,
) {
  const setters = Array.from({ length: 12 }, () => jest.fn());
  const values = [
    { kind: 'ready' as const, ...createActivityReadyState({ entries, nextCursor: 'cursor-1' }) },
    filter,
    searchText,
    false,
    showHidden || showHiddenAssets,
    hiddenAssets,
    showFailed,
    managingAssets,
    {},
    now,
    hideDust,
    claimableRisk,
  ];
  let call = 0;
  mockedUseState.mockImplementation((initial: unknown) => {
    const index = call;
    call += 1;
    return [values[index] ?? initial, setters[index]];
  });

  return {
    root: ActivityScreen({
      account: selectedAccount,
      identityNames,
      dependencies,
      claimables,
      active: true,
      onOpenOperation: jest.fn(),
      onManualRefresh: jest.fn(async () => undefined),
      invalidationRevision: 0,
    }),
    setters,
  };
}

describe('ActivityScreen filter/search closure', () => {
  it('uses the Tab Bar bottom inset and only a small list-end scroll cushion', () => {
    const { root } = renderScreen([trustline('trustline-1')]);
    expect(root.type).toBe(Screen);
    expect(root.props.safeAreaEdges).toEqual(['top', 'right', 'left']);
    expect(createStyles(defaultTheme).listContent.paddingBottom).toBe(defaultTheme.spacing.sm);
  });

  beforeEach(() => {
    mockedUseState.mockReset();
    mockedUseEffect.mockReset();
    mockedLoadHistoryPage.mockReset();
  });
  it('keeps the top bar free of a wallet caption and spaces the action icons', () => {
    const { root } = renderScreen([]);
    expect(findElement(root, element => element.type === PrimaryTabHeader)?.props.title).toBeDefined();
    expect(createPrimaryTabStyles(defaultTheme).actions).toMatchObject({ gap: defaultTheme.spacing.sm });
    const trigger = findElement(root, element => element.type === HeaderActionButton &&
      (element.props as React.ComponentProps<typeof HeaderActionButton>).action.label === 'Filter activity');
    expect(trigger).toBeDefined();
    const button = HeaderActionButton(trigger!.props as React.ComponentProps<typeof HeaderActionButton>);
    const style = button.props.style as (state: { pressed: boolean }) => ViewStyle[];
    expect(StyleSheet.flatten(style({ pressed: false }))).toMatchObject({
      backgroundColor: 'transparent', minWidth: 44, minHeight: 44,
    });
    const renderIcon = button.props.children as (state: { pressed: boolean }) => React.ReactNode;
    const pressed = findElement(renderIcon({ pressed: true }), element =>
      StyleSheet.flatten(element.props.style as ViewStyle)?.backgroundColor === defaultTheme.colors.actionPrimarySubtle,
    );
    expect(pressed).toBeDefined();
    expect(findElement(root, element => element.type === SelectableChip)?.props).toMatchObject({ appearance: 'filter' });
  });

  it('omits the account name and address above the activity list, even with no matching rows', () => {
    const address = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
    const draw = (label: string) =>
      renderScreen([], 'payments', 'nothing-matches', undefined, false, new Set(), false, false, {
        ...account, label, address,
      }).root;
    const visible = (label: string, expected: string) =>
      findElement(draw(label), node => node.type === Text && node.props.children === expected);
    expect(visible('Savings', 'Account: Savings')).toBeUndefined();
    expect(visible(' ', 'Account: GA5Z...KZVN')).toBeUndefined();
    expect(visible('Savings', 'Savings')).toBeUndefined();
  });

  it('opens a compact filter sheet while keeping search and the default list uncluttered', () => {
    const { root, setters } = renderScreen([trustline('trustline-1'), unsupported('other-1')]);
    const list = findElement(root, element => element.type === FlatList);
    const search = findElement(list?.props.ListHeaderComponent, element => element.type === ListSearchField);
    expect(
      findElement(
        list?.props.ListHeaderComponent,
        element => element.props.accessibilityLabel === 'Show dust activity',
      ),
    ).toBeDefined();
    expect(search?.props).toMatchObject({
      label: 'Search activity',
      placeholder: 'Search activity',
      accessibilityHint: 'Search only the activity currently loaded on this device.',
    });
    search?.props.onChangeText?.('GISSUER');
    expect(setters[2]).toHaveBeenCalledWith('GISSUER');
    const filterAction = findElement(root, element => element.type === HeaderActionButton &&
      (element.props as React.ComponentProps<typeof HeaderActionButton>).action.label === 'Filter activity');
    (filterAction?.props as React.ComponentProps<typeof HeaderActionButton> | undefined)?.action.onPress();
    expect(setters[7]).toHaveBeenCalledWith(true);
    expect(findElement(root, element => element.props.label === 'Hide technical records')).toBeUndefined();
    expect(findElement(root, element => element.type === ActivityFiltersSheet)).toBeUndefined();
    const opened = renderScreen([trustline('trustline-1')], 'all', '', undefined, false, new Set(), false, true);
    const sheet = findElement(opened.root, element => element.type === ActivityFiltersSheet);
    sheet?.props.onApply?.({
      type: 'trustlines',
      showHidden: true,
      hideDust: true,
      showFailed: true,
      hiddenAssets: new Set(),
      quantity: {},
    });
    expect(opened.setters[1]).toHaveBeenCalledWith('trustlines');
    expect(opened.setters[4]).toHaveBeenCalledWith(true);
    expect(opened.setters[6]).toHaveBeenCalledWith(true);
    expect(opened.setters[7]).toHaveBeenCalledWith(false);
    expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
  });

  it('filters only the loaded set by the same search and filter state', () => {
    const { root } = renderScreen(
      [trustline('trustline-1', 'USD'), trustline('trustline-2', 'EUR'), unsupported('other-1')],
      'trustlines',
      'usd',
    );
    const content = findElement(root, element => element.type === ActivityContent);

    expect(content?.props.entries?.map(entry => entry.id)).toEqual(['trustline-1']);
  });

  it.each(['search-first', 'filter-first'])('combines the live search and filter controls: %s', order => {
    const entries = [trustline('target', 'USD'), trustline('other-asset', 'EUR'), unsupported('usd-other-type')];
    let filter = 'all';
    let query = '';
    const search = () => {
      const { root, setters } = renderScreen(entries, filter, query, undefined, true);
      findElement(root, element => element.type === ListSearchField)?.props.onChangeText?.('usd');
      expect(setters[2]).toHaveBeenCalledWith('usd');
      for (const index of [1, 4, 5, 6, 8, 10]) expect(setters[index]).not.toHaveBeenCalled();
      query = setters[2].mock.lastCall[0];
    };
    const apply = () => {
      const { root, setters } = renderScreen(entries, filter, query, undefined, true, new Set(), false, true);
      findElement(root, element => element.type === ActivityFiltersSheet)?.props.onApply?.({
        type: 'trustlines', showHidden: true, showFailed: false, hideDust: true, hiddenAssets: new Set(), quantity: {},
      });
      expect(setters[1]).toHaveBeenCalledWith('trustlines');
      expect(setters[2]).not.toHaveBeenCalled();
      filter = setters[1].mock.lastCall[0];
    };
    if (order === 'search-first') {
      search();
      apply();
    } else {
      apply();
      search();
    }
    const { root } = renderScreen(entries, filter, query, undefined, true);
    expect(findElement(root, element => element.type === ActivityContent)?.props.entries?.map(x => x.id))
      .toEqual(['target']);
    expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
  });

  it('resets query state only for account/network partition changes', () => {
    const { setters } = renderScreen([trustline('trustline-1')], 'trustlines', 'usd');
    const resetEffect = mockedUseEffect.mock.calls.find(
      ([, effectDeps]) =>
        Array.isArray(effectDeps) &&
        effectDeps.length === 2 &&
        effectDeps[0] === account.address &&
        effectDeps[1] === account.networkId,
    );

    expect(resetEffect?.[1]).toEqual([account.address, account.networkId]);
    resetEffect?.[0]();

    expect(setters[1]).toHaveBeenCalledWith('all');
    expect(setters[2]).toHaveBeenCalledWith('');
  });

  it('exposes retry actions as independently accessible buttons', () => {
    const onAction = jest.fn();
    const panel = StatePanel({
      title: 'Unable to load activity',
      message: 'Activity could not be loaded.',
      action: 'Try again',
      onAction,
      styles: createStyles(defaultTheme),
    });
    const retry = findElement(panel, element => element.type === NativeButton);

    expect(retry?.props).toMatchObject({ label: 'Try again', size: 'sm', variant: 'secondary' });
    retry?.props.onPress?.();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('does not reserve room for a missing state description', () => {
    const panel = StatePanel({ title: 'No activity yet', styles: createStyles(defaultTheme) });
    expect(React.Children.toArray(panel.props.children)).toHaveLength(1);
    expect(React.Children.toArray(panel.props.children)[0]).toMatchObject({ props: { children: 'No activity yet' } });
  });

  it('uses a shared list placeholder for cold history reads, but not for list footer chrome', () => {
    const localization = createLocalization('en');
    const common = {
      state: { kind: 'loading' as const },
      entries: [],
      onLoadMore: jest.fn(),
      onOpenOperation: jest.fn(),
      t: localization.t,
      formatNumber: localization.formatNumber,
      dateFormatter: new Intl.DateTimeFormat('en-US'),
      timeFormatter: new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }),
      indicatorColor: defaultTheme.colors.actionPrimaryPressed,
      styles: createStyles(defaultTheme),
    };
    expect(ActivityContent(common)).toEqual(
      React.createElement(ListLoadingPlaceholder, {
        title: localization.t('activity.state.loadingTitle'),
      }),
    );
    expect(ActivityContent({ ...common, listChrome: 'footer' })).toBeNull();
  });

  it('identifies an uncached history read failure without claiming the device is offline', () => {
    const localization = createLocalization('en');
    const root = ActivityContent({
      state: { kind: 'offline-empty' },
      entries: [],
      onLoadMore: jest.fn(),
      onOpenOperation: jest.fn(),
      t: localization.t,
      formatNumber: localization.formatNumber,
      dateFormatter: new Intl.DateTimeFormat('en-US'),
      timeFormatter: new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }),
      indicatorColor: defaultTheme.colors.actionPrimaryPressed,
      styles: createStyles(defaultTheme),
    });
    const panel = root as React.ReactElement<React.ComponentProps<typeof StatePanel>>;
    expect(panel.props.title).toBe('Unable to load activity');
    expect(panel.props.message).toBe(
      'Unable to load activity. Check your connection and refresh, or try another network node in Settings.',
    );
    expect(panel.props.action).toBeUndefined();
  });
  it('keeps a retry action while stale cached history remains visible', () => {
    const localization = createLocalization('en');
    const entry = trustline('cached-1');
    const cached = createCachedActivityReadyState({
      schemaVersion: HISTORY_CACHE_SCHEMA_VERSION,
      entries: [entry],
      lastSuccessfulHorizonUpdateAt: now,
      details: [],
    });
    const failed = { kind: 'ready' as const, ...failActivityRefresh(cached) };
    const root = ActivityContent({
      state: failed,
      entries: [entry],
      onLoadMore: jest.fn(),
      onOpenOperation: jest.fn(),
      t: localization.t,
      formatNumber: localization.formatNumber,
      dateFormatter: new Intl.DateTimeFormat('en-US'),
      timeFormatter: new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }),
      indicatorColor: defaultTheme.colors.actionPrimaryPressed,
      styles: createStyles(defaultTheme),
    });
    expect(textValues(root)).toContain('Unable to refresh activity.');
    expect(findElement(root, element => element.props.entry?.id === 'cached-1')).toBeDefined();
  });

  it('distinguishes no-match from empty history and preserves manual load-more', () => {
    const localization = createLocalization('en');
    const styles = createStyles(defaultTheme);
    const onLoadMore = jest.fn();
    const ready = {
      kind: 'ready' as const,
      ...createActivityReadyState({
        entries: [unsupported('loaded-1')],
        nextCursor: 'cursor-1',
      }),
    };
    const common = {
        onLoadMore,
      onOpenOperation: jest.fn(),
      t: localization.t,
      formatNumber: localization.formatNumber,
      dateFormatter: new Intl.DateTimeFormat('en-US'),
      timeFormatter: new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }),
      indicatorColor: defaultTheme.colors.actionPrimaryPressed,
      styles,
    };
    const noMatch = ActivityContent({ ...common, state: ready, entries: [] });
    const noMatchPanel = findElement(noMatch, element => element.props.title === 'No activity found');
    const loadOlder = findElement(noMatch, element => element.props.accessibilityLabel === 'Load older activity');

    expect(noMatchPanel?.props.message).toBe('Search only the activity currently loaded on this device.');
    expect(findElement(ActivityContent({ ...common, state: { ...ready, nextCursor: undefined }, entries: [] }), element => element.props.title === 'No activity found')?.props.message).toBeUndefined();
    expect(loadOlder?.props.accessibilityRole).toBe('button');
    loadOlder?.props.onPress?.();
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    const empty = ActivityContent({
      ...common,
      state: { kind: 'ready', ...createActivityReadyState({ entries: [] }) },
      entries: [],
    });
    expect(findElement(empty, element => element.props.title === 'No activity yet')?.props.message).toBeUndefined();
    expect(findElement(empty, element => element.props.title === 'No activity found')).toBeUndefined();
  });
});

function textValues(root: React.ReactNode): string[] {
  const values: string[] = [];
  visit(root, element => {
    if (element.type === Text) values.push(React.Children.toArray(element.props.children).join(''));
  });
  return values;
}
const rowProps = () => ({
  formatNumber: createLocalization('en').formatNumber,
  t: createLocalization('en').t,
  timeFormatter: new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
  }),
  styles: createStyles(defaultTheme),
  onOpen: jest.fn(),
});
const payment: HistoryEntry = {
  ...unsupported('payment'),
  kind: 'payment',
  operationType: 'payment',
  direction: 'incoming',
  amount: '12.3456789',
  asset: { kind: 'native', code: 'XLM' },
  counterparty: 'GCOUNTERPARTY',
  occurredAt: '2026-09-21T12:34:56Z',
  participants: [
    { role: 'sender', identity: 'GCOUNTERPARTY' },
    { role: 'recipient', identity: 'GACCOUNT-A' },
  ],
};
it('renders account subject, operation with local seconds, and separate amount/asset under one accessible action', () => {
  const props = rowProps();
  const root = ActivityRow({ ...props, entry: payment, identityNames: new Map([['GCOUNTERPARTY', 'Alice']]) });
  const card = findElement(root, element => element.type === AccountIdentityCard);
  expect(card?.props.name).toBe('Alice');
  expect(card?.props.secondary).toBe(`Received · ${props.timeFormatter.format(new Date(payment.occurredAt))}`);
  expect(textValues(root)).toEqual(['+12.3456789', 'XLM']);
  const avatar = findElement(root, element => element.type === TokenAssetIcon);
  expect(avatar?.props).toMatchObject({ small: true, asset: { kind: 'native', code: 'XLM' } });
  expect(root.props.accessibilityLabel).toContain('Alice');
  expect(root.props.accessibilityLabel).toContain('12:34:56');
  root.props.onPress?.();
  expect(props.onOpen).toHaveBeenCalledTimes(1);
});
it('uses the token and account avatar frame for contract and fallback rows', () => {
  const props = rowProps();
  const contract: HistoryEntry = {
    ...unsupported('contract'),
    kind: 'contract',
    operationType: 'invoke_host_function',
    successful: true,
    hostFunction: 'invoke',
    contractId: 'C' + 'A'.repeat(55),
  };
  const contractRow = ActivityRow({ ...props, entry: contract });
  const symbol = findElement(contractRow, element => element.type === ActivitySymbol);
  expect(symbol?.props).toMatchObject({ document: true });
  const document = ActivitySymbol({ document: true });
  expect(document.type).toBe(WalletAvatarFrame);
  expect(document.props.size).toBe(40);
  const fallback = ActivityRow({ ...props, entry: unsupported('future') });
  const fallbackFrame = findElement(fallback, element => element.type === WalletAvatarFrame);
  expect(fallbackFrame?.props.size).toBe(40);
  expect(findElement(fallbackFrame, element => element.type === AppIcon)?.props).toMatchObject({ name: 'wallet' });
  expect(StyleSheet.flatten(WalletAvatarFrame(document.props).props.style)).toMatchObject({
    height: 40, width: 40, borderRadius: 10,
  });
  expect(StyleSheet.flatten(WalletAvatarFrame(document.props).props.style).borderWidth).toBeUndefined();
});

it('shows trustline asset and removal text without a monetary column, and leaves unsupported rows navigable', () => {
  const props = rowProps();
  const trust = trustline('trust');
  const removed = { ...trust, limit: '0.0000000' } as HistoryEntry;
  const root = ActivityRow({ ...props, entry: removed });
  expect(textValues(root)).toEqual(['USD', expect.stringContaining('Trustline removed · ')]);
  const frame = findElement(root, element => element.props.style === props.styles.assetFrame);
  expect(frame?.props.style).toEqual({ width: 40, height: 40, flexShrink: 0 });
  expect(findElement(root, element => element.type === TokenAssetIcon)?.props.resizeMode).toBe('cover');
  expect(findElement(root, element => element.type === AccountIdentityCard)).toBeUndefined();
  const unknown = ActivityRow({ ...props, entry: unsupported('unknown') });
  expect(textValues(unknown)).toEqual([
    'Operation: future_operation',
    expect.stringContaining('This operation is recorded'),
  ]);
  unknown.props.onPress?.();
  expect(props.onOpen).toHaveBeenCalledTimes(1);
});
it('updates local-name search without history I/O and uses seconds in the screen formatter', () => {
  const names = new Map([['GCOUNTERPARTY', 'Alice']]);
  let root = renderScreen([payment], 'all', 'Alice', names).root;
  expect(findElement(root, element => element.type === ActivityContent)?.props.entries).toEqual([payment]);
  names.set('GCOUNTERPARTY', 'Bob');
  root = renderScreen([payment], 'all', 'Alice', names).root;
  expect(findElement(root, element => element.type === ActivityContent)?.props.entries).toEqual([]);
  expect(
    findElement(root, element => element.type === ActivityContent)?.props.timeFormatter?.resolvedOptions().second,
  ).toBe('2-digit');
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
});
it('keeps concrete calendar dates and opens the exact operation ID from the rendered list row', () => {
  const localization = createLocalization('en');
  const onOpenOperation = jest.fn();
  const formatter = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const root = ActivityContent({
    ...rowProps(),
    state: { kind: 'ready', ...createActivityReadyState({ entries: [payment] }) },
    entries: [payment],
    onLoadMore: jest.fn(),
    onOpenOperation,
    dateFormatter: formatter,
    indicatorColor: defaultTheme.colors.actionPrimaryPressed,
    t: localization.t,
  });
  expect(textValues(root)).toContain('September 21, 2026');
  findElement(root, element => element.type === ActivityRow)?.props.onOpen?.();
  expect(onOpenOperation).toHaveBeenCalledWith('payment', payment);
});
it('renders a Swap pair with the actual destination leg and retains exact path navigation', () => {
  const path: HistoryEntry = {
    ...unsupported('path-700'),
    kind: 'path-payment',
    successful: true,
    operationType: 'path_payment_strict_send',
    direction: 'self',
    sourceAmount: '5.1234567',
    sourceAsset: { kind: 'native', code: 'XLM' },
    destinationAmount: '7.7654321',
    destinationAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    counterparty: 'GACCOUNT-A',
    participants: [
      { role: 'sender', identity: 'GACCOUNT-A' },
      { role: 'recipient', identity: 'GACCOUNT-A' },
    ],
  };
  const props = rowProps();
  const row = ActivityRow({ ...props, entry: path });
  expect(textValues(row)).toContain('+7.7654321');
  expect(textValues(row)).toContain('USD');
  expect(textValues(row)).toContain('XLM / USD');
  expect(
    findElement(row, element => element.type === TokenAssetIcon && element.props.asset?.kind === 'credit'),
  ).toBeDefined();
  row.props.onPress?.();
  expect(props.onOpen).toHaveBeenCalledTimes(1);
  const onOpenOperation = jest.fn();
  const content = ActivityContent({
    ...props,
    state: { kind: 'ready', ...createActivityReadyState({ entries: [path] }) },
    entries: [path],
    onLoadMore: jest.fn(),
    onOpenOperation,
    dateFormatter: new Intl.DateTimeFormat('en-US'),
    indicatorColor: defaultTheme.colors.actionPrimaryPressed,
  });
  findElement(content, element => element.type === ActivityRow)?.props.onOpen?.();
  expect(onOpenOperation).toHaveBeenCalledWith('path-700', path);
});

it.each(['manage_buy_offer', 'manage_sell_offer', 'create_passive_sell_offer'])(
  'renders %s as a pair with no monetary column',
  operationType => {
    const entry: HistoryEntry = {
      ...unsupported('offer'),
      kind: 'offer',
      successful: true,
      operationType,
      buyingAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
      sellingAsset: { kind: 'native', code: 'XLM' },
      amount: '999999.9999999',
      price: { n: 1, d: 2 },
      offerId: '0',
      cancellation: false,
    };
    const props = rowProps();
    const row = ActivityRow({ ...props, entry });
    expect(textValues(row)).toContain('XLM / USD');
    expect(textValues(row).join(' ')).not.toContain(entry.amount);
    expect(findElement(row, element => element.type === TokenAssetPair)?.props).toMatchObject({
      first: entry.sellingAsset, second: entry.buyingAsset,
    });
    row.props.onPress?.();
    expect(props.onOpen).toHaveBeenCalledTimes(1);
  },
);
it.each(['liquidity_pool_deposit', 'liquidity_pool_withdraw'])(
  'renders compact %s legs with matching trailing icons and unsigned zero',
  operationType => {
    const entry: HistoryEntry = {
      ...unsupported('pool'),
      kind: 'liquidity-pool',
      successful: true,
      operationType,
      poolId: 'a'.repeat(64),
      shares: '7',
      reserves: [
        { asset: { kind: 'native', code: 'XLM' }, amount: '0' },
        { asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' }, amount: '922337203685.4775807' },
      ],
    };
    const props = rowProps();
    const row = ActivityRow({ ...props, entry });
    const sign = operationType === 'liquidity_pool_deposit' ? '−' : '+';
    expect(textValues(row)).toEqual(
      expect.arrayContaining(['XLM / USD', '0 XLM', `${sign}922,337,203,685.4775807 USD`]),
    );
    const icons: unknown[] = [];
    visit(row, e => { if (e.type === TokenAssetIcon) icons.push(e.props); });
    expect(icons).toEqual(entry.reserves.map(leg => expect.objectContaining({ asset: leg.asset, small: true })));
    expect(row.props.accessibilityLabel).toContain('0 XLM');
    expect(row.props.accessibilityLabel).not.toContain(`${sign}0 XLM`);
    expect(row.props.accessibilityLabel).toContain(`${sign}922,337,203,685.4775807 USD`);
    row.props.onPress?.();
    expect(props.onOpen).toHaveBeenCalledTimes(1);
  },
);

it('hides technical records reversibly without losing loaded rows, cursor or issuing I/O', () => {
  const technical = {
    ...unsupported('technical'),
    kind: 'maintenance' as const,
    operationType: 'manage_data',
    successful: true as const,
    dataName: 'public name',
  };
  const ordinary = unsupported('ordinary');
  const hidden = renderScreen([technical, ordinary], 'all', '', undefined, false);
  const content = findElement(hidden.root, element => element.type === ActivityContent);
  expect(content?.props.entries?.map(entry => entry.id)).toEqual(['ordinary']);
  const restored = renderScreen([technical, ordinary], 'all', '', undefined, true);
  expect(findElement(restored.root, element => element.type === ActivityContent)?.props.entries?.length).toBe(2);
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
});

it('filters claimable creation by exact account and product evidence and can reveal every row', () => {
  const balanceId = '00000000' + 'a'.repeat(64);
  const incoming: HistoryEntry = {
    ...unsupported('incoming'), operationType: 'create_claimable_balance', kind: 'claimable-create',
    successful: true, asset: { kind: 'native', code: 'XLM' }, amount: '1.2', claimants: [], role: 'claimant', balanceId,
  };
  const own: HistoryEntry = { ...incoming, id: 'own', sourceAccount: account.address, role: 'funder' } as HistoryEntry;
  const product = { networkId: account.networkId } as ClaimableProduct;
  const review = { product, accountId: account.id, networkId: account.networkId, address: account.address,
    risk: new Map([[balanceId, 'SAFE' as const]]) };
  const entries = (show: boolean, evidence = review) => {
    const { root } = renderScreen([incoming, own], 'all', '', undefined, show, new Set(), false,
      false, account, false, false, product, evidence);
    return findElement(root, n => n.type === ActivityContent)?.props.entries?.map(entry => entry.id);
  };
  expect(entries(false)).toEqual(['incoming', 'own']);
  expect(entries(false, { ...review, accountId: 'another-account' })).toEqual(['own']);
  expect(entries(false, { ...review, product: { ...product } })).toEqual(['own']);
  expect(entries(true, { ...review, accountId: 'another-account' })).toEqual(['incoming', 'own']);
});

it('hides only user-marked issued assets, preserves raw cursor and offers reversible restore', () => {
  const exact = JSON.stringify(['USD', 'GISSUER']);
  const { root, setters } = renderScreen(
    [trustline('hidden-trust'), trustline('other-trust', 'OTHER'), unsupported('unknown')],
    'all',
    '',
    undefined,
    false,
    new Set([exact]),
    false,
    true,
  );
  const content = findElement(root, element => element.type === ActivityContent);
  expect(content?.props.entries?.map(entry => entry.id)).toEqual(['other-trust', 'unknown']);
  expect(content?.props.state).toMatchObject({ kind: 'ready', nextCursor: 'cursor-1' });
  const sheet = findElement(root, element => element.type === ActivityFiltersSheet);
  expect(sheet?.props.initial?.hiddenAssets.has(exact)).toBe(true);
  sheet?.props.onApply?.({ ...sheet.props.initial!, hiddenAssets: new Set() });
  expect(setters[5]).toHaveBeenCalledWith(new Set());
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
  const revealed = renderScreen([trustline('hidden-trust')], 'all', '', undefined, true, new Set([exact]), true);
  expect(
    findElement(revealed.root, element => element.type === ActivityContent)?.props.entries?.map(entry => entry.id),
  ).toEqual(['hidden-trust']);
});

it('lists, hides and restores effects-verified claim and clawback without hiding ID-only records', () => {
  const { mapHistoryEntry } = jest.requireActual<typeof import('../../../capabilities/history/loadHistoryPage')>(
    '../../../capabilities/history/loadHistoryPage',
  );
  const asset = { kind: 'credit' as const, code: 'USD', issuer: effectsSource };
  const claimRecord = effectsRecord('claim_claimable_balance');
  const claimProof = claimRecord.claimableEffects;
  if (!claimProof) throw new Error('missing fixture proof');
  const claim = mapHistoryEntry(
    {
      ...claimRecord,
      claimableEffects: {
        ...claimProof,
        records: claimProof.records.map(effect => ({ ...effect, asset })),
      },
    },
    effectsSource,
  );
  const clawback = mapHistoryEntry(effectsRecord('clawback_claimable_balance'), effectsSource);
  const idOnly = mapHistoryEntry(
    { ...effectsRecord('claim_claimable_balance', false), id: 'claim-id-only' },
    effectsSource,
  );
  expect(claim.kind).toBe('claimable-reference');
  expect(clawback.kind).toBe('claimable-reference');
  expect(idOnly.kind).toBe('claimable-reference');
  if (claim.kind !== 'claimable-reference' || clawback.kind !== 'claimable-reference') {
    throw new Error('expected verified reference entries');
  }
  expect(claim.evidence?.complete).toBe(true);
  expect(clawback.evidence?.complete).toBe(true);
  expect(claim.amount).toBe('922337203685.4775807');
  expect(clawback.amount).toBe('922337203685.4775807');

  const identity = JSON.stringify(['USD', effectsSource]);
  const entries = [claim, clawback, idOnly];
  const initial = renderScreen(entries, 'all', '', undefined, false, new Set(), false, true);
  const initialSheet = findElement(initial.root, element => element.type === ActivityFiltersSheet);
  expect(initialSheet?.props.assets).toContain(identity);
  const hidden = renderScreen(entries, 'all', '', undefined, false, new Set([identity]), false, true);
  const content = findElement(hidden.root, element => element.type === ActivityContent);
  expect(content?.props.entries?.map(entry => entry.id)).toEqual(['claim-id-only']);
  expect(content?.props.state).toMatchObject({ kind: 'ready', nextCursor: 'cursor-1' });
  const hiddenSheet = findElement(hidden.root, element => element.type === ActivityFiltersSheet);
  hiddenSheet?.props.onApply?.({ ...hiddenSheet.props.initial!, hiddenAssets: new Set() });
  expect(hidden.setters[5]).toHaveBeenCalledWith(new Set());
  const temporarilyShown = renderScreen(entries, 'all', '', undefined, true, new Set([identity]), true);
  expect(
    findElement(temporarilyShown.root, element => element.type === ActivityContent)?.props.entries?.map(
      entry => entry.id,
    ),
  ).toEqual([claim.id, clawback.id, idOnly.id]);
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
});

it('keeps exact local identity icons instead of presenting unavailable remote images', () => {
  const row = ActivityRow({
    ...rowProps(),
    entry: {
      ...unsupported('swap-icons'),
      kind: 'path-payment',
      operationType: 'path_payment_strict_send',
      successful: true,
      direction: 'self',
      sourceAsset: { kind: 'native', code: 'XLM' },
      destinationAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
      sourceAmount: '1',
      destinationAmount: '2',
      counterparty: 'GACCOUNT-A',
      participants: [
        { role: 'sender', identity: 'GACCOUNT-A' },
        { role: 'recipient', identity: 'GACCOUNT-A' },
      ],
    },
  });
  expect(
    findElement(row, element => element.type === TokenAssetIcon && element.props.asset?.kind === 'credit'),
  ).toBeDefined();
  expect(row.props.accessibilityLabel).toContain('2');
  const { root } = renderScreen([trustline('example')], 'all', '', undefined, true, new Set(), false, false, {
    ...account,
    networkId: 'stellar-mainnet',
  });
  expect(findElement(root, element => element.props.label?.includes('public asset images') === true)).toBeUndefined();
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
});

it('relabels foreground midnight and resume, and clears its calendar timer on unfocus', () => {
  jest.useFakeTimers();
  try {
    jest.setSystemTime(new Date(2026, 10, 9, 23, 59, 59, 900));
    mockedUseEffect.mockReset();
    const { setters } = renderScreen([]);
    const effect = mockedUseEffect.mock.calls.find(
      ([, deps]) => Array.isArray(deps) && deps.length === 1 && deps[0] === true,
    );
    expect(effect).toBeDefined();
    const cleanup = effect?.[0]();
    expect(setters[9]).toHaveBeenCalledWith(new Date(2026, 10, 9, 23, 59, 59, 900));
    jest.advanceTimersByTime(150);
    expect(setters[9]).toHaveBeenLastCalledWith(new Date(2026, 10, 10, 0, 0, 0, 20));
    cleanup();
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

it('keeps failed inclusion independent from known type filtering and never guesses failed quantities', () => {
  const failed: HistoryEntry = {
    ...unsupported('failed-payment'),
    kind: 'failed',
    operationType: 'payment',
    successful: false,
    relatedAccounts: ['GSOURCE'],
  };
  const normal = { ...trustline('ordinary') };
  const hidden = renderScreen([failed, normal], 'payments');
  expect(findElement(hidden.root, element => element.type === ActivityContent)?.props.entries).toEqual([]);
  const included = renderScreen(
    [failed, normal],
    'payments',
    '',
    undefined,
    false,
    new Set(),
    false,
    false,
    account,
    true,
  );
  expect(
    findElement(included.root, element => element.type === ActivityContent)?.props.entries?.map(entry => entry.id),
  ).toEqual(['failed-payment']);
});

it('exposes dust filtering explicitly and keeps it independent from technical/failed visibility', () => {
  const dust: HistoryEntry = {
    ...unsupported('dust'),
    kind: 'payment',
    operationType: 'payment',
    successful: true,
    amount: '0.1',
    asset: { kind: 'native', code: 'XLM' },
    direction: 'incoming',
    counterparty: 'GPEER',
    participants: [
      { role: 'sender', identity: 'GPEER' },
      { role: 'recipient', identity: account.address },
    ],
  };
  const technical: HistoryEntry = {
    ...unsupported('technical'),
    kind: 'maintenance',
    successful: true,
    operationType: 'manage_data',
    dataName: 'name',
  };
  const initial = renderScreen([dust, technical]);
  expect(findElement(initial.root, node => node.type === ActivityContent)?.props.entries).toEqual([]);
  const chip = findElement(initial.root, node => node.props.accessibilityLabel === 'Show dust activity');
  expect(chip).toBeDefined();
  chip?.props.onPress?.();
  expect(initial.setters[10]).toHaveBeenCalledWith(false);
  const technicalRevealed = renderScreen([dust, technical], 'all', '', undefined, true);
  expect(
    findElement(technicalRevealed.root, node => node.type === ActivityContent)?.props.entries?.map(entry => entry.id),
  ).toEqual(['technical']);
  const dustRevealed = renderScreen(
    [dust, technical],
    'all',
    '',
    undefined,
    false,
    new Set(),
    false,
    false,
    account,
    false,
    false,
  );
  expect(
    findElement(dustRevealed.root, node => node.type === ActivityContent)?.props.entries?.map(entry => entry.id),
  ).toEqual(['dust']);
  expect(findElement(dustRevealed.root, node => node.type === ActivityContent)?.props.state).toMatchObject({
    nextCursor: 'cursor-1',
  });
  const reset = [...mockedUseEffect.mock.calls]
    .reverse()
    .find(([, deps]) => Array.isArray(deps) && deps[0] === account.address && deps[1] === account.networkId);
  reset?.[0]();
  expect(dustRevealed.setters[10]).toHaveBeenCalledWith(true);
  expect(mockedLoadHistoryPage).not.toHaveBeenCalled();
});

it('virtualizes a large loaded collection without eagerly rendering row avatars in list chrome', () => {
  const entries = Array.from({ length: 500 }, (_, index) => unsupported(String(index)));
  const { root } = renderScreen(entries);
  const list = findElement(root, element => element.type === FlatList);
  expect(list?.props.data).toHaveLength(500);
  expect(list?.props.initialNumToRender).toBe(8);
  expect(list?.props.removeClippedSubviews).toBe(false);
  expect(list?.props.windowSize).toBe(3);
  const header = findElement(
    list?.props.ListHeaderComponent,
    element => element.type === ActivityContent,
  ) as React.ReactElement<React.ComponentProps<typeof ActivityContent>>;
  expect(header).toBeDefined();
  expect(findElement(ActivityContent(header.props), element => element.type === ActivityRow)).toBeUndefined();
  const first = list?.props.renderItem?.({ item: entries[0], index: 0 });
  const second = list?.props.renderItem?.({ item: entries[1], index: 1 });
  expect(findElement(first, element => element.props.accessibilityRole === 'header')).toBeDefined();
  expect(findElement(second, element => element.props.accessibilityRole === 'header')).toBeUndefined();
});

it('retries missing claimable risk on manual refresh while the same creation remains listed', async () => {
  mockedUseEffect.mockClear();
  const entry: HistoryEntry = {
    ...unsupported('incoming'), kind: 'claimable-create', operationType: 'create_claimable_balance',
    balanceId: '00000000' + 'a'.repeat(64), successful: true, amount: '1',
    asset: { kind: 'native', code: 'XLM' }, claimants: [], role: 'claimant',
  };
  const refresh = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    snapshot: { networkId: account.networkId, address: account.address, records: [], savedAt: now.getTime() },
  });
  const product = { networkId: account.networkId, readCached: jest.fn(), refresh } as unknown as ClaimableProduct;
  const { root, setters } = renderScreen([entry], 'all', '', undefined, false, new Set(), false, false,
    account, false, true, product);
  const cleanup = mockedUseEffect.mock.calls.find(([, deps]) => deps?.includes(product))![0]();
  await new Promise(resolve => setImmediate(resolve));
  expect(refresh).toHaveBeenCalledWith(account, false);
  mockedLoadHistoryPage.mockResolvedValueOnce({ status: 'active', entries: [entry] });
  const header = findElement(root, node => 'action' in node.props);
  (header!.props as { action: { onPress(): void } }).action.onPress();
  await new Promise(resolve => setImmediate(resolve));
  expect(refresh).toHaveBeenLastCalledWith(account, true);
  expect(setters[11]).toHaveBeenCalledTimes(1);
  cleanup();
});
