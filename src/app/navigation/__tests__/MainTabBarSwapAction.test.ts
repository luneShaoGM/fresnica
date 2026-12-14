jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
import React from 'react';
import { createDappRecentHistory } from '@capabilities/dapp-interaction/dappRecentHistory';
import { Pressable, ScrollView, View } from 'react-native';
import type { DappCatalogPort, DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import { AppModal } from '@ui/components/AppModal';
import { ActionsScrollView } from '../ActionsScrollView';
import type { MainTabBarProps } from '../MainTabBar';

const mockEffects: Array<() => void> = [];
let mockRecentSessionRef: { current: unknown } = { current: undefined };
let mockActiveOverlayId: string | undefined;
let mockLocale = 'en';
let mockFexPreference: boolean | undefined;
jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useCallback: (callback: unknown) => callback,
    useMemo: (factory: () => unknown) => factory(),
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, jest.fn()],
    useContext: () => undefined,
    useRef: (initial: unknown) => initial === false ? { current: false } : mockRecentSessionRef,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
    useEffect: (effect: () => void) => {
      mockEffects.push(effect);
    },
  };
});

jest.mock('@react-navigation/native', () => ({ getFocusedRouteNameFromRoute: () => undefined }));
jest.mock('../../OverlayHost', () => ({
  useOverlay: () => ({
    activeOverlayId: mockActiveOverlayId,
    present: mockPresentOverlay,
    dismiss: mockDismissOverlay,
  }),
}));
jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string) => key,
    locale: mockLocale,
    displayPreferences: { activityFexShortcut: mockFexPreference },
  }),
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

let mockRetireOverlay: (() => void) | undefined;
type SheetOptions = Pick<React.ComponentProps<typeof AppModal>, 'closeLabel' | 'dragDismissLabel' | 'dismissHandlePanelLabel'> & {
  onRetire?: () => void;
};
const mockPresentOverlay = jest.fn((_id: string, _content: React.ReactNode, options?: SheetOptions) => {
  mockRetireOverlay?.();
  mockRetireOverlay = options?.onRetire;
});
const mockDismissOverlay = jest.fn(() => {
  const retire = mockRetireOverlay;
  mockRetireOverlay = undefined;
  retire?.();
});
const { MainTabBar } = require('../MainTabBar') as typeof import('../MainTabBar');
type Props = Readonly<{
  children?: React.ReactNode;
  accessibilityLabel?: string;
  disabled?: boolean;
  label?: string;
  onPress?: () => void;
  onAccessibilityTap?: () => void;
}>;

function findPressable(node: React.ReactNode, label: string, target: React.ElementType = Pressable): React.ReactElement<Props> | undefined {
  if (!React.isValidElement<Props>(node)) return undefined;
  if (node.type === target && node.props.accessibilityLabel === label) return node;
  for (const child of React.Children.toArray(node.props.children)) {
    const found = findPressable(child, label, target);
    if (found) return found;
  }
  return undefined;
}

function activateActionsHandle(overlay: React.ReactNode) {
  const options = mockPresentOverlay.mock.lastCall?.[2];
  const sheet = AppModal({
    visible: true,
    presentation: 'sheet',
    contentSized: true,
    swipeToDismiss: true,
    onRequestClose: mockDismissOverlay,
    closeLabel: options?.closeLabel,
    dragDismissLabel: options?.dragDismissLabel,
    dismissHandlePanelLabel: options?.dismissHandlePanelLabel,
    children: overlay,
  });
  const activate = findPressable(sheet, 'nav.actionsClose', View)?.props.onAccessibilityTap;
  expect(activate).toBeDefined();
  activate?.();
}

function renderSwap(
  enabled: boolean,
  syncMode?: MainTabBarProps['syncMode'],
  node: Partial<
    Pick<
      MainTabBarProps,
      'nodePhase' | 'nodeFailure' | 'onRetryNode' | 'selectedAccountId' | 'recentHistory' | 'catalog' | 'foreground' | 'prepareFeaturedLaunch'
    >
  > = {},
  actionState?: MainTabBarProps['actionState'],
  open = true,
  index = 0,
) {
  const navigate = jest.fn();
  const props = {
    state: {
      index,
      routes: [
        { key: 'home', name: 'home' },
        { key: 'activity', name: 'activity' },
        { key: 'dapps', name: 'dapps' },
        { key: 'settings', name: 'settings' },
      ],
    },
    descriptors: {
      home: { options: {} },
      activity: { options: {} },
      dapps: { options: {} },
      settings: { options: {} },
    },
    navigation: { navigate, emit: jest.fn(() => ({ defaultPrevented: false })) },
    selectedAccountId: 'wallet-1',
    syncMode,
    ...node,
    actionAvailability: { send: enabled, swap: enabled, request: true },
    actionState,
  } as unknown as MainTabBarProps;
  const root = MainTabBar(props);
  const actionButton = findPressable(root, 'nav.actions');
  expect(actionButton?.props.onPress).toBeDefined();
  if (open) {
    actionButton?.props.onPress?.();
    if (props.selectedAccountId) {
      mockActiveOverlayId = 'actions';
      MainTabBar(props);
    }
  }
  const overlay = mockPresentOverlay.mock.calls.at(-1)?.[1] as React.ReactNode;
  return { navigate, overlay, root };
}

describe('Swap action uses the current account route', () => {
  it.each([true, false])('uses the catalog browser only after live verification (%s) and retires hidden cards', verified => {
    const catalog: DappCatalogPort = { load: async () => ({ kind: 'ready', entries: [] }) };
    const entry: DappCatalogEntry = {
      id: 'demo',
      title: 'Demo',
      category: 'Tools',
      description: 'Public',
      websiteUrl: 'https://demo.example.org/testnet',
    };
    const { overlay, navigate } = renderSwap(true, undefined, { catalog, prepareFeaturedLaunch: (_entry, fresh) => verified && fresh });
    function findSection(
      node: React.ReactNode,
    ):
      | React.ReactElement<{ catalog: DappCatalogPort; onOpen: (value: DappCatalogEntry, fresh: boolean) => void; foreground: boolean }>
      | undefined {
      if (!React.isValidElement<{ children?: React.ReactNode; catalog?: DappCatalogPort }>(node)) return;
      if (node.props.catalog === catalog) return node as ReturnType<typeof findSection>;
      for (const child of React.Children.toArray(node.props.children)) {
        const found = findSection(child);
        if (found) return found;
      }
    }
    const section = findSection(overlay)!;
    const renderVisibility = () =>
      (
        section.type as (props: typeof section.props) => React.ReactElement<{
          active: boolean;
          inVerticalViewport: boolean;
          onLayout: unknown;
          onCardsLayout: unknown;
        }>
      )(section.props);
    mockActiveOverlayId = 'actions';
    expect(renderVisibility().props.active).toBe(true);
    expect(renderVisibility().props.inVerticalViewport).toBe(false);
    expect(typeof renderVisibility().props.onLayout).toBe('function');
    expect(typeof renderVisibility().props.onCardsLayout).toBe('function');
    section.props.onOpen(entry, true);
    expect(navigate).toHaveBeenCalledWith('dapps', verified
      ? { screen: 'dapp-browser', initial: false, params: { url: entry.websiteUrl } }
      : { screen: 'dapps', params: { scannedUrl: entry.websiteUrl } });
    expect(mockDismissOverlay.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
    mockActiveOverlayId = undefined;
    mockRetireOverlay = undefined;
    expect(renderVisibility().props.active).toBe(false);
    navigate.mockClear();
    renderSwap(true, undefined, { catalog, selectedAccountId: 'different-account' }, undefined, false);
    section.props.onOpen(entry, true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows only the latest four shared origins and dismisses into untrusted website review', () => {
    const history = createDappRecentHistory({ read: () => [], replace: () => {} }, 'testnet');
    for (let i = 0; i < 6; i++) history.record(`https://app${i}.example.org/path?token=private`);
    const { navigate, overlay } = renderSwap(true, undefined, { recentHistory: history });
    expect(findPressable(overlay, 'https://app5.example.org')).toBeDefined();
    expect(findPressable(overlay, 'https://app2.example.org')).toBeDefined();
    expect(findPressable(overlay, 'https://app1.example.org')).toBeUndefined();
    findPressable(overlay, 'https://app5.example.org')?.props.onPress?.();
    expect(mockDismissOverlay.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
    expect(navigate).toHaveBeenCalledWith('dapps', {
      screen: 'dapps',
      params: { scannedUrl: 'https://app5.example.org' },
    });
    expect(JSON.stringify(overlay)).not.toContain('private');
  });

  it('labels a uniquely named Actions recent from the current public cache, never changing its untrusted origin handoff', () => {
    const history = createDappRecentHistory({ read: () => [], replace: () => {} }, 'testnet');
    const known: DappCatalogEntry = {
      id: 'known', title: 'Known Wallet', description: 'Public', category: 'Wallets',
      websiteUrl: 'https://known.example.org/catalog?doNotOpen=private',
    };
    const ambiguous = { ...known, id: 'first', websiteUrl: 'https://ambiguous.example.org/path' };
    history.record('https://known.example.org/visited?session=private');
    history.record('https://ambiguous.example.org/visited');
    const catalog: DappCatalogPort = {
      readCached: () => ({
        kind: 'ready',
        entries: [known, ambiguous, { ...ambiguous, id: 'second', title: 'Other' }],
        stale: true,
      }),
      load: jest.fn(),
      isTrustedLiveEntry: jest.fn(() => true),
    };
    const { navigate, overlay } = renderSwap(true, undefined, { recentHistory: history, catalog });
    expect(findPressable(overlay, 'https://ambiguous.example.org')).toBeDefined();
    const named = findPressable(overlay, 'Known Wallet · https://known.example.org');
    expect(named).toBeDefined();
    named?.props.onPress?.();
    expect(navigate).toHaveBeenCalledWith('dapps', {
      screen: 'dapps',
      params: { scannedUrl: 'https://known.example.org' },
    });
    expect(JSON.stringify(overlay)).not.toContain('doNotOpen');
    expect(catalog.load).not.toHaveBeenCalled();
    expect(catalog.isTrustedLiveEntry).not.toHaveBeenCalled();
  });

  it('reopens a hydrated React Native pathless-query visit without restoring query data', () => {
    const originalURL = global.URL;
    global.URL = jest.requireActual<{ URL: typeof URL }>('react-native/Libraries/Blob/URL').URL;
    try {
      let saved: readonly string[] = [];
      const repository = {
        read: () => saved,
        replace: (_network: string, origins: readonly string[]) => {
          saved = origins;
        },
      };
      const first = createDappRecentHistory(repository, 'testnet');
      first.record('https://example.org?session=private');
      first.close();
      const restored = createDappRecentHistory(repository, 'testnet');
      const { navigate, overlay } = renderSwap(true, undefined, { recentHistory: restored });
      expect(JSON.stringify(overlay)).not.toContain('private');
      findPressable(overlay, 'https://example.org')?.props.onPress?.();
      expect(navigate).toHaveBeenCalledWith('dapps', {
        screen: 'dapps',
        params: { scannedUrl: 'https://example.org' },
      });
    } finally {
      global.URL = originalURL;
    }
  });

  it('refreshes an open Actions panel after a visit and retires old network callbacks', () => {
    const repository = { read: () => [], replace: () => {} };
    const first = createDappRecentHistory(repository, 'testnet');
    first.record('https://test.example.org');
    const old = renderSwap(true, undefined, { recentHistory: first });
    const late = findPressable(old.overlay, 'https://test.example.org')?.props.onPress;
    first.record('https://latest.example.org');
    mockActiveOverlayId = 'actions';
    renderSwap(true, undefined, { recentHistory: first }, undefined, false);
    mockEffects.at(-1)?.();
    expect(findPressable(mockPresentOverlay.mock.lastCall?.[1], 'https://latest.example.org')).toBeDefined();
    const second = createDappRecentHistory(repository, 'mainnet');
    renderSwap(true, undefined, { recentHistory: second }, undefined, false);
    late?.();
    expect(old.navigate).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    mockPresentOverlay.mockClear();
    mockDismissOverlay.mockClear();
    mockEffects.length = 0;
    mockRecentSessionRef = { current: undefined };
    mockActiveOverlayId = undefined;
    mockLocale = 'en';
    mockFexPreference = undefined;
  });

  it('places the two flat shortcuts side by side in one row', () => {
    const { overlay } = renderSwap(true);
    function findRow(node: React.ReactNode): React.ReactElement<{ children?: React.ReactNode }> | undefined {
      if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return;
      if (node.type === View) {
        const children = React.Children.toArray(node.props.children);
        if (
          children.some(child => findPressable(child, 'nav.swap')) &&
          children.some(child => findPressable(child, 'actions.scan'))
        )
          return node;
      }
      for (const child of React.Children.toArray(node.props.children)) {
        const result = findRow(child);
        if (result) return result;
      }
    }
    expect(findRow(overlay)).toBeDefined();
    const styles = require('../MainTabBar.styles').createStyles(require('../../../ui/theme').defaultTheme);
    expect(styles.actionRow.flexDirection).toBe('row');
    expect(styles.actionItem.flex).toBe(1);
    expect(styles.scanAction.flex).toBe(1);
    expect(styles.actionItem.backgroundColor).toBe(styles.scanAction.backgroundColor);
  });

  it('opens the general QR scanner even when the wallet cannot send or swap', () => {
    const { navigate, overlay } = renderSwap(false, undefined, {}, 'inactive');
    const scan = findPressable(overlay, 'actions.scan');
    expect(scan?.props.disabled).toBeUndefined();
    scan?.props.onPress?.();
    expect(mockDismissOverlay).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('home', {
      screen: 'request',
      params: { accountId: 'wallet-1', initialScan: true },
    });
  });

  it('opens payment paste from Actions and ignores a retained overlay callback', () => {
    const { navigate, overlay } = renderSwap(false, undefined, {}, 'inactive');
    const paste = findPressable(overlay, 'request.ingress.paste');
    expect(paste).toBeDefined();
    paste?.props.onPress?.();
    paste?.props.onPress?.();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('home', {
      screen: 'request', params: { accountId: 'wallet-1', initialPaste: true },
    });
  });

  it('exposes Swap as the only fixed shortcut and gives explicit read-only feedback', () => {
    const { overlay } = renderSwap(false, undefined, {}, 'read-only');
    expect(findPressable(overlay, 'nav.send')).toBeUndefined();
    expect(findPressable(overlay, 'nav.request')).toBeUndefined();
    expect(findPressable(overlay, 'nav.swap')?.props.disabled).toBe(true);
    expect(textValues(overlay)).toContain('nav.accountReadOnly');
  });

  it('ignores queued Swap callbacks after close, selection replacement or availability loss', () => {
    const first = renderSwap(true);
    const late = findPressable(first.overlay, 'nav.swap')?.props.onPress;
    mockActiveOverlayId = undefined;
    renderSwap(true, undefined, {}, undefined, false);
    late?.();
    expect(first.navigate).not.toHaveBeenCalled();
    mockActiveOverlayId = 'actions';
    renderSwap(true, undefined, { selectedAccountId: 'wallet-2' }, undefined, false);
    late?.();
    expect(first.navigate).not.toHaveBeenCalled();
    renderSwap(false, undefined, {}, 'checking', false);
    late?.();
    expect(first.navigate).not.toHaveBeenCalled();
  });

  it('retires a queued Swap press synchronously when the rendered handle dismisses Actions', () => {
    const { overlay, navigate } = renderSwap(true);
    const late = findPressable(overlay, 'nav.swap')?.props.onPress;
    activateActionsHandle(overlay);
    late?.();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not revive an old Swap callback when the same account reopens Actions', () => {
    const first = renderSwap(true);
    const late = findPressable(first.overlay, 'nav.swap')?.props.onPress;
    mockDismissOverlay(); // All native close paths use the host dismiss authority.
    const next = renderSwap(true);
    late?.();
    expect(first.navigate).not.toHaveBeenCalled();
    findPressable(next.overlay, 'nav.swap')?.props.onPress?.();
    expect(next.navigate).toHaveBeenCalledTimes(1);
  });

  it('routes eligible Swap to the current account Swap flow only', () => {
    const { navigate, overlay } = renderSwap(true);
    const button = findPressable(overlay, 'nav.swap');
    expect(button?.props.disabled).toBe(false);
    button?.props.onPress?.();
    button?.props.onPress?.();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(mockDismissOverlay).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('home', {
      screen: 'swap',
      params: { accountId: 'wallet-1', selectSource: true },
    });
  });

  it('keeps swap unavailable for ineligible accounts without dispatching navigation', () => {
    const { navigate, overlay } = renderSwap(false);
    const button = findPressable(overlay, 'nav.swap');
    expect(button?.props.disabled).toBe(true);
    button?.props.onPress?.();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('updates an open Actions sheet when a fresh inactive result arrives', () => {
    renderSwap(true);
    mockActiveOverlayId = 'actions';
    mockPresentOverlay.mockClear();
    renderSwap(false, undefined, {}, 'inactive', false);
    mockEffects.at(-1)?.();
    const overlay = mockPresentOverlay.mock.calls.at(-1)?.[1] as React.ReactNode;
    expect(findPressable(overlay, 'nav.send')).toBeUndefined();
    expect(findPressable(overlay, 'nav.request')).toBeUndefined();
    expect(findPressable(overlay, 'nav.swap')?.props.disabled).toBe(true);
    expect(textValues(overlay)).toContain('nav.accountInactive');
  });

  it('uses a scrollable sheet with no visible title or close button', () => {
    const { overlay, navigate } = renderSwap(true);
    expect(React.isValidElement(overlay) && overlay.type).toBe(ActionsScrollView);
    const measuredScroll = ActionsScrollView({ children: null });
    expect(measuredScroll.type).toBe(ScrollView);
    expect(measuredScroll.props.scrollEventThrottle).toBe(16);
    expect(mockPresentOverlay.mock.lastCall?.[2]).toEqual({
      presentation: 'sheet',
      statusBarContent: 'light',
      closeLabel: 'nav.actionsClose',
      dragDismissLabel: 'nav.actionsDragClose',
      dismissHandlePanelLabel: 'nav.actions',
      onRetire: expect.any(Function),
    });
    expect(textValues(overlay)).toContain('nav.quickActions');
    expect(textValues(overlay)).not.toContain('nav.actions');
    expect(findPressable(overlay, 'nav.actionsClose')).toBeUndefined();
    activateActionsHandle(overlay);
    expect(mockDismissOverlay).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('replaces the open sheet callbacks after an account change', () => {
    renderSwap(true);
    mockActiveOverlayId = 'actions';
    const { navigate } = renderSwap(true, undefined, { selectedAccountId: 'wallet-2' }, undefined, false);
    mockEffects.at(-1)?.();
    const overlay = mockPresentOverlay.mock.lastCall?.[1] as React.ReactNode;
    findPressable(overlay, 'nav.swap')?.props.onPress?.();
    expect(navigate).toHaveBeenCalledWith('home', {
      screen: 'swap',
      params: { accountId: 'wallet-2', selectSource: true },
    });
  });

  it('closes an open sheet when the selected account disappears', () => {
    renderSwap(true);
    mockActiveOverlayId = 'actions';
    mockPresentOverlay.mockClear();
    renderSwap(true, undefined, { selectedAccountId: undefined }, undefined, false);
    mockEffects.at(-1)?.();
    expect(mockDismissOverlay).toHaveBeenCalled();
    expect(mockPresentOverlay).not.toHaveBeenCalled();
  });
});

function textValues(node: React.ReactNode): string[] {
  if (typeof node === 'string') return [node];
  if (!React.isValidElement<Props>(node)) return [];
  return React.Children.toArray(node.props.children).flatMap(textValues);
}
it.each(['paused', 'connecting', 'live', 'polling'] as const)(
  'keeps ordinary synchronization silent (%s)',
  syncMode => {
    mockPresentOverlay.mockClear();
    const { root } = renderSwap(true, syncMode);
    expect(textValues(root)).not.toContain('account.sync.polling');
  },
);

function findLabel(node: React.ReactNode, label: string): React.ReactElement<Props> | undefined {
  if (!React.isValidElement<Props>(node)) return undefined;
  if (node.props.label === label) return node;
  for (const child of React.Children.toArray(node.props.children)) {
    const found = findLabel(child, label);
    if (found) return found;
  }
  return undefined;
}
it.each([
  ['cooldown', 'rate-limited', 'node.read.rateLimited'],
  ['cooldown', 'unavailable', 'node.read.unavailable'],
  ['wrong-network', 'wrong-network', 'node.read.wrongNetwork'],
] as const)(
  'shows honest node state instead of a stream polling notice (%s / %s)',
  (nodePhase, nodeFailure, message) => {
    mockPresentOverlay.mockClear();
    const retry = jest.fn();
    const { root } = renderSwap(true, 'polling', { nodePhase, nodeFailure, onRetryNode: retry });
    expect(textValues(root)).toContain(message);
    expect(textValues(root)).not.toContain('account.sync.polling');
    const button = findLabel(root, 'node.read.retry');
    button?.props.onPress?.();
    expect(retry).toHaveBeenCalledTimes(1);
  },
);

it('keeps the empty-network bar visible but blocks Actions even if an availability flag is stale', () => {
  mockPresentOverlay.mockClear();
  const { root, navigate } = renderSwap(true, undefined, { selectedAccountId: undefined });
  for (const label of ['nav.home', 'nav.activity', 'nav.dapps', 'nav.settings']) {
    expect(findPressable(root, label)).toBeDefined();
  }
  const actions = findPressable(root, 'nav.actions');
  expect(actions?.props.disabled).toBe(true);
  actions?.props.onPress?.();
  expect(mockPresentOverlay).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
});

it('does not insert a notice during ordinary node checks', () => {
  const { root } = renderSwap(true, 'polling', { nodePhase: 'checking' });
  expect(textValues(root)).not.toContain('node.read.checking');
  expect(textValues(root)).not.toContain('account.sync.polling');
});

describe('Chinese FEX shortcut', () => {
  beforeEach(() => {
    mockLocale = 'zh';
    mockFexPreference = undefined;
    mockPresentOverlay.mockClear();
    mockDismissOverlay.mockClear();
    mockActiveOverlayId = undefined;
    mockRecentSessionRef = { current: undefined };
  });
  afterEach(() => {
    mockLocale = 'en';
    mockFexPreference = undefined;
    mockActiveOverlayId = undefined;
    mockDismissOverlay();
  });
  it.each(['zh', 'zh-TW'])('opens the built-in FEX entry and records Home as its return tab (%s)', locale => {
    mockLocale = locale;
    const { root, navigate } = renderSwap(true, undefined, {}, undefined, false);
    expect(findPressable(root, 'nav.activity')).toBeUndefined();
    findPressable(root, 'nav.fex')?.props.onPress?.();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('dapps', {
      screen: 'dapps',
      params: { openFex: true, fexReturnTab: 'home' },
    });
  });
  it('remembers Settings when opened there, but does not jump to another tab from dApps', () => {
    for (const [index, fexReturnTab] of [[3, 'settings'], [2, undefined]] as const) {
      const { root, navigate } = renderSwap(true, undefined, {}, undefined, false, index);
      findPressable(root, 'nav.fex')?.props.onPress?.();
      expect(navigate).toHaveBeenCalledWith('dapps', {
        screen: 'dapps',
        params: { openFex: true, fexReturnTab },
      });
    }
  });
  it('provides Activity even when Swap is unavailable, and retires the overlay callback on dismissal', () => {
    const { root, overlay, navigate } = renderSwap(false, undefined, {}, 'read-only');
    expect(findPressable(root, 'nav.fex')).toBeDefined();
    const activity = findPressable(overlay, 'nav.activity');
    expect(activity).toBeDefined();
    expect(activity?.props.disabled).not.toBe(true);
    activity?.props.onPress?.();
    activity?.props.onPress?.();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('activity', { screen: 'activity' });
  });
  it('keeps Activity in the bottom bar if the preference is off or no selectable account exists', () => {
    mockFexPreference = false;
    const off = renderSwap(true);
    expect(findPressable(off.root, 'nav.fex')).toBeUndefined();
    expect(findPressable(off.root, 'nav.activity')).toBeDefined();
    expect(findPressable(off.overlay, 'nav.activity')).toBeUndefined();
    mockFexPreference = true;
    mockActiveOverlayId = undefined;
    const empty = renderSwap(false, undefined, { selectedAccountId: undefined }, undefined, false);
    expect(findPressable(empty.root, 'nav.fex')).toBeUndefined();
    expect(findPressable(empty.root, 'nav.activity')).toBeDefined();
  });
  it('rejects obsolete shortcut and overlay callbacks after switching language', () => {
    const old = renderSwap(true, undefined, {}, undefined, false);
    const oldActions = renderSwap(true);
    const activity = findPressable(oldActions.overlay, 'nav.activity');
    expect(activity).toBeDefined();
    mockLocale = 'en';
    mockActiveOverlayId = undefined;
    const next = renderSwap(true, undefined, {}, undefined, false);
    expect(findPressable(next.root, 'nav.activity')).toBeDefined();
    expect(findPressable(next.root, 'nav.fex')).toBeUndefined();
    findPressable(old.root, 'nav.fex')?.props.onPress?.();
    activity?.props.onPress?.();
    expect(old.navigate).not.toHaveBeenCalled();
    expect(oldActions.navigate).not.toHaveBeenCalled();
  });
  it('does not navigate from the background', () => {
    const { root, navigate } = renderSwap(true, undefined, { foreground: false }, undefined, false);
    findPressable(root, 'nav.fex')?.props.onPress?.();
    expect(navigate).not.toHaveBeenCalled();
  });
});
