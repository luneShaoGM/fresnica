import { Screen } from '@ui/components';
import { AppThemeProvider } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { createDappChromeTheme } from '@ui/theme/dappChromeTheme';
import { createStyles } from '../styles';
import { compactReviewValue, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import { Account, Memo, Networks, Operation, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';
import type { AccountSignerRepository } from '@capabilities/account/AccountSignerRepository';
import type { FresnicaSdkPort } from '@capabilities/ports/FresnicaSdkPort';
import { createDappTransactionSigner } from '../../../../../app/navigation/createDappTransactionSigner';
import type { DappAuthorizationSigner } from '@capabilities/dapp-interaction/dappAuthorizationSigner';
import type { DappContractTracking } from '@capabilities/dapp-interaction/dappContractTracking';
import type { DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import type { AccountRecord } from '@capabilities/account/types';
import type { DappAssetRequest } from '../../../../../capabilities/dapp-interaction/dappAssetRequest';
import React from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StatusBar, StyleSheet, type TextStyle, type StyleProp } from 'react-native';

import type {
  DappBrowserSurfaceProps,
  DappBrowserSurfaceHandle,
} from '../../../../../capabilities/dapp-interaction/browserTransport';
import type { DappMessageSigner } from '../../../../../capabilities/dapp-interaction/dappMessageSigner';
import type { DappTransactionSigner } from '../../../../../capabilities/dapp-interaction/dappTransactionSigner';
import type { DappPublicSelection } from '../../../../../capabilities/dapp-interaction/freighterSession';
import type {
  DappGrantScope,
  DappPermissionEvent,
  DappPermissionStore,
} from '../../../../../capabilities/dapp-interaction/dappPermissionStore';

let mockWindow = { width: 390, height: 844, fontScale: 1, scale: 2 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => mockWindow,
}));
jest.mock('../../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../../../../ui/components', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../../../ui/components/NativeButton', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return { NativeButton: (props: Record<string, unknown>) => ReactActual.createElement('NativeButton', props) };
});
jest.mock('../../../../../ui/theme', () => {
  const actual = jest.requireActual('../../../../../ui/theme') as typeof import('../../../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

const slots: Array<{ current: unknown }> = [];
const refs: Array<{ current: unknown }> = [];
const effects: Array<() => void | (() => void)> = [];
let si = 0;
let ri = 0;
const react = jest.requireActual<typeof import('react')>('react');
jest.spyOn(react, 'useState').mockImplementation(((init: unknown) => {
  const i = si++;
  if (!slots[i]) slots[i] = { current: init };
  return [
    slots[i].current,
    (value: unknown) => {
      slots[i].current = typeof value === 'function' ? (value as (v: unknown) => unknown)(slots[i].current) : value;
    },
  ];
}) as typeof react.useState);
jest.spyOn(react, 'useRef').mockImplementation(((init: unknown) => {
  const i = ri++;
  if (!refs[i]) refs[i] = { current: init };
  return refs[i];
}) as typeof react.useRef);
jest.spyOn(react, 'useCallback').mockImplementation(((callback: unknown) => callback) as typeof react.useCallback);
jest.spyOn(react, 'useMemo').mockImplementation(factory => factory());
jest.spyOn(react, 'useEffect').mockImplementation(((effect: () => void | (() => void)) => {
  effects.push(effect);
}) as typeof react.useEffect);

const { DappBrowserScreen } = require('../DappBrowserScreen') as typeof import('../DappBrowserScreen');
const { DappSignSheet } = require('../DappSignSheet') as typeof import('../DappSignSheet');
const { DappConnectSheet } = require('../DappConnectSheet') as typeof import('../DappConnectSheet');

const selection: DappPublicSelection = {
  accountId: 'wallet1',
  address: 'GSOURCE',
  networkId: 'stellar-testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
  networkUrl: 'https://horizon-testnet.stellar.org',
  revision: 3,
};

function BrowserSurface(_props: DappBrowserSurfaceProps & React.RefAttributes<DappBrowserSurfaceHandle>) {
  return null;
}

const token = 'a'.repeat(64);
const request = (method: string, messageId: number) =>
  JSON.stringify({
    source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
    token,
    messageId,
    type: method,
  });
const grantKeys = new Set<string>();
const permissionEvents = new Set<(event: DappPermissionEvent) => void>();
const keyFor = (scope: DappGrantScope) => JSON.stringify([scope.networkId, scope.accountId, scope.origin]);
let rejectPermissionWrite = false;
let permissionRevision = 0;
const permissions: DappPermissionStore = {
  has: scope => grantKeys.has(keyFor(scope)),
  grant: scope => {
    if (rejectPermissionWrite) throw new Error('realm-write-failed');
    grantKeys.add(keyFor(scope));
    permissionRevision += 1;
    for (const listener of permissionEvents) listener({ kind: 'granted', scope });
  },
  revoke: scope => {
    grantKeys.delete(keyFor(scope));
    permissionRevision += 1;
    for (const listener of permissionEvents) listener({ kind: 'revoked', scope });
  },
  revokeAccount: accountId => {
    for (const key of [...grantKeys]) {
      if (JSON.parse(key)[1] === accountId) grantKeys.delete(key);
    }
    permissionRevision += 1;
    for (const listener of permissionEvents) listener({ kind: 'account-revoked', accountId });
  },
  list: () => [],
  subscribe: listener => {
    permissionEvents.add(listener);
    return () => {
      permissionEvents.delete(listener);
    };
  },
  getRevision: () => permissionRevision,
};
function hasDappReadGrant(origin: string, accountId: string, networkId: string): boolean {
  return permissions.has({ origin, accountId, networkId });
}

const replies = jest.fn();
const goBack = jest.fn();
const goForward = jest.fn();
const reload = jest.fn();
const navigateClose = jest.fn();
const onTransportUnavailable = jest.fn();
const onVisit = jest.fn();
let testCatalogEntry: DappCatalogEntry | undefined;
let testTracking: DappContractTracking | undefined;
let testSwitch: ((id: string, origin: string) => Promise<void>) | undefined;
let testAccounts: readonly AccountRecord[] | undefined;
const copyWebsite = jest.fn(async (_origin: string) => undefined);
const openExternalOrigin = jest.fn(async (_origin: string) => undefined);
const shareWebsite = jest.fn(async (_origin: string) => undefined);
let subscriber: (() => void) | undefined;
let subscribeEdgeNavigation: React.ComponentProps<typeof DappBrowserScreen>['subscribeAndroidEdgeNavigation'];

function render(
  active = true,
  signTransaction: DappTransactionSigner = async () => ({ status: 'invalid' }),
  trustedCatalogOrigin?: string,
  showNotification?: (origin: string, title: string, body: string, expiresAt: number) => boolean,
  signMessage?: DappMessageSigner,
  addAsset?: DappAssetRequest,
  signAuthorization?: DappAuthorizationSigner,
  publicSelection = selection,
) {
  si = 0;
  ri = 0;
  return DappBrowserScreen({
    url: 'https://demo.example.org/start',
    active,
    onClose: navigateClose,
    subscribeAndroidEdgeNavigation: subscribeEdgeNavigation,
    onTransportUnavailable,
    onVisit,
    copyWebsite,
    openExternalOrigin,
    shareWebsite,
    trackContract: testTracking,
    catalogEntry: testCatalogEntry,
    onSwitchAccount: testSwitch,
    accountChoices: testAccounts,
    currentSelection: () => publicSelection,
    subscribeSelection: callback => {
      subscriber = callback;
      return () => {
        subscriber = undefined;
      };
    },
    createNonce: () => token,
    signTransaction,
    signMessage,
    signAuthorization,
    addAsset,
    permissions,
    trustedCatalogOrigin,
    showNotification,
    notificationNow: () => Math.floor(performance.now()),
    BrowserSurface,
  });
}
function browserMenu(draw = () => render()) {
  const tree = draw();
  if (find(tree, node => node.props.label === 'dapps.browser.reload')) return tree;
  find(tree, node => node.props.label === 'dapps.browser.connection')?.props.onPress?.();
  return draw();
}

type NodeProps = Readonly<{
  children?: React.ReactNode;
  label?: string;
  accessibilityLabel?: string;
  identity?: React.ReactElement<React.ComponentProps<typeof AccountIdentity>>;
  title?: string;
  selectable?: boolean;
  style?: StyleProp<TextStyle>;
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { height: number; width: number } } }) => void;
  numberOfLines?: number;
  selectedAccountId?: string;
  accounts?: readonly AccountRecord[];
  onSelectAccount?: (id: string) => Promise<void>;
  onAllowOnce?: () => void;
  onAllowAlways?: () => void;
  onConfirm?: (passphrase: string) => void;
  onAcknowledgeMemo?: () => void;
  memoAcknowledged?: boolean;
  onReject?: () => void;
  source?: string;
  fee?: string;
  operationCount?: number;
  onMessage?: DappBrowserSurfaceProps['onMessage'];
  onReplyExpired?: DappBrowserSurfaceProps['onReplyExpired'];
  onNavigation?: DappBrowserSurfaceProps['onNavigation'];
  onPageAppearance?: DappBrowserSurfaceProps['onPageAppearance'];
  onDocumentStart?: DappBrowserSurfaceProps['onDocumentStart'];
  onUnavailable?: DappBrowserSurfaceProps['onUnavailable'];
  shouldLoad?: DappBrowserSurfaceProps['shouldLoad'];
  disabled?: boolean;
  failed?: boolean;
  busy?: boolean;
  expiresAt?: number;
  onExpired?: () => void;
  onPresenceChange?: (present: boolean) => void;
}>;
function find(
  root: React.ReactNode,
  predicate: (node: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps> | undefined {
  if (!React.isValidElement<NodeProps>(root)) return undefined;
  if (predicate(root)) return root;
  for (const child of React.Children.toArray(root.props.children)) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return undefined;
}
beforeEach(() => {
  mockWindow = { width: 390, height: 844, fontScale: 1, scale: 2 };
  testTracking = undefined;
  testCatalogEntry = undefined;
  testSwitch = undefined;
  testAccounts = undefined;
  slots.length = 0;
  refs.length = 0;
  effects.length = 0;
  replies.mockClear();
  goBack.mockClear();
  goForward.mockClear();
  reload.mockClear();
  navigateClose.mockClear();
  onTransportUnavailable.mockClear();
  onVisit.mockClear();
  copyWebsite.mockClear();
  openExternalOrigin.mockClear();
  shareWebsite.mockClear();
  subscriber = undefined;
  subscribeEdgeNavigation = undefined;
  grantKeys.clear();
  permissionEvents.clear();
  rejectPermissionWrite = false;
  permissionRevision = 0;
});

it('matches the browser shell and status/gesture padding to the header without removing safe insets', () => {
  const screen = render();
  expect(screen.type).toBe(Screen);
  expect(screen.props).toMatchObject({ safeAreaBackgroundColor: createAppearanceTheme(false).colors.surface,
    contentInset: 'none', scrollable: false });
  expect(screen.props.safeAreaEdges).toBeUndefined();
  const theme = createAppearanceTheme(true);
  const style = createStyles(theme);
  expect(StyleSheet.flatten(style.root)?.backgroundColor).toBe(theme.colors.surface);
  expect(StyleSheet.flatten(style.header)?.backgroundColor).toBe(theme.colors.surface);
});

it.each(['warning', 'dark'] as const)('keeps the network indicator outlined on a %s background', tone => {
  const light = createAppearanceTheme(false);
  const dark = createAppearanceTheme(true);
  const background = (tone === 'warning' ? light.colors.warning : dark.colors.surface) as `#${string}`;
  const theme = createDappChromeTheme(background, light, dark);
  const styles = createStyles(theme);
  if (tone === 'warning') expect(styles.testnetDot.backgroundColor).toBe(styles.header.backgroundColor);
  expect(styles.headerNetworkDot).toMatchObject({ borderWidth: 1, borderColor: theme.colors.textPrimary });
  expect(styles.headerNetworkDot.borderColor).not.toBe(styles.header.backgroundColor);
});

it('uses only the active document appearance for browser chrome and restores fallback on navigation', () => {
  const light = createAppearanceTheme(false);
  const dark = createAppearanceTheme(true);
  const first = render();
  const browser = find(first, node => node.type === BrowserSurface)!;
  const origin = 'https://demo.example.org';
  const background = () => render().props.safeAreaBackgroundColor;
  browser.props.onPageAppearance?.('dark', origin); // no committed document yet
  expect(background()).toBe(light.colors.surface);
  browser.props.onDocumentStart?.(origin + '/start');
  browser.props.onPageAppearance?.('dark', 'https://other.example.org');
  expect(background()).toBe(light.colors.surface);
  browser.props.onPageAppearance?.('dark', origin);
  const screen = render();
  expect(screen.props.safeAreaBackgroundColor).toBe(dark.colors.surface);
  const bar = find(screen, node => node.type === StatusBar);
  expect(bar?.props).toMatchObject({ barStyle: 'light-content' });
  const header = find(screen, node => node.type === AppThemeProvider);
  expect(header?.props).toMatchObject({ theme: dark });
  expect(find(screen, node => node.props.label === 'dapps.browser.close')).toBeDefined();
  const pale = light.colors.background as `#${string}`;
  browser.props.onPageAppearance?.({ solidBackground: pale }, origin);
  const exact = render();
  expect(exact.props.safeAreaBackgroundColor).toBe(pale);
  expect(find(exact, node => node.type === AppThemeProvider)?.props).toMatchObject({
    theme: { colors: { surface: pale } },
  });
  expect(find(exact, node => node.type === StatusBar)?.props).toMatchObject({ barStyle: 'dark-content' });


  browser.props.onNavigation?.({ url: 'https://other.example.org/next', canGoBack: true, canGoForward: false });
  browser.props.onPageAppearance?.('dark', origin);
  expect(background()).toBe(light.colors.surface);
  browser.props.onDocumentStart?.('https://other.example.org/next');
  browser.props.onPageAppearance?.('dark', 'https://other.example.org');
  expect(background()).toBe(dark.colors.surface);
  browser.props.onPageAppearance?.('default', 'https://other.example.org');
  expect(background()).toBe(light.colors.surface);
});

describe('Android dApp system Back', () => {
  const origin = 'https://demo.example.org';
  const currentUrl = origin + '/current';
  const firstUrl = origin + '/start';
  const routePlatform = Platform.OS;
  const remove = jest.fn();
  let systemBack: (() => boolean | null | undefined) | undefined;
  let edgeNavigate: ((direction: 'back' | 'forward') => void) | undefined;
  const removeForward = jest.fn();

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    systemBack = undefined;
    edgeNavigate = undefined;
    remove.mockClear();
    removeForward.mockClear();
    subscribeEdgeNavigation = listener => {
      edgeNavigate = listener;
      return removeForward;
    };
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      systemBack = () => listener({ type: 'hardwareBackPress', timeStamp: 0 });
      return { remove };
    });
  });
  afterEach(() => {
    jest.mocked(BackHandler.addEventListener).mockRestore();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: routePlatform });
  });

  const setup = (draw = render) => {
    const browser = find(draw(), node => node.type === BrowserSurface)!;
    const cleanups = effects.map(effect => effect());
    const cleanup = () => cleanups.forEach(dispose => dispose?.());
    expect(BackHandler.addEventListener).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    refs[1].current = { reply: replies, goBack, goForward, reload };
    browser.props.onDocumentStart?.(currentUrl);
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: true, canGoForward: false });
    return { browser, cleanup };
  };

  it('traverses a current WebView entry once, ignores duplicate native history and closes at the first entry', () => {
    const { browser, cleanup } = setup();
    expect(systemBack?.()).toBe(true);
    expect(systemBack?.()).toBe(true);
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: true, canGoForward: false });
    expect(systemBack?.()).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(navigateClose).not.toHaveBeenCalled();

    browser.props.onDocumentStart?.(firstUrl);
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: true, canGoForward: false });
    expect(systemBack?.()).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
    browser.props.onNavigation?.({ url: firstUrl, canGoBack: false, canGoForward: true });
    expect(systemBack?.()).toBe(true);
    expect(systemBack?.()).toBe(true);
    expect(navigateClose).toHaveBeenCalledTimes(1);
    expect(goForward).not.toHaveBeenCalled();
    cleanup?.();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('routes a committed back edge through the same history and first-page exit rules', () => {
    const { browser, cleanup } = setup();
    edgeNavigate?.('back');
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(navigateClose).not.toHaveBeenCalled();
    browser.props.onDocumentStart?.(firstUrl);
    browser.props.onNavigation?.({ url: firstUrl, canGoBack: false, canGoForward: true });
    edgeNavigate?.('forward');
    expect(goForward).toHaveBeenCalledTimes(1);
    browser.props.onDocumentStart?.(currentUrl);
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: false, canGoForward: false });
    edgeNavigate?.('back');
    expect(navigateClose).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('uses only settled forward history and stays put when no next page exists', () => {
    const { browser, cleanup } = setup();
    expect(edgeNavigate).toBeDefined();
    edgeNavigate?.('forward');
    expect(goForward).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();

    expect(systemBack?.()).toBe(true);
    edgeNavigate?.('forward');
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(goForward).not.toHaveBeenCalled();
    browser.props.onDocumentStart?.(firstUrl);
    browser.props.onNavigation?.({ url: firstUrl, canGoBack: false, canGoForward: true });

    edgeNavigate?.('forward');
    edgeNavigate?.('forward');
    expect(goForward).toHaveBeenCalledTimes(1);
    expect(navigateClose).not.toHaveBeenCalled();
    browser.props.onDocumentStart?.(currentUrl);
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: true, canGoForward: false });
    edgeNavigate?.('forward');
    expect(goForward).toHaveBeenCalledTimes(1);
    expect(navigateClose).not.toHaveBeenCalled();
    cleanup();
    expect(removeForward).toHaveBeenCalledTimes(1);
  });

  it('does not dismiss a connection approval or move a backgrounded browser on forward', () => {
    const { browser } = setup();
    browser.props.onNavigation?.({ url: currentUrl, canGoBack: true, canGoForward: true });
    browser.props.onMessage?.(request('REQUEST_ACCESS', 410), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
    edgeNavigate?.('forward');
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
    expect(goForward).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();

    render(false);
    edgeNavigate?.('forward');
    expect(goForward).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();
  });

  it.each(['system back', 'back', 'forward', 'reload'])(
    'recovers from %s with no native completion, without replaying stale history',
    action => {
      const { browser } = setup();
      const unchanged = { url: currentUrl, canGoBack: true, canGoForward: true };
      browser.props.onNavigation?.(unchanged);
      jest.useFakeTimers();
      try {
        if (action === 'system back') expect(systemBack?.()).toBe(true);
        else find(browserMenu(), node => node.props.label === 'dapps.browser.' + action)?.props.onPress?.();
        const expectedBackCalls = action === 'back' || action === 'system back' ? 1 : 0;
        expect(goBack).toHaveBeenCalledTimes(expectedBackCalls);
        expect(goForward).toHaveBeenCalledTimes(action === 'forward' ? 1 : 0);
        expect(reload).toHaveBeenCalledTimes(action === 'reload' ? 1 : 0);

        jest.advanceTimersByTime(2_999);
        browser.props.onNavigation?.(unchanged);
        expect(systemBack?.()).toBe(true);
        expect(goBack).toHaveBeenCalledTimes(expectedBackCalls);
        expect(navigateClose).not.toHaveBeenCalled();

        jest.advanceTimersByTime(2);
        // Expiry alone does not leave the dApp. A deliberate subsequent Back does.
        expect(navigateClose).not.toHaveBeenCalled();
        expect(systemBack?.()).toBe(true);
        expect(goBack).toHaveBeenCalledTimes(expectedBackCalls);
        expect(navigateClose).toHaveBeenCalledTimes(1);
        expect(systemBack?.()).toBe(true);
        expect(navigateClose).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('uses a late valid native update if it arrives before the next Back', () => {
    const { browser } = setup();
    jest.useFakeTimers();
    try {
      expect(systemBack?.()).toBe(true);
      jest.advanceTimersByTime(4_000);
      browser.props.onNavigation?.({
        url: origin + '/previous', canGoBack: true, canGoForward: true, sameDocumentHistory: true,
      });
      expect(systemBack?.()).toBe(true);
      expect(goBack).toHaveBeenCalledTimes(2);
      expect(navigateClose).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not let expiry close a backgrounded or unmounted route', () => {
    const { cleanup } = setup();
    jest.useFakeTimers();
    try {
      expect(systemBack?.()).toBe(true);
      render(false);
      jest.advanceTimersByTime(4_000);
      expect(systemBack?.()).toBe(false);
      expect(navigateClose).not.toHaveBeenCalled();
      cleanup();
      expect(remove).toHaveBeenCalledTimes(1);
      expect(navigateClose).not.toHaveBeenCalled();
      expect(goBack).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('dismisses the browser menu before handling history', () => {
    setup();
    browserMenu();
    expect(systemBack?.()).toBe(true);
    expect(goBack).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();
    expect(find(render(), node => node.props.label === 'dapps.browser.back')).toBeUndefined();
    expect(systemBack?.()).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('rejects consent first and preserves the toolbar document guard during same-document Back', () => {
    const { browser } = setup();
    browser.props.onMessage?.(request('REQUEST_ACCESS', 401), origin);
    const approveOld = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(approveOld).toBeDefined();
    expect(systemBack?.()).toBe(true);
    approveOld?.();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(false);
    expect(goBack).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();

    expect(systemBack?.()).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
    browser.props.onNavigation?.({ url: firstUrl, canGoBack: false, canGoForward: true });
    browser.props.onMessage?.(request('REQUEST_ACCESS', 402), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
    browser.props.onNavigation?.({ url: firstUrl, canGoBack: false, canGoForward: true, sameDocumentHistory: true });
    browser.props.onMessage?.(request('REQUEST_ACCESS', 403), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
  });

  it('cancels a reviewed request before navigating and ignores its old confirm callback', () => {
    const sign = jest.fn(async () => 'fixture-signature');
    const draw = () => render(true, undefined, undefined, undefined, sign);
    const { browser } = setup(draw);
    browser.props.onMessage?.(request('REQUEST_ACCESS', 404), origin);
    find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    browser.props.onMessage?.(JSON.stringify({
      source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
      token,
      messageId: 405,
      type: 'SUBMIT_BLOB',
      apiVersion: '4.0.0',
      blob: 'Review test fixture',
    }), origin, '74f3db5b-10b8-4abd-8198-cfc869980745');
    const confirm = find(draw(), node => node.type === DappSignSheet)?.props.onConfirm;
    expect(confirm).toBeDefined();
    expect(systemBack?.()).toBe(true);
    confirm?.('test-only');
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
    expect(sign).not.toHaveBeenCalled();
    expect(goBack).not.toHaveBeenCalled();
    expect(systemBack?.()).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('does not reuse old document history during a cross-origin handoff', () => {
    const { browser } = setup();
    browser.props.onNavigation?.({ url: 'https://next.example.org/', canGoBack: true, canGoForward: false });
    expect(systemBack?.()).toBe(true);
    expect(goBack).not.toHaveBeenCalled();
    expect(navigateClose).toHaveBeenCalledTimes(1);
  });

  it('exits instead of using a hidden menu or history from a replaced wallet selection', () => {
    setup();
    browserMenu();
    subscriber?.();
    render();
    expect(systemBack?.()).toBe(true);
    expect(goBack).not.toHaveBeenCalled();
    expect(navigateClose).toHaveBeenCalledTimes(1);
  });

  it('does not act on foreground loss, and does not register on iOS', () => {
    setup();
    render(false);
    expect(systemBack?.()).toBe(false);
    expect(goBack).not.toHaveBeenCalled();
    expect(navigateClose).not.toHaveBeenCalled();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    jest.mocked(BackHandler.addEventListener).mockClear();
    render();
    effects.at(-1)?.();
    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
  });
});

describe('S15 browser product bridge is real but explicitly consent-gated', () => {
  it('retires the browser and reports active transport failure once', () => {
    const browser = find(render(), node => node.type === BrowserSurface);
    browser?.props.onUnavailable?.();
    browser?.props.onUnavailable?.();
    expect(onTransportUnavailable).toHaveBeenCalledTimes(1);
    expect(find(render(), node => node.type === BrowserSurface)).toBeUndefined();
  });

  it('does not ask for fallback if transport failure arrives after closing', () => {
    const tree = render();
    const browser = find(tree, node => node.type === BrowserSurface);
    find(tree, node => node.props.label === 'dapps.browser.close')?.props.onPress?.();
    expect(navigateClose).toHaveBeenCalled();
    browser?.props.onUnavailable?.();
    expect(onTransportUnavailable).not.toHaveBeenCalled();
  });

  it('records public document starts, strips private URL parts and ignores callbacks after close', () => {
    const tree = render();
    const browser = find(tree, node => node.type === BrowserSurface);
    expect(onVisit).not.toHaveBeenCalled();
    browser?.props.shouldLoad?.('https://demo.example.org/start');
    expect(onVisit).not.toHaveBeenCalled();
    browser?.props.onDocumentStart?.('about:blank');
    expect(onVisit).not.toHaveBeenCalled();
    browser?.props.onDocumentStart?.('https://demo.example.org/start?token=private#private');
    expect(onVisit).toHaveBeenCalledWith('https://demo.example.org');
    find(tree, node => node.props.label === 'dapps.browser.close')?.props.onPress?.();
    browser?.props.onDocumentStart?.('https://late.example.org');
    expect(onVisit).toHaveBeenCalledTimes(1);
  });

  it('passes only canonical authority from a React Native pathless document start to Recent', () => {
    const originalURL = global.URL;
    global.URL = jest.requireActual<{ URL: typeof URL }>('react-native/Libraries/Blob/URL').URL;
    try {
      const browser = find(render(), node => node.type === BrowserSurface);
      browser?.props.onDocumentStart?.('https://demo.example.org?session=private');
      expect(onVisit).toHaveBeenCalledWith('https://demo.example.org');
      expect(JSON.stringify(onVisit.mock.calls)).not.toContain('private');
    } finally {
      global.URL = originalURL;
    }
  });

  it('ignores document events while backgrounded', () => {
    const tree = render();
    const browser = find(tree, node => node.type === BrowserSurface);
    render(false);
    browser?.props.onDocumentStart?.('https://demo.example.org/start');
    expect(onVisit).not.toHaveBeenCalled();
  });

  it('allows any public HTTPS navigation and keeps non-public targets out of the browser', () => {
    const tree = render();
    const webview = find(tree, node => node.type === BrowserSurface);
    expect(webview).toBeDefined();
    expect(webview?.props.shouldLoad?.('https://demo.example.org/next')).toBe(true);
    expect(webview?.props.shouldLoad?.('https://other.example.org/app#swap')).toBe(true);
    expect(webview?.props.shouldLoad?.('about:blank')).toBe(true);
    expect(webview?.props.shouldLoad?.('https://fake.demo.example.org/')).toBe(true);
    expect(webview?.props.shouldLoad?.('http://demo.example.org/')).toBe(false);
    expect(webview?.props.shouldLoad?.('https://127.0.0.1/')).toBe(false);
    expect(find(tree, node => node.props.label === 'dapps.browser.back')).toBeUndefined();
    const back = find(browserMenu(), node => node.props.label === 'dapps.browser.back');
    expect(back?.props.disabled).toBe(true);
    refs[1].current = { reply: replies, goBack, goForward, reload };
    webview?.props.onNavigation?.({
      url: 'https://other.example.org/app#swap',
      canGoBack: true,
      canGoForward: false,
    });
    const moved = render();
    expect(find(moved, node => node.type === BrowserSurface)).toBeDefined();
    expect(find(moved, node => node.props.children === 'https://other.example.org')).toBeDefined();
    find(browserMenu(), node => node.props.label === 'dapps.browser.back')?.props.onPress?.();
    find(browserMenu(), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
    expect(find(browserMenu(), node => node.props.label === 'dapps.browser.forward')?.props.disabled).toBe(true);
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(goForward).not.toHaveBeenCalled();
    find(moved, node => node.props.label === 'dapps.browser.close')?.props.onPress?.();
    expect(navigateClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['SUBMIT_TOKEN', { contractId: 'C123', assetType: 'soroban', decimals: 7 }],
    ['SUBMIT_AUTH_ENTRY', { entryXdr: 'AAAA', apiVersion: '1' }],
  ] as const)('replies with unsupported for a valid %s page request without prompting or signing', (type, fields) => {
    const signer = jest.fn(async () => ({ status: 'invalid' as const }));
    render(true, signer);
    refs[1].current = { reply: replies };
    const browser = find(render(true, signer), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        messageId: 63,
        type,
        ...fields,
      }),
      'https://demo.example.org/start',
    );
    expect(replies).toHaveBeenCalledWith({
      source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
      messagedId: 63,
      error: 'unsupported',
      apiError: { code: -1, apiCode: -1, message: 'unsupported' },
    });
    expect(signer).not.toHaveBeenCalled();
    expect(find(render(true, signer), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
  });

  it('permits read-only Freighter access for the first exact trusted catalog document without storing a grant', () => {
    const signer = jest.fn(async () => ({ status: 'invalid' as const }));
    const origin = 'https://demo.example.org';
    render(true, signer, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, signer, origin), node => node.type === BrowserSurface);
    webview?.props.onDocumentStart?.(origin + '/start');
    const target = { replyId: '74f3db5b-10b8-4abd-8198-cfc869980742' };
    const url = origin + '/start';
    webview?.props.onMessage?.(request('REQUEST_ALLOWED_STATUS', 81), origin, target.replyId, undefined, url);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 82), origin, target.replyId, undefined, url);
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 83), origin, target.replyId, undefined, url);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 81, isAllowed: true }), target);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 82, publicKey: 'GSOURCE' }), target);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 83, publicKey: 'GSOURCE' }), target);
    expect(find(render(true, signer, origin), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(hasDappReadGrant(origin, 'wallet1', 'stellar-testnet')).toBe(false);
    expect(signer).not.toHaveBeenCalled();
  });

  it('waits for the native first-document commit and rejects a same-origin URL mismatch', () => {
    const origin = 'https://demo.example.org';
    const url = origin + '/start';
    render(true, undefined, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, undefined, origin), node => node.type === BrowserSurface);
    const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 73), origin, replyId);
    webview?.props.onDocumentStart?.(url);
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 74), origin, replyId);
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 75), origin, replyId, undefined, origin + '/redirect');
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 77), origin, replyId, undefined, url);
    for (const messagedId of [73, 74, 75, 77]) {
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId, error: 'not-authorized' }), {
        replyId,
      });
    }
  });

  it('replies to explicit read consent on the requesting document channel', () => {
    const origin = 'https://demo.example.org';
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    const target = { replyId: '74f3db5b-10b8-4abd-8198-cfc869980742' };
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 76), origin, target.replyId);
    const consent = find(render(), node => node.type === DappConnectSheet);
    consent?.props.onAllowOnce?.();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 76, publicKey: 'GSOURCE' }), target);
  });

  it('rejects forged trusted subdomains and permanently drops implicit access after changing origin and returning', () => {
    const origin = 'https://demo.example.org';
    render(true, undefined, 'https://demo.example.org.evil.example');
    refs[1].current = { reply: replies };
    let webview = find(
      render(true, undefined, 'https://demo.example.org.evil.example'),
      node => node.type === BrowserSurface,
    );
    webview?.props.onMessage?.(request('REQUEST_ALLOWED_STATUS', 84), origin + '/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 84, isAllowed: false }));

    // Start a separate trusted browser and then leave its initial document.
    slots.length = 0;
    refs.length = 0;
    effects.length = 0;
    replies.mockClear();
    render(true, undefined, origin);
    refs[1].current = { reply: replies };
    webview = find(render(true, undefined, origin), node => node.type === BrowserSurface);
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onDocumentStart?.('https://other.example.org/');
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 85), 'https://other.example.org/');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 85, error: 'not-authorized' }));
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 86), origin + '/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 86, error: 'not-authorized' }));
  });

  it('retires curated read permission on a native cross-origin navigation event without document-start', () => {
    const origin = 'https://demo.example.org';
    render(true, undefined, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, undefined, origin), node => node.type === BrowserSurface);
    webview?.props.onNavigation?.({
      url: 'https://other.example.org/',
      canGoBack: true,
      canGoForward: false,
    });
    webview?.props.onMessage?.(request('REQUEST_ALLOWED_STATUS', 92), origin + '/start');
    expect(replies).not.toHaveBeenCalled();
  });

  it('retires the implicit read permission on a same-origin reload, without a durable grant', () => {
    const origin = 'https://demo.example.org';
    render(true, undefined, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, undefined, origin), node => node.type === BrowserSurface);
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 87), origin, undefined, undefined, origin + '/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 87, publicKey: 'GSOURCE' }));
    replies.mockClear();
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 88), origin, undefined, undefined, origin + '/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 88, error: 'not-authorized' }));
    expect(hasDappReadGrant(origin, 'wallet1', 'stellar-testnet')).toBe(false);
  });

  it('requires explicit transaction inspection even in a trusted read-only catalog session', async () => {
    const signer = jest.fn(async () => ({ status: 'invalid' as const }));
    const origin = 'https://demo.example.org';
    render(true, signer, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, signer, origin), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        token,
        type: 'SUBMIT_TRANSACTION',
        messageId: 89,
        networkPassphrase: selection.networkPassphrase,
        transactionXdr: 'AAAA',
      }),
      origin + '/start',
      undefined,
      undefined,
      origin + '/start',
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(signer).toHaveBeenCalledWith(expect.objectContaining({ phase: 'inspect', accountId: 'wallet1' }));
    expect(signer).toHaveBeenCalledTimes(1);
    expect(hasDappReadGrant(origin, 'wallet1', 'stellar-testnet')).toBe(false);
  });

  it('explicit account grant revocation retires even a temporary catalog read session', () => {
    const origin = 'https://demo.example.org';
    render(true, undefined, origin);
    refs[1].current = { reply: replies };
    const webview = find(render(true, undefined, origin), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 90), origin, undefined, undefined, origin + '/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 90, publicKey: 'GSOURCE' }));
    for (const effect of effects.splice(0)) effect();
    permissions.revoke({ origin, accountId: 'wallet1', networkId: 'stellar-testnet' });
    replies.mockClear();
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 91), origin, undefined, undefined, origin + '/start');
    expect(replies).not.toHaveBeenCalled();
    expect(find(render(true, undefined, origin), node => node.type === BrowserSurface)).toBeUndefined();
  });

  it('does not reveal the address before a separate read-only permission decision', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 1), 'https://demo.example.org/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ error: 'not-authorized' }));
    replies.mockClear();
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    const prompt = render();
    const sheet = find(prompt, node => node.type === DappConnectSheet);
    expect(sheet).toBeDefined();
    sheet?.props.onAllowOnce?.();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ publicKey: 'GSOURCE', messagedId: 2 }));
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
  });

  it('remembers allow-always for the same account and network', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways?.();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(true);
    replies.mockClear();
    webview?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 3), 'https://demo.example.org/start');
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ publicKey: 'GSOURCE', messagedId: 3 }));
  });

  it('does not persist stale allow-always decisions after session retirement', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    const sheet = find(render(), node => node.type === DappConnectSheet);
    for (const effect of effects.splice(0)) effect();
    subscriber?.();
    sheet?.props.onAllowAlways?.();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
  });

  it('retires manual consent as soon as cross-origin navigation is reported', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    const original = 'https://demo.example.org';
    const next = 'https://next.example.org';
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 42), original, '74f3db5b-10b8-4abd-8198-cfc869980742');
    const oldApprove = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(oldApprove).toBeDefined();

    webview?.props.onNavigation?.({ url: next + '/', canGoBack: true, canGoForward: false });
    oldApprove?.();
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 43), original, '74f3db5b-10b8-4abd-8198-cfc869980743');
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(hasDappReadGrant(original, selection.accountId, selection.networkId)).toBe(false);
    expect(replies).not.toHaveBeenCalled();

    webview?.props.onDocumentStart?.(next + '/');
    const nextReplyId = '74f3db5b-10b8-4abd-8198-cfc869980744';
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 44), next, nextReplyId);
    const newApprove = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(newApprove).toBeDefined();
    oldApprove?.();
    expect(hasDappReadGrant(original, selection.accountId, selection.networkId)).toBe(false);
    expect(hasDappReadGrant(next, selection.accountId, selection.networkId)).toBe(false);
    newApprove?.();
    expect(hasDappReadGrant(next, selection.accountId, selection.networkId)).toBe(true);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 44, publicKey: 'GSOURCE' }), {
      replyId: nextReplyId,
    });
  });

  it.each(['back', 'forward'] as const)('reopens manual consent only after confirmed same-document toolbar %s', action => {
    render();
    refs[1].current = { reply: replies, goBack, goForward, reload };
    const webview = find(render(), node => node.type === BrowserSurface);
    const origin = 'https://demo.example.org';
    const navigation = { url: origin + '/next', canGoBack: true, canGoForward: true };
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onNavigation?.(navigation);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 80), origin);
    const oldApprove = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(oldApprove).toBeDefined();

    find(browserMenu(), node => node.props.label === `dapps.browser.${action}`)?.props.onPress?.();
    expect(action === 'back' ? goBack : goForward).toHaveBeenCalledTimes(1);
    oldApprove?.();
    webview?.props.onNavigation?.(navigation);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 81), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(false);

    webview?.props.onNavigation?.({ ...navigation, sameDocumentHistory: true });
    const replyId = '74f3db5b-10b8-4abd-8198-cfc869980745';
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 82), origin, replyId);
    const newApprove = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(newApprove).toBeDefined();
    oldApprove?.();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(false);
    newApprove?.();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(true);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 82, publicKey: 'GSOURCE' }), { replyId });
  });

  it.each(['reload', 'cross-origin'] as const)('does not reopen retired consent from a history event after %s', action => {
    render();
    refs[1].current = { reply: replies, goBack, goForward, reload };
    const webview = find(render(), node => node.type === BrowserSurface);
    const origin = 'https://demo.example.org';
    const navigation = { url: origin + '/next', canGoBack: true, canGoForward: true };
    webview?.props.onDocumentStart?.(origin + '/start');
    webview?.props.onNavigation?.(navigation);
    find(browserMenu(), node => node.props.label === 'dapps.browser.back')?.props.onPress?.();
    if (action === 'reload') find(browserMenu(), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
    else webview?.props.onNavigation?.({ ...navigation, url: 'https://next.example.org/' });
    webview?.props.onNavigation?.({ ...navigation, sameDocumentHistory: true });
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 83), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(false);
    webview?.props.onDocumentStart?.(origin + '/new');
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 84), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
  });

  it('invalidates the old consent prompt when the user reloads the same URL', () => {
    render();
    refs[1].current = { reply: replies, reload };
    const webview = find(render(), node => node.type === BrowserSurface);
    const origin = 'https://demo.example.org';
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 45), origin);
    const oldApprove = find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways;
    expect(oldApprove).toBeDefined();

    find(browserMenu(), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
    expect(reload).toHaveBeenCalledTimes(1);
    oldApprove?.();
    expect(hasDappReadGrant(origin, selection.accountId, selection.networkId)).toBe(false);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
    expect(replies).not.toHaveBeenCalled();
  });

  it('immediately retires the active browser and blocks stale requests after a revoke', () => {
    render();
    refs[1].current = { reply: replies };
    const browser = find(render(), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 50), 'https://demo.example.org/start');
    find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways?.();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(true);
    for (const effect of effects.splice(0)) effect();
    permissions.revoke({ origin: 'https://demo.example.org', accountId: 'wallet1', networkId: 'stellar-testnet' });
    replies.mockClear();
    browser?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 51), 'https://demo.example.org/start');
    expect(replies).not.toHaveBeenCalled();
    expect(find(render(), node => node.type === BrowserSurface)).toBeUndefined();
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
  });

  it('fails closed rather than falling back to allow-once when durable grant storage fails', () => {
    render();
    refs[1].current = { reply: replies };
    const browser = find(render(), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 55), 'https://demo.example.org/start');
    rejectPermissionWrite = true;
    find(render(), node => node.type === DappConnectSheet)?.props.onAllowAlways?.();
    expect(replies).toHaveBeenCalledWith({
      source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
      messagedId: 55,
      error: 'permission-storage-failed',
    });
    expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
    expect(find(render(), node => node.type === BrowserSurface)).toBeUndefined();
    replies.mockClear();
    browser?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 56), 'https://demo.example.org/start');
    expect(replies).not.toHaveBeenCalled();
  });

  it.each(['once', 'always'] as const)(
    'retires a deleted account with %s consent and ignores other accounts',
    consent => {
      render();
      refs[1].current = { reply: replies };
      const browser = find(render(), node => node.type === BrowserSurface);
      const origin = 'https://demo.example.org';
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 101), origin);
      const prompt = find(render(), node => node.type === DappConnectSheet);
      if (consent === 'always') prompt?.props.onAllowAlways?.();
      else prompt?.props.onAllowOnce?.();
      for (const effect of effects.splice(0)) effect();
      permissions.revokeAccount('other-account');
      replies.mockClear();
      browser?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 102), origin);
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 102, publicKey: selection.address }));
      permissions.revokeAccount(selection.accountId);
      replies.mockClear();
      browser?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 103), origin);
      prompt?.props.onAllowAlways?.();
      expect(replies).not.toHaveBeenCalled();
      expect(find(render(), node => node.type === BrowserSurface)).toBeUndefined();
      expect(permissions.has({ origin, accountId: selection.accountId, networkId: selection.networkId })).toBe(false);
    },
  );

  it('resets message deduplication for a new same-URL document', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ALLOWED_STATUS', 14), 'https://demo.example.org');
    expect(replies).toHaveBeenCalledTimes(1);
    webview?.props.onDocumentStart?.('https://demo.example.org/start');
    webview?.props.onMessage?.(request('REQUEST_ALLOWED_STATUS', 14), 'https://demo.example.org');
    expect(replies).toHaveBeenCalledTimes(2);
  });

  it('shows the transaction from the session and returns the signed envelope', async () => {
    const signTransaction: DappTransactionSigner = async input => {
      if (input.phase === 'inspect')
        return {
          status: 'ready',
          intent: {
            hash: 'mockhash',
            source: 'GSOURCE',
            sequence: '7',
            fee: '100',
            memo: null,
            operations: [{ type: 'payment', source: 'GSOURCE', destination: 'GDEST', amount: '2', assetCode: 'XLM' }],
          },
        };
      return { status: 'signed', signedTransaction: 'BBBB', signerAddress: input.accountAddress };
    };
    const signed = jest.fn(signTransaction);
    render(true, signed);
    refs[1].current = { reply: replies };
    const webview = find(render(true, signed), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    find(render(true, signed), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    webview?.props.onMessage?.(
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        token,
        messageId: 4,
        type: 'SUBMIT_TRANSACTION',
        transactionXdr: 'AAAA',
      }),
      'https://demo.example.org/start',
      '74f3db5b-10b8-4abd-8198-cfc869980742',
    );
    await Promise.resolve();
    await Promise.resolve();
    const sheet = find(render(true, signed), node => node.type === DappSignSheet);
    expect(sheet?.props).toMatchObject({
      intent: { source: 'GSOURCE', fee: '100', operations: [{ destination: 'GDEST' }] },
      network: 'Testnet',
    });
    sheet?.props.onConfirm?.('secret');
    await Promise.resolve();
    await Promise.resolve();
    expect(signed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        phase: 'sign',
        transactionXdrBase64: 'AAAA',
        reviewedHash: 'mockhash',
        appPassphrase: 'secret',
      }),
    );
    expect(replies).toHaveBeenCalledWith(
      expect.objectContaining({ signedTransaction: 'BBBB', signerAddress: 'GSOURCE', messagedId: 4 }),
      { replyId: '74f3db5b-10b8-4abd-8198-cfc869980742' },
    );
  });

  it.each(['user-cancel', 'system-auth-failed'])('closes a reviewed biometric transaction on %s without prompting for a password', async code => {
    const sign = jest.fn<ReturnType<DappTransactionSigner>, Parameters<DappTransactionSigner>>(async input => {
      if (input.phase === 'inspect') return {
        status: 'ready', biometricReview: Object.freeze({}),
        intent: { hash: 'mockhash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] },
      };
      throw Object.assign(new Error(code), { code });
    });
    const origin = 'https://demo.example.org/start';
    const show = () => render(true, sign);
    const sheet = () => find(show(), node => node.type === DappSignSheet);
    show();
    refs[1].current = { reply: replies };
    const web = find(show(), node => node.type === BrowserSurface);
    web?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
    find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    web?.props.onMessage?.(JSON.stringify({
      source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', token, messageId: 8, type: 'SUBMIT_TRANSACTION', transactionXdr: 'AAAA',
    }), origin, '74f3db5b-10b8-4abd-8198-cfc869980742');
    await Promise.resolve(); await Promise.resolve();
    const initial = sheet();
    expect(initial?.props).toMatchObject({ passphraseRequired: false });
    expect(sign).toHaveBeenCalledTimes(1);
    initial?.props.onConfirm?.('');
    await Promise.resolve(); await Promise.resolve();
    expect(sheet()).toBeUndefined();
    initial?.props.onConfirm?.('');
    expect(sign).toHaveBeenCalledTimes(2);
    expect(replies).toHaveBeenCalledTimes(1);
    expect(replies.mock.calls[0]?.[0]?.signedTransaction).toBeUndefined();
  });

  it('keeps the exact biometric review on wallet-password fallback without sending the ticket to the website', async () => {
    const biometricReview = Object.freeze({});
    const sign = jest.fn<ReturnType<DappTransactionSigner>, Parameters<DappTransactionSigner>>(async input => {
      if (input.phase === 'inspect') return {
        status: 'ready', biometricReview,
        intent: { hash: 'mockhash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] },
      };
      return input.appPassphrase
        ? { status: 'signed', signedTransaction: 'signed-by-password', signerAddress: input.accountAddress }
        : { status: 'passphrase-required' };
    });
    const origin = 'https://demo.example.org/start';
    const show = () => render(true, sign);
    const sheet = () => find(show(), node => node.type === DappSignSheet);
    show();
    refs[1].current = { reply: replies };
    const web = find(show(), node => node.type === BrowserSurface);
    web?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
    find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    web?.props.onMessage?.(JSON.stringify({
      source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', token, messageId: 8, type: 'SUBMIT_TRANSACTION', transactionXdr: 'AAAA',
    }), origin, '74f3db5b-10b8-4abd-8198-cfc869980742');
    await Promise.resolve(); await Promise.resolve();
    const initial = sheet();
    expect(initial?.props).toMatchObject({ passphraseRequired: false });
    expect(sign).toHaveBeenCalledTimes(1);
    initial?.props.onConfirm?.('');
    await Promise.resolve(); await Promise.resolve();
    expect(sign).toHaveBeenCalledTimes(2);
    expect(sign.mock.calls[1]?.[0]).toMatchObject({ phase: 'sign', biometricReview, transactionXdrBase64: 'AAAA' });
    const fallback = sheet();
    expect(fallback?.props).toMatchObject({ passphraseRequired: true, startWithPassphrase: true, failed: false });
    initial?.props.onConfirm?.('');
    expect(sign).toHaveBeenCalledTimes(2);
    expect(replies).not.toHaveBeenCalled();
    fallback?.props.onConfirm?.('fresh wallet password');
    await Promise.resolve(); await Promise.resolve();
    expect(sign.mock.calls[2]?.[0]).toMatchObject({ phase: 'sign', biometricReview, reviewedHash: 'mockhash',
      transactionXdrBase64: 'AAAA', appPassphrase: 'fresh wallet password' });
    expect(replies.mock.calls[0]?.[0]).toMatchObject({ signedTransaction: 'signed-by-password', messagedId: 8 });
    expect(replies.mock.calls[0]?.[0]).not.toHaveProperty('biometricReview');
  });

  it('requires exact acknowledgement after each late Memo warning before any further signing', async () => {
    const origin = 'https://demo.example.org/start';
    const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
    const firstCheck = { required: [], unchecked: ['GDEST'] };
    const secondCheck = { required: [], unchecked: ['GOTHER'] };
    const intent = { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] };
    let attempts = 0;
    const signTransaction = jest.fn<ReturnType<DappTransactionSigner>, Parameters<DappTransactionSigner>>(
      async input => {
        if (input.phase === 'inspect') return { status: 'ready', intent };
        attempts += 1;
        if (attempts === 1) return { status: 'memo-review-required', memoCheck: firstCheck };
        if (attempts === 2) return { status: 'memo-review-required', memoCheck: secondCheck };
        return { status: 'signed', signedTransaction: 'BBBB', signerAddress: input.accountAddress };
      },
    );
    const sheet = () => find(render(true, signTransaction), node => node.type === DappSignSheet);
    const flush = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };
    const browser = find(render(true, signTransaction), node => node.type === BrowserSurface);
    refs[1].current = { reply: replies };
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
    find(render(true, signTransaction), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    browser?.props.onMessage?.(
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        token,
        messageId: 4,
        type: 'SUBMIT_TRANSACTION',
        transactionXdr: 'AAAA',
      }),
      origin,
      replyId,
    );
    await flush();

    const firstConfirm = sheet()?.props.onConfirm;
    firstConfirm?.('initial passphrase');
    await flush();
    const firstWarning = sheet();
    expect(firstWarning?.props).toMatchObject({ memoAcknowledged: false, intent: { memoCheck: firstCheck } });
    firstConfirm?.('stale clean passphrase');
    firstWarning?.props.onConfirm?.('unacknowledged passphrase');
    await flush();
    expect(attempts).toBe(1);
    expect(replies).not.toHaveBeenCalled();

    firstWarning?.props.onAcknowledgeMemo?.();
    expect(sheet()?.props.memoAcknowledged).toBe(true);
    sheet()?.props.onConfirm?.('new passphrase');
    await flush();
    expect(signTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ reviewedMemoCheck: firstCheck }));

    const secondWarning = sheet();
    expect(secondWarning?.props).toMatchObject({ memoAcknowledged: false, intent: { memoCheck: secondCheck } });
    firstWarning?.props.onAcknowledgeMemo?.();
    expect(sheet()?.props.memoAcknowledged).toBe(false);
    secondWarning?.props.onConfirm?.('still unacknowledged');
    await flush();
    expect(attempts).toBe(2);
    expect(replies).not.toHaveBeenCalled();

    secondWarning?.props.onAcknowledgeMemo?.();
    sheet()?.props.onConfirm?.('final passphrase');
    await flush();
    expect(signTransaction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reviewedMemoCheck: secondCheck,
        transactionXdrBase64: 'AAAA',
        reviewedHash: 'hash',
      }),
    );
    expect(replies).toHaveBeenCalledTimes(1);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 4, signedTransaction: 'BBBB' }), {
      replyId,
    });
  });

  it.each([
    ['Soroban', 1_000],
    ['Soroban', 5_000],
    ['Classic offer', 1_000],
    ['Classic offer', 5_000],
  ] as const)('closes %s review at the earlier deadline (native lifetime %i ms)', async (kind, lifetime) => {
    const now = 1_800_000_000_000;
    jest.useFakeTimers({ now });
    try {
      const signer = jest.fn<ReturnType<DappTransactionSigner>, Parameters<DappTransactionSigner>>(async () => ({
        status: 'ready',
        intent: {
          hash: 'mockhash',
          source: 'GSOURCE',
          sequence: '7',
          fee: '100',
          memo: null,
          timeBounds: { minTime: '0', maxTime: String(now / 1000 + 2) },
          operations:
            kind === 'Soroban'
              ? [{ type: 'soroban-transfer', contract: 'CDEMO', destination: 'GDEST', amount: '2', assetCode: 'XLM' }]
              : [
                  {
                    type: 'create-offer',
                    side: 'buy',
                    buying: { code: 'USDC', issuer: 'GISSUER' },
                    selling: { code: 'XLM' },
                    amount: '2',
                    price: { n: 5, d: 2 },
                  },
                ],
        },
      }));
      const origin = 'https://demo.example.org';
      const draw = () => render(true, signer);
      draw();
      refs[1].current = { reply: replies };
      const webview = find(draw(), node => node.type === BrowserSurface);
      webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
      find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      replies.mockClear();
      const target = { replyId: '74f3db5b-10b8-4abd-8198-cfc869980742', expiresAt: now + lifetime };
      webview?.props.onMessage?.(
        JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
          token,
          messageId: 4,
          type: 'SUBMIT_TRANSACTION',
          transactionXdr: 'AAAA',
        }),
        origin,
        target.replyId,
        target.expiresAt,
      );
      await Promise.resolve();
      await Promise.resolve();
      const sheet = find(draw(), node => node.type === DappSignSheet);
      const remaining = Math.min(lifetime, 2000);
      expect(sheet?.props.expiresAt).toBe(now + remaining);
      for (const effect of effects.splice(0)) effect();
      jest.advanceTimersByTime(remaining - 1);
      expect(replies).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
      sheet?.props.onConfirm?.('late entry');
      expect(signer).toHaveBeenCalledTimes(1);
      expect(replies).toHaveBeenCalledWith(
        expect.objectContaining({ messagedId: 4, error: 'request-expired' }),
        target,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps pending permission across History API changes until a real document starts', () => {
    render();
    refs[1].current = { reply: replies };
    const webview = find(render(), node => node.type === BrowserSurface);
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 31), 'https://demo.example.org/start');
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
    // Android history.pushState must not emit onDocumentStart.
    webview?.props.onNavigation?.({ url: 'https://demo.example.org/new-route', canGoBack: true, canGoForward: false });
    find(render(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ publicKey: 'GSOURCE', messagedId: 31 }));
    webview?.props.onDocumentStart?.('https://demo.example.org/reloaded');
    expect(find(render(), node => node.type === DappConnectSheet)).toBeUndefined();
  });

  it.each(['document-start', 'navigation-state', 'transport-unavailable'] as const)(
    'retires the session and removes the previous trusted address after invalid %s',
    kind => {
      render();
      refs[1].current = { reply: replies };
      const browser = find(render(), node => node.type === BrowserSurface);
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 41), 'https://demo.example.org/start');
      const oldPrompt = find(render(), node => node.type === DappConnectSheet);
      expect(oldPrompt).toBeDefined();

      // A main-frame form POST can bypass shouldOverrideUrlLoading.
      if (kind === 'document-start') {
        browser?.props.onDocumentStart?.('https://127.0.0.1/private');
      } else if (kind === 'navigation-state') {
        browser?.props.onNavigation?.({
          url: 'https://127.0.0.1/private',
          canGoBack: true,
          canGoForward: false,
        });
      } else {
        browser?.props.onUnavailable?.();
      }
      oldPrompt?.props.onAllowAlways?.();
      expect(hasDappReadGrant('https://demo.example.org', 'wallet1', 'stellar-testnet')).toBe(false);
      replies.mockClear();
      browser?.props.onMessage?.(request('REQUEST_PUBLIC_KEY', 42), 'https://demo.example.org/start');
      expect(replies).not.toHaveBeenCalled();
      const retired = render();
      expect(find(retired, node => node.type === BrowserSurface)).toBeUndefined();
      expect(find(retired, node => node.props.label === 'common.back')).toBeDefined();
      expect(find(retired, node => node.props.children === 'https://demo.example.org')).toBeUndefined();
    },
  );

  it('rejects a system-auth cancellation and allows a new sign request', async () => {
    const signTransaction: DappTransactionSigner = async input => {
      if (input.phase === 'inspect')
        return {
          status: 'ready',
          intent: {
            hash: 'mockhash',
            source: 'GSOURCE',
            sequence: '7',
            fee: '100',
            memo: null,
            operations: [{ type: 'payment', source: 'GSOURCE', destination: 'GDEST', amount: '2', assetCode: 'XLM' }],
          },
        };
      throw { code: 'user-cancel' };
    };
    render(true, signTransaction);
    refs[1].current = { reply: replies };
    const browser = find(render(true, signTransaction), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    find(render(true, signTransaction), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    const submit = (messageId: number) =>
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
          token,
          messageId,
          type: 'SUBMIT_TRANSACTION',
          transactionXdr: 'AAAA',
        }),
        'https://demo.example.org/start',
        '74f3db5b-10b8-4abd-8198-cfc869980742',
      );
    submit(4);
    await Promise.resolve();
    await Promise.resolve();
    find(render(true, signTransaction), node => node.type === DappSignSheet)?.props.onConfirm?.('');
    await Promise.resolve();
    await Promise.resolve();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ error: 'user-declined', messagedId: 4 }), {
      replyId: '74f3db5b-10b8-4abd-8198-cfc869980742',
    });
    expect(find(render(true, signTransaction), node => node.type === DappSignSheet)).toBeUndefined();
    submit(5);
    await Promise.resolve();
    await Promise.resolve();
    expect(find(render(true, signTransaction), node => node.type === DappSignSheet)).toBeDefined();
  });

  it('shows a retryable signing error for non-cancel exceptions', async () => {
    let calls = 0;
    const signTransaction: DappTransactionSigner = async input => {
      if (input.phase === 'inspect')
        return {
          status: 'ready',
          intent: {
            hash: 'mockhash',
            source: 'GSOURCE',
            sequence: '7',
            fee: '100',
            memo: null,
            operations: [{ type: 'payment', source: 'GSOURCE', destination: 'GDEST', amount: '2', assetCode: 'XLM' }],
          },
        };
      calls += 1;
      if (calls === 1) throw new Error('temporary-native-error');
      return { status: 'signed', signedTransaction: 'BBBB', signerAddress: input.accountAddress };
    };
    render(true, signTransaction);
    refs[1].current = { reply: replies };
    const browser = find(render(true, signTransaction), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 2), 'https://demo.example.org/start');
    find(render(true, signTransaction), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    browser?.props.onMessage?.(
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        token,
        messageId: 4,
        type: 'SUBMIT_TRANSACTION',
        transactionXdr: 'AAAA',
      }),
      'https://demo.example.org/start',
      '74f3db5b-10b8-4abd-8198-cfc869980742',
    );
    await Promise.resolve();
    await Promise.resolve();
    find(render(true, signTransaction), node => node.type === DappSignSheet)?.props.onConfirm?.('');
    await Promise.resolve();
    await Promise.resolve();
    expect(find(render(true, signTransaction), node => node.type === DappSignSheet)?.props.failed).toBe(true);
    find(render(true, signTransaction), node => node.type === DappSignSheet)?.props.onConfirm?.('');
    await Promise.resolve();
    await Promise.resolve();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 4, signedTransaction: 'BBBB' }), {
      replyId: '74f3db5b-10b8-4abd-8198-cfc869980742',
    });
  });

  it('unmounts the WebView and invalidates permission on any App account revision', () => {
    const tree = render();
    const browser = find(tree, node => node.type === BrowserSurface);
    for (const effect of effects.splice(0)) effect();
    expect(subscriber).toBeDefined();
    subscriber?.();
    browser?.props.onDocumentStart?.('https://late.example.org');
    expect(onVisit).not.toHaveBeenCalled();
    const blocked = render();
    expect(find(blocked, node => node.type === BrowserSurface)).toBeUndefined();
    expect(find(blocked, node => node.props.label === 'common.back')).toBeDefined();
  });
});

it.each([
  'approve',
  'cancel',
  'navigate',
  'selection',
  'revoke',
  'account-deleted',
  'background',
  'back',
  'forward',
  'reload',
  'timeout',
  'delayed-timer',
] as const)('requires separate one-time notification consent and handles %s before delivery', action => {
  const origin = 'https://demo.example.org';
  const notify = jest.fn(() => true);
  const draw = (active = true) => render(active, undefined, undefined, notify);
  const browser = find(draw(), node => node.type === BrowserSurface);
  refs[1].current = { reply: replies, goBack, goForward, reload };
  browser?.props.onMessage?.(request('REQUEST_ACCESS', 1), origin);
  find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
  if (action === 'timeout') jest.useFakeTimers();
  const clock = action === 'delayed-timer' ? jest.spyOn(performance, 'now').mockReturnValue(0) : undefined;
  const expiresAt = Math.floor(performance.now()) + 5_000;
  const send = (messageId: number) =>
    browser?.props.onMessage?.(
      JSON.stringify({
        source: 'FRESNICA_DAPP_MSG_REQUEST',
        messageId,
        type: 'SHOW_SYSTEM_NOTIFICATION',
        clock: 'android-elapsed-realtime',
        title: 'Ready',
        body: 'A result is ready',
        expiresAt,
      }),
      origin,
    );
  if (action === 'back' || action === 'forward') {
    browser?.props.onNavigation?.({ url: origin, canGoBack: true, canGoForward: true });
  }
  send(2);
  const approval = find(draw(), node => node.props.label === 'dapps.notification.allow')?.props.onPress;
  expect(approval).toBeDefined();
  expect(notify).not.toHaveBeenCalled();
  if (action === 'cancel') {
    find(draw(), node => node.props.label === 'common.cancel')?.props.onPress?.();
  }
  if (action === 'navigate') browser?.props.onDocumentStart?.(origin + '/another-document');
  if (action === 'selection' || action === 'revoke' || action === 'account-deleted') {
    for (const effect of effects.splice(0)) effect();
    if (action === 'selection') {
      expect(subscriber).toBeDefined();
      subscriber?.();
    } else if (action === 'account-deleted') {
      permissions.revokeAccount(selection.accountId);
    } else {
      permissions.revoke({ origin, accountId: 'wallet1', networkId: 'stellar-testnet' });
    }
  }
  if (action === 'background') draw(false);
  if (action === 'back' || action === 'forward' || action === 'reload') {
    const navigate = find(browserMenu(draw), node => node.props.label === 'dapps.browser.' + action)?.props.onPress;
    expect(navigate).toBeDefined();
    navigate?.();
    expect({ back: goBack, forward: goForward, reload }[action]).toHaveBeenCalledTimes(1);
    expect(find(draw(), node => node.props.label === 'dapps.notification.allow')).toBeUndefined();
  }
  if (action === 'timeout') {
    jest.advanceTimersByTime(5_000);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 2, shown: false }));
    jest.useRealTimers();
  }
  clock?.mockReturnValue(5_000);
  approval?.();
  clock?.mockRestore();
  approval?.();
  if (action === 'approve') {
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(origin, 'Ready', 'A result is ready', expiresAt);
    send(3);
    expect(find(draw(), node => node.props.label === 'dapps.notification.allow')).toBeDefined();
    expect(notify).toHaveBeenCalledTimes(1);
    find(draw(), node => node.props.label === 'common.cancel')?.props.onPress?.();
  } else {
    expect(notify).not.toHaveBeenCalled();
  }
});

it.each([
  ['expired in transit', 5_000, 5_001, 0, false],
  ['remaining budget', 5_000, 4_000, 1_000, true],
  ['short client budget', 1_000, 800, 200, true],
  ['before shared expiry', 5_000, 4_000, 999, false],
] as const)('honors client expiry across bridge delay: %s', (_label, budget, transit, wait, timedOut) => {
  jest.useFakeTimers({ now: 10_000 });
  try {
    const origin = 'https://demo.example.org';
    const notify = jest.fn(() => true);
    const draw = () => render(true, undefined, undefined, notify);
    const browser = find(draw(), node => node.type === BrowserSurface);
    refs[1].current = { reply: replies };
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 1), origin);
    find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    const expiresAt = Math.floor(performance.now()) + budget;
    const envelope = JSON.stringify({
      source: 'FRESNICA_DAPP_MSG_REQUEST',
      messageId: 2,
      type: 'SHOW_SYSTEM_NOTIFICATION',
      clock: 'android-elapsed-realtime',
      title: 'Ready',
      body: 'Ready',
      expiresAt,
    });
    let clientPending = true;
    setTimeout(
      () => {
        clientPending = false;
      },
      expiresAt - Math.floor(performance.now()),
    );
    jest.advanceTimersByTime(transit);
    browser?.props.onMessage?.(envelope, origin);
    const approval = find(draw(), node => node.props.label === 'dapps.notification.allow')?.props.onPress;
    if (transit >= budget) {
      expect(clientPending).toBe(false);
      expect(approval).toBeUndefined();
    } else {
      expect(approval).toBeDefined();
      jest.advanceTimersByTime(wait);
      expect(clientPending).toBe(!timedOut);
      approval?.();
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 2, shown: !timedOut }));
    }
    expect(notify).toHaveBeenCalledTimes(transit < budget && !timedOut ? 1 : 0);
  } finally {
    jest.useRealTimers();
  }
});

it.each(['shared expiry', 'backward wall clock'] as const)(
  'blocks a late approval before the timer callback: %s',
  mode => {
    const wall = jest.spyOn(Date, 'now').mockReturnValue(10_000);
    const monotonic = jest.spyOn(performance, 'now').mockReturnValue(0);
    try {
      const origin = 'https://demo.example.org';
      const notify = jest.fn(() => true);
      const draw = () => render(true, undefined, undefined, notify);
      const browser = find(draw(), node => node.type === BrowserSurface);
      refs[1].current = { reply: replies };
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 1), origin);
      find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FRESNICA_DAPP_MSG_REQUEST',
          messageId: 2,
          type: 'SHOW_SYSTEM_NOTIFICATION',
          clock: 'android-elapsed-realtime',
          title: 'Ready',
          body: 'Ready',
          expiresAt: 1_000,
        }),
        origin,
      );
      const approval = find(draw(), node => node.props.label === 'dapps.notification.allow')?.props.onPress;
      expect(approval).toBeDefined();
      wall.mockReturnValue(mode === 'shared expiry' ? 11_000 : 9_000);
      monotonic.mockReturnValue(1_000);
      approval?.();
      expect(notify).not.toHaveBeenCalled();
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 2, shown: false }));
    } finally {
      wall.mockRestore();
      monotonic.mockRestore();
    }
  },
);

// Load the separately pinned Demo checkout; never vendor reference implementation into Mobile.
const demoNotificationModule = process.env.FRESNICA_DEMO_NOTIFICATION_MODULE;
(demoNotificationModule ? describe : describe.skip)('actual Demo client through the injected browser bridge', () => {
  it.each([
    ['approved', 5_000, 100, 100, true],
    ['expired in transit', 5_000, 5_001, 0, false],
    ['remaining budget expired', 5_000, 4_000, 1_000, false],
    ['short client budget', 1_000, 800, 200, false],
    ['cancelled', 5_000, 100, 100, false],
    ['navigated', 5_000, 100, 100, false],
    ['rollback in transit', 5_000, 4_000, 1_000, false],
    ['rollback before expired receipt', 5_000, 5_001, 0, false],
    ['rollback before timely approval', 5_000, 4_000, 999, true],
    ['forward then rollback in transit', 5_000, 4_000, 1_000, false],
  ] as const)('%s', async (action, budget, transit, approvalDelay, shown) => {
    jest.useFakeTimers({ now: 10_000 });
    try {
      const { sendSystemNotificationRequest } = require(demoNotificationModule!) as {
        sendSystemNotificationRequest: (target: unknown, messageId: string, timeout: number) => Promise<boolean>;
      };
      const { buildFreighterInjectionScript } =
        require('../../../../../platform/dapp-browser/freighterInjection') as typeof import('../../../../../platform/dapp-browser/freighterInjection');
      const vm = require('node:vm') as typeof import('node:vm');
      const origin = 'https://demo.example.org';
      const notify = jest.fn(() => true);
      const draw = () => render(true, undefined, undefined, notify);
      const browser = find(draw(), node => node.type === BrowserSurface);
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 1), origin);
      find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      const listeners = new Set<(event: { source: unknown; origin: string; data: unknown }) => void>();
      const page: Record<string, unknown> = {
        FresnicaNotificationClock: { now: () => Math.floor(performance.now()) },
        location: { protocol: 'https:', origin },
        addEventListener: (
          _name: string,
          listener: (event: { source: unknown; origin: string; data: unknown }) => void,
        ) => listeners.add(listener),
        removeEventListener: (
          _name: string,
          listener: (event: { source: unknown; origin: string; data: unknown }) => void,
        ) => listeners.delete(listener),
        postMessage: (data: unknown) => {
          for (const listener of listeners) listener({ source: page, origin, data });
        },
        ReactNativeWebView: {
          postMessage: (raw: string) => setTimeout(() => browser?.props.onMessage?.(raw, origin), transit),
        },
      };
      page.top = page;
      page.self = page;
      vm.runInNewContext(buildFreighterInjectionScript(), { window: page, JSON });
      refs[1].current = {
        reply: (data: unknown) => {
          for (const listener of listeners) listener({ source: page, origin, data });
        },
      };
      const clientResult = sendSystemNotificationRequest(page, 'notification-integration', budget);
      if (action.includes('rollback')) {
        jest.advanceTimersByTime(1_000);
        jest.setSystemTime(action.startsWith('forward') ? 20_000 : 9_000);
        jest.advanceTimersByTime(1_000);
        jest.setSystemTime(9_000);
        jest.advanceTimersByTime(transit - 2_000);
      } else {
        jest.advanceTimersByTime(transit);
      }
      const approve = find(draw(), node => node.props.label === 'dapps.notification.allow')?.props.onPress;
      if (transit < budget) expect(approve).toBeDefined();
      else expect(approve).toBeUndefined();
      if (action === 'cancelled') find(draw(), node => node.props.label === 'common.cancel')?.props.onPress?.();
      if (action === 'navigated') browser?.props.onDocumentStart?.(origin + '/next');
      jest.advanceTimersByTime(approvalDelay);
      approve?.();
      jest.advanceTimersByTime(budget);
      await expect(clientResult).resolves.toBe(shown);
      expect(notify).toHaveBeenCalledTimes(shown ? 1 : 0);
      // Only the injection listener remains after the real client's completion/timeout.
      expect(listeners.size).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

it.each([
  'approve',
  'base64',
  'cancel',
  'reload',
  'document',
  'late-result',
  'account-deleted',
  'missing-native-reply',
] as const)('holds the exact SEP-53 message for passphrase review and handles %s', async action => {
  const signature = 'A'.repeat(86) + '==';
  let complete: ((value: string) => void) | undefined;
  const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  const draw = () => render(true, undefined, undefined, undefined, signer);
  const origin = 'https://demo.example.org';
  const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
  const target = { replyId };
  const browser = find(draw(), node => node.type === BrowserSurface);
  refs[1].current = { reply: replies, reload };
  browser?.props.onMessage?.(request('REQUEST_ACCESS', 30), origin);
  find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
  const blob = '  café\nAuthorize demo  ';
  browser?.props.onMessage?.(
    JSON.stringify({
      source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
      type: 'SUBMIT_BLOB',
      messageId: 31,
      apiVersion: '6.0.1',
      blob: action === 'base64' ? Buffer.from(blob, 'utf8').toString('base64') : blob,
      ...(action === 'base64' ? { blobEncoding: 'base64' } : {}),
    }),
    origin,
    action === 'missing-native-reply' ? undefined : replyId,
  );
  const sheet = find(draw(), node => node.type === DappSignSheet);
  if (action === 'missing-native-reply') {
    expect(sheet).toBeUndefined();
    expect(signer).not.toHaveBeenCalled();
    return;
  }
  expect(sheet?.props).toMatchObject({ message: blob, origin, passphraseRequired: true });
  sheet?.props.onConfirm?.('');
  expect(signer).not.toHaveBeenCalled();
  if (action === 'cancel') find(draw(), node => node.type === DappSignSheet)?.props.onReject?.();
  if (action === 'reload') find(browserMenu(draw), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
  if (action === 'document') browser?.props.onDocumentStart?.(origin + '/new');
  sheet?.props.onConfirm?.('fresh passphrase');
  if (action === 'late-result') browser?.props.onDocumentStart?.(origin + '/new');
  if (action === 'account-deleted') {
    for (const effect of effects.splice(0)) effect();
    permissions.revokeAccount(selection.accountId);
  }
  complete?.(signature);
  await Promise.resolve();
  if (action === 'approve' || action === 'base64') {
    expect(signer).toHaveBeenCalledWith(
      expect.objectContaining({ message: blob, appPassphrase: 'fresh passphrase', encoding: 'base64' }),
    );
    expect(replies).toHaveBeenCalledWith(
      expect.objectContaining({ messagedId: 31, signedBlob: signature, signerAddress: selection.address }),
      target,
    );
  } else {
    expect(replies.mock.calls.some(([result]) => result.signedBlob)).toBe(false);
    if (action !== 'late-result' && action !== 'account-deleted') expect(signer).not.toHaveBeenCalled();
    if (action === 'cancel')
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 31, error: 'user-declined' }), target);
  }
});

it.each(['approve', 'reload', 'signature-expiry'] as const)(
  'keeps notification consent and the native SEP-53 reply independent: %s',
  async action => {
    jest.useFakeTimers({ now: 10_000 });
    try {
      const origin = 'https://demo.example.org';
      const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
      const replyTarget = { replyId, expiresAt: Date.now() + 120_000 };
      const signature = 'A'.repeat(86) + '==';
      const signer = jest
        .fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>()
        .mockResolvedValue(signature);
      const notify = jest.fn(() => true);
      const draw = () => render(true, undefined, undefined, notify, signer);
      const browser = find(draw(), node => node.type === BrowserSurface);
      refs[1].current = { reply: replies, reload };
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 40), origin);
      find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FRESNICA_DAPP_MSG_REQUEST',
          type: 'SHOW_SYSTEM_NOTIFICATION',
          messageId: 41,
          clock: 'android-elapsed-realtime',
          expiresAt: Math.floor(performance.now()) + 5_000,
          title: 'Ready',
          body: 'Ready',
        }),
        origin,
      );
      const approveNotification = find(draw(), node => node.props.label === 'dapps.notification.allow')?.props.onPress;
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
          type: 'SUBMIT_BLOB',
          messageId: 42,
          apiVersion: '6.0.1',
          blob: 'Sign this exact message',
        }),
        origin,
        replyId,
        replyTarget.expiresAt,
      );
      const sheet = find(draw(), node => node.type === DappSignSheet);
      expect(approveNotification).toBeDefined();
      expect(sheet).toBeDefined();
      if (action === 'reload') find(browserMenu(draw), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
      if (action === 'signature-expiry') {
        browser?.props.onReplyExpired?.(replyId, origin);
        expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
        expect(find(draw(), node => node.props.label === 'dapps.notification.allow')).toBeDefined();
      }
      approveNotification?.();
      sheet?.props.onConfirm?.('fresh passphrase');
      await Promise.resolve();
      if (action !== 'reload') {
        expect(notify).toHaveBeenCalledTimes(1);
        expect(replies).toHaveBeenCalledWith({ source: 'FRESNICA_DAPP_MSG_RESPONSE', messagedId: 41, shown: true });
      } else {
        expect(notify).not.toHaveBeenCalled();
      }
      if (action === 'approve') {
        expect(signer).toHaveBeenCalledTimes(1);
        expect(replies).toHaveBeenCalledWith(
          expect.objectContaining({ messagedId: 42, signedBlob: signature }),
          replyTarget,
        );
      } else {
        expect(signer).not.toHaveBeenCalled();
        expect(replies).toHaveBeenCalledWith(
          expect.objectContaining({
            messagedId: 42,
            error: action === 'reload' ? 'user-declined' : 'request-expired',
          }),
          replyTarget,
        );
      }
      for (const [response, target] of replies.mock.calls) {
        if (response.signedBlob !== undefined) expect(target).toEqual(replyTarget);
        if (response.source === 'FRESNICA_DAPP_MSG_RESPONSE') expect(target).toBeUndefined();
      }
    } finally {
      jest.useRealTimers();
    }
  },
);

describe('native SEP-53 reply deadline', () => {
  const now = 1_800_000_000_000;
  const origin = 'https://demo.example.org';
  const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
  const nextReplyId = '74f3db5b-10b8-4abd-8198-cfc869980743';
  const signature = 'A'.repeat(86) + '==';

  beforeEach(() => jest.useFakeTimers({ now }));
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  function start(
    signer: DappMessageSigner,
    beforeReceive?: (expire: NonNullable<DappBrowserSurfaceProps['onReplyExpired']>) => void,
    initialExpiresAt = now + 1000,
  ) {
    const draw = () => render(true, undefined, undefined, undefined, signer);
    const browser = find(draw(), node => node.type === BrowserSurface);
    refs[1].current = { reply: replies, reload };
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 30), origin);
    find(draw(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    const send = (id: number, handle: string, expiresAt: number) =>
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
          type: 'SUBMIT_BLOB',
          messageId: id,
          apiVersion: '6.0.1',
          blob: 'challenge ' + id,
        }),
        origin,
        handle,
        expiresAt,
      );
    const expire = (handle: string, source = origin) => browser?.props.onReplyExpired?.(handle, source);
    beforeReceive?.(expire);
    send(31, replyId, initialExpiresAt);
    const sheet = find(draw(), node => node.type === DappSignSheet);
    return { draw, send, sheet, expire };
  }

  it('retires the native lifetime when wall time rolls back while the request is in transit', () => {
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(async () => signature);
    const nativeLifetime = 120_000;
    const transit = 15_000;
    const { draw, sheet } = start(
      signer,
      expire => {
        // Model the native lifetime starting before JS receives the request.
        // Its callback retains the original elapsed-time budget through wall-clock changes.
        setTimeout(() => expire(replyId, origin), nativeLifetime);
        jest.advanceTimersByTime(transit);
        jest.setSystemTime(now - 3_600_000);
      },
      now + nativeLifetime,
    );
    for (const effect of effects.splice(0)) effect();
    jest.advanceTimersByTime(nativeLifetime - transit - 1);
    expect(find(draw(), node => node.type === DappSignSheet)).toBeDefined();
    jest.advanceTimersByTime(1);
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
    sheet?.props.onConfirm?.('late old entry');
    expect(signer).not.toHaveBeenCalled();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 31, error: 'request-expired' }), {
      replyId,
      expiresAt: now + nativeLifetime,
    });
  });

  it('retires a request and expiry delivered before the next React commit', () => {
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(async () => signature);
    const { draw, send, expire } = start(signer);
    expire(replyId);
    send(32, nextReplyId, now + 5000);
    // No draw/effect occurs between the new request and its native expiry event.
    expire(nextReplyId);
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 32, error: 'request-expired' }), {
      replyId: nextReplyId,
      expiresAt: now + 5000,
    });
    expect(signer).not.toHaveBeenCalled();
  });

  it('ignores mismatched origins and old handles while allowing a fresh request to finish', async () => {
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(async () => signature);
    const { draw, send, sheet, expire } = start(signer);
    expire(nextReplyId);
    expire(replyId, 'https://other.example.org');
    expect(find(draw(), node => node.type === DappSignSheet)).toBeDefined();
    expect(replies.mock.calls.some(([response]) => response.error === 'request-expired')).toBe(false);
    expire(replyId);
    send(32, nextReplyId, now + 5000);
    expire(replyId);
    expire(nextReplyId, 'https://other.example.org');
    sheet?.props.onConfirm?.('old entry');
    expect(signer).not.toHaveBeenCalled();
    find(draw(), node => node.type === DappSignSheet)?.props.onConfirm?.('new entry');
    await Promise.resolve();
    await Promise.resolve();
    expect(replies.mock.calls.filter(([response]) => response.signedBlob)).toEqual([
      [
        expect.objectContaining({ messagedId: 32, signedBlob: signature }),
        { replyId: nextReplyId, expiresAt: now + 5000 },
      ],
    ]);
  });

  it('retires the scheduled generation even after a wall-clock rollback and accepts a fresh request', () => {
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(async () => signature);
    const { draw, send, sheet } = start(signer);
    for (const effect of effects.splice(0)) effect();
    jest.setSystemTime(now - 10_000);
    jest.advanceTimersByTime(1000);
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 31, error: 'request-expired' }), {
      replyId,
      expiresAt: now + 1000,
    });
    send(32, nextReplyId, now + 5000);
    sheet?.props.onConfirm?.('late old passphrase');
    expect(signer).not.toHaveBeenCalled();
    expect(find(draw(), node => node.type === DappSignSheet)?.props.expiresAt).toBe(now + 5000);
  });

  it('refuses a deadline-crossing confirm before the timer callback executes', () => {
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(async () => signature);
    const { draw, sheet } = start(signer);
    jest.setSystemTime(now + 1000);
    sheet?.props.onConfirm?.('too late');
    expect(signer).not.toHaveBeenCalled();
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
  });

  it.each([
    ['timer', 'resolve'],
    ['timer', 'reject'],
    ['native', 'resolve'],
    ['native', 'reject'],
  ] as const)('keeps a fresh review intact after %s expiry and a late SDK %s', async (expiry, outcome) => {
    let resolveOld: ((value: string) => void) | undefined;
    let rejectOld: ((error: Error) => void) | undefined;
    const signer = jest
      .fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            resolveOld = resolve;
            rejectOld = reject;
          }),
      )
      .mockResolvedValue(signature);
    const { draw, send, sheet, expire } = start(signer);
    for (const effect of effects.splice(0)) effect();
    sheet?.props.onConfirm?.('first passphrase');
    expect(signer.mock.calls[0][0].isCurrent()).toBe(true);
    if (expiry === 'native') {
      jest.setSystemTime(now - 10_000);
      expire(replyId);
    } else jest.advanceTimersByTime(1000);
    expect(signer.mock.calls[0][0].isCurrent()).toBe(false);
    send(32, nextReplyId, now + 5000);
    const next = find(draw(), node => node.type === DappSignSheet);
    expect(next?.props.busy).toBe(true);
    next?.props.onConfirm?.('must not start while old SDK call is busy');
    expect(signer).toHaveBeenCalledTimes(1);
    if (outcome === 'resolve') resolveOld?.(signature);
    else rejectOld?.(new Error('late failure'));
    await Promise.resolve();
    await Promise.resolve();
    const ready = find(draw(), node => node.type === DappSignSheet);
    expect(ready?.props).toMatchObject({ busy: false, failed: false, expiresAt: now + 5000 });
    ready?.props.onConfirm?.('fresh passphrase');
    await Promise.resolve();
    await Promise.resolve();
    expect(replies.mock.calls.filter(([value]) => value.signedBlob)).toEqual([
      [
        expect.objectContaining({ messagedId: 32, signedBlob: signature }),
        { replyId: nextReplyId, expiresAt: now + 5000 },
      ],
    ]);
  });

  it('suppresses an SDK completion after the deadline before a delayed timer runs', async () => {
    let complete: ((value: string) => void) | undefined;
    const signer = jest.fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>(
      () =>
        new Promise(resolve => {
          complete = resolve;
        }),
    );
    const { draw, sheet } = start(signer);
    for (const effect of effects.splice(0)) effect();
    sheet?.props.onConfirm?.('fresh entry');
    jest.setSystemTime(now + 1000);
    expect(signer.mock.calls[0][0].isCurrent()).toBe(false);
    complete?.(signature);
    await Promise.resolve();
    await Promise.resolve();
    expect(replies.mock.calls.some(([response]) => response.signedBlob)).toBe(false);
    jest.advanceTimersByTime(1000);
    expect(find(draw(), node => node.type === DappSignSheet)).toBeUndefined();
  });

  it('retains the original deadline across wrong-passphrase retry', async () => {
    const signer = jest
      .fn<ReturnType<DappMessageSigner>, Parameters<DappMessageSigner>>()
      .mockRejectedValueOnce({ code: 'invalid-passcode' })
      .mockResolvedValueOnce(signature);
    const { draw, sheet } = start(signer);
    sheet?.props.onConfirm?.('wrong');
    await Promise.resolve();
    await Promise.resolve();
    expect(find(draw(), node => node.type === DappSignSheet)?.props).toMatchObject({
      failed: true,
      expiresAt: now + 1000,
    });
    jest.setSystemTime(now + 500);
    find(draw(), node => node.type === DappSignSheet)?.props.onConfirm?.('new entry');
    await Promise.resolve();
    await Promise.resolve();
    expect(signer.mock.calls.map(([input]) => input.appPassphrase)).toEqual(['wrong', 'new entry']);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 31, signedBlob: signature }), {
      replyId,
      expiresAt: now + 1000,
    });
  });

  it.each(['expired', 'busy'] as const)('does not consume secure input on a %s passphrase prompt', state => {
    const consume = jest.fn(() => 'secret');
    const clear = jest.fn();
    const onConfirm = jest.fn();
    const onExpired = jest.fn();
    const props = {
      visible: true,
      origin,
      message: 'challenge',
      address: 'GSOURCE',
      network: 'TESTNET',
      passphraseRequired: true,
      failed: false,
      busy: false,
      expiresAt: now + 1000,
      onConfirm,
      onExpired,
      onReject: jest.fn(),
    };
    const draw = () => {
      si = 0;
      ri = 0;
      return DappSignSheet(props);
    };
    const next = (tree: React.ReactNode) => find(tree, node => node.props.label === 'passphrase.review.continue');
    const prompt = (tree: React.ReactNode) =>
      find(tree, node => node.type === PassphrasePrompt)?.props as unknown as React.ComponentProps<typeof PassphrasePrompt> | undefined;
    next(draw())?.props.onPress?.();
    prompt(draw())!.inputRef.current = { consume, clear };
    prompt(draw())!.onPresenceChange(true);
    const pendingPress = prompt(draw())?.onConfirm;
    expect(pendingPress).toBeDefined();
    if (state === 'expired') {
      jest.setSystemTime(now + 1000);
    } else {
      props.busy = true;
      expect(prompt(draw())).toMatchObject({ busy: true, confirmLabel: 'dapps.sign.signing' });
    }
    pendingPress?.();
    expect(consume).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onExpired).toHaveBeenCalledTimes(state === 'expired' ? 1 : 0);
    expect(clear).toHaveBeenCalledTimes(state === 'expired' ? 1 : 0);
  });

  it('opens an empty wallet password step immediately on a typed biometric fallback, never auto-signing', () => {
    const onConfirm = jest.fn();
    const draw = () => {
      si = 0;
      ri = 0;
      return DappSignSheet({
        visible: true, reviewRevision: 2, origin, network: 'TESTNET', passphraseRequired: true, startWithPassphrase: true,
        intent: { hash: 'order', fee: '100', sequence: '7', source: 'GSOURCE', operations: [], memo: null },
        failed: false, onConfirm, onReject: jest.fn(),
      });
    };
    const prompt = find(draw(), node => node.type === PassphrasePrompt)?.props as unknown as React.ComponentProps<typeof PassphrasePrompt>;
    expect(prompt).toMatchObject({ hasValue: false, embedded: true, visible: true });
    prompt.onConfirm();
    expect(onConfirm).not.toHaveBeenCalled();
    prompt.onCancel();
    expect(find(draw(), node => node.props.label === 'passphrase.review.continue')).toBeDefined();
  });

  it('opens a dedicated passphrase step, returns to review on cancel and retires prompt events after a new review', () => {
    const onConfirm = jest.fn();
    const onReject = jest.fn();
    const consume = jest.fn(() => 'test-value');
    const clear = jest.fn();
    const props = {
      visible: true,
      reviewRevision: 1,
      origin,
      message: 'challenge',
      address: 'GSOURCE',
      network: 'TESTNET',
      passphraseRequired: true,
      failed: false,
      onConfirm,
      onReject,
    };
    const draw = () => {
      si = 0;
      ri = 0;
      return DappSignSheet(props);
    };
    const next = (tree: React.ReactNode) => find(tree, node => node.props.label === 'passphrase.review.continue');
    const field = (tree: React.ReactNode) =>
      find(tree, node => node.type === PassphrasePrompt)?.props as unknown as React.ComponentProps<typeof PassphrasePrompt> | undefined;
    const review = draw();
    expect(field(review)).toBeUndefined();
    expect(next(review)?.props.disabled).toBe(false);
    next(review)?.props.onPress?.();
    const prompt = field(draw())!;
    prompt.inputRef.current = { consume, clear };
    expect(prompt).toMatchObject({ visible: true, embedded: true, hasValue: false });
    expect(next(draw())).toBeUndefined();
    expect(onConfirm).not.toHaveBeenCalled();
    prompt.onPresenceChange(true);
    const old = field(draw())?.onConfirm;
    const authorizing = draw();
    expect(authorizing.props).toMatchObject({ authorizing: true, backLabel: 'dapps.sign.backToReview', closeLabel: 'dapps.sign.reject' });
    authorizing.props.onClose(); // Shared leading Back must retain the review and not reject it.
    expect(clear).toHaveBeenCalledTimes(1);
    expect(field(draw())).toBeUndefined();
    old?.();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
    const returned = draw();
    expect(returned.props).toMatchObject({ authorizing: false, closeLabel: 'dapps.sign.reject' });
    expect(find(returned, node => node.props.children === 'dapps.sign.reject')).toBeDefined();
    next(returned)?.props.onPress?.();
    field(draw())?.onPresenceChange(true);
    const stale = field(draw())?.onConfirm;
    props.reviewRevision = 2;
    expect(field(draw())).toBeUndefined();
    stale?.();
    expect(onConfirm).not.toHaveBeenCalled();
    next(draw())?.props.onPress?.();
    field(draw())?.onPresenceChange(true);
    field(draw())?.onConfirm();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith('test-value');
    props.failed = true;
    expect(field(draw())?.error).toBe('dapps.sign.retryError');
  });

  it('requires a native document handle and a fresh approval before submitting a Classic asset', async () => {
    const origin = 'https://demo.example.org';
    const submit = jest.fn(async () => ({ status: 'added' as const }));
    const addAsset = jest.fn(async () => ({
      intent: { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] },
      contractId: 'USD:GISSUER',
      submit,
    }));
    const show = () => render(true, undefined, undefined, undefined, undefined, addAsset);
    show();
    refs[1].current = { reply: replies };
    const browser = find(show(), node => node.type === BrowserSurface);
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 70), origin);
    find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    const tokenRequest = (messageId: number) =>
      JSON.stringify({
        source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
        token,
        type: 'SUBMIT_TOKEN',
        issuer: 'GISSUER',
        assetCode: 'USD',
        messageId,
      });
    browser?.props.onMessage?.(tokenRequest(71), origin);
    expect(addAsset).not.toHaveBeenCalled();
    browser?.props.onMessage?.(tokenRequest(72), origin, 'asset-document-1');
    await Promise.resolve();
    await Promise.resolve();
    const review = find(show(), node => node.type === DappSignSheet);
    expect(review).toBeDefined();
    expect(submit).not.toHaveBeenCalled();
    const oldApproval = review?.props.onConfirm;
    browser?.props.onNavigation?.({ url: 'https://other.example.org/', canGoBack: true, canGoForward: false });
    oldApproval?.('test passphrase');
    expect(submit).not.toHaveBeenCalled();

    browser?.props.onDocumentStart?.(origin + '/new-document');
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 73), origin);
    find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    browser?.props.onMessage?.(tokenRequest(74), origin, 'asset-document-2');
    await Promise.resolve();
    await Promise.resolve();
    find(show(), node => node.type === DappSignSheet)?.props.onConfirm?.('test passphrase');
    await Promise.resolve();
    await Promise.resolve();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 74, contractId: 'USD:GISSUER' }), {
      replyId: 'asset-document-2',
    });
  });
});

describe('Classic dApp transaction review', () => {
  const titleCases = [
    ['dapps.sign.title', { intent: { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] } }],
    ['dapps.signMessage.title', { message: 'challenge', address: 'GSOURCE' }],
    ['dapps.signAuth.title', { authorizationIntent: {
      functionName: 'transfer', contract: 'CXLM', assetCode: 'XLM', signerAddress: 'GSOURCE',
      destination: 'GDESTINATION', amount: '1.0000000', nonce: '751', expiresAtLedger: 120, preimageHash: 'hash',
    } }],
  ] as const;

  it.each(titleCases)('keeps %s visible in the review body under the shared header', (title, selection) => {
    const tree = DappSignSheet({
      ...selection,
      visible: true, origin: 'https://example.org', network: 'Testnet', passphraseRequired: true,
      failed: false, onConfirm: jest.fn(), onReject: jest.fn(),
    });
    expect(tree.props.authorizing).toBe(false);
    expect(find(tree, node => node.props.children === title)).toBeDefined();
  });

  it('places the explicit Memo acknowledgement ahead of passphrase and confirmation', () => {
    const onAcknowledgeMemo = jest.fn();
    const onConfirm = jest.fn();
    const props = {
      intent: {
        hash: 'hash',
        source: 'GSOURCE',
        sequence: '7',
        fee: '100',
        memo: null,
        operations: [],
        memoCheck: { required: [], unchecked: ['GDEST'] },
      },
      origin: 'https://demo.example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onAcknowledgeMemo,
      onConfirm,
      onReject: jest.fn(),
    };
    const tree = DappSignSheet(props);
    const leaves = (label: string) => {
      return (node: React.ReactElement<NodeProps>) =>
        (node.props.label === label || React.Children.toArray(node.props.children).some(
          child => React.isValidElement<NodeProps>(child) && child.props.children === label,
        )) && node.props.onPress !== undefined;
    };
    const order: string[] = [];
    find(tree, node => {
      if (node.props.children === 'dapps.sign.memoUnchecked') order.push('warning');
      if (leaves('dapps.sign.acknowledgeMemo')(node)) order.push('acknowledge');
      if (node.props.label === 'dapps.sign.passphrase') order.push('passphrase');
      if (leaves('passphrase.review.continue')(node)) order.push('confirm');
      return false;
    });
    expect(order).toEqual(['warning', 'acknowledge', 'confirm']);
    expect(find(tree, node => node.props.label === 'dapps.sign.passphrase')).toBeUndefined();
    const acknowledge = find(tree, leaves('dapps.sign.acknowledgeMemo'));
    expect(acknowledge?.props.disabled).toBe(false);
    const sign = find(tree, leaves('passphrase.review.continue'));
    expect(sign?.props.disabled).toBe(true);
    sign?.props.onPress?.();
    expect(onConfirm).not.toHaveBeenCalled();
    acknowledge?.props.onPress?.();
    expect(onAcknowledgeMemo).toHaveBeenCalledTimes(1);
    const acknowledged = DappSignSheet({ ...props, memoAcknowledged: true });
    expect(find(acknowledged, leaves('dapps.sign.acknowledgeMemo'))).toBeUndefined();
    expect(find(acknowledged, node => node.props.label === 'dapps.sign.passphrase')).toBeUndefined();
    expect(find(acknowledged, leaves('passphrase.review.continue'))?.props.disabled).toBe(false);
  });

  it('displays both full reserve identities and blocks approval if a pool review is incomplete', () => {
    const op = {
      type: 'pool-deposit' as const,
      poolId: '1234',
      maxA: '3.0000000',
      maxB: '6.0000000',
      minPrice: '1/2',
      maxPrice: '2/3',
    };
    const onConfirm = jest.fn();
    const props = {
      origin: 'https://demo.example.org',
      network: 'Mainnet',
      visible: true,
      passphraseRequired: false,
      failed: false,
      onConfirm,
      onReject: jest.fn(),
      intent: { hash: 'abc', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [op] },
    };
    const incomplete = DappSignSheet(props);
    const continueButton = (tree: React.ReactNode) =>
      find(tree, node => node.props.label === 'passphrase.review.continue');
    expect(continueButton(incomplete)?.props.disabled).toBe(true);
    continueButton(incomplete)?.props.onPress?.();
    expect(onConfirm).not.toHaveBeenCalled();
    si = 0;
    ri = 0;
    const complete = DappSignSheet({
      ...props,
      intent: {
        ...props.intent,
        operations: [{ ...op, assets: [{ code: 'XLM' }, { code: 'USD', issuer: 'FULL-ISSUER' }] }],
      },
    });
    expect(
      find(
        complete,
        node => Array.isArray(node.props.children) && node.props.children.includes(': 6 USD · FULL-ISSUER'),
      ),
    ).toBeDefined();
    expect(find(complete, node => node.props.children === 'dapps.sign.poolDepositWarning')).toBeDefined();
    expect(continueButton(complete)?.props.disabled).toBe(false);
  });

  it('shows different recipients with the same abbreviation in full across a payment batch', () => {
    const first = 'GABC' + 'A'.repeat(48) + 'CDEF';
    const second = 'GABC' + 'B'.repeat(48) + 'CDEF';
    const third = 'GBCD' + 'C'.repeat(48) + 'EFAB';
    expect(compactReviewValue(first)).toBe(compactReviewValue(second));
    const source = 'GSOURCE';
    const reviewed = DappSignSheet({
      intent: {
        hash: 'abc', source, sequence: '7', fee: '200', memo: null,
        operations: [first, second, first, third, third].map(destination => ({
          type: 'payment' as const, source, destination, amount: '1.0000000', assetCode: 'XLM',
        })),
      },
      origin: 'https://demo.example.org',
      network: 'Mainnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    const destinationRow = (address: string, forceFull: boolean) =>
      find(reviewed, node =>
        node.type === ReviewPublicValue &&
        (node.props as React.ComponentProps<typeof ReviewPublicValue>).value === 'dapps.sign.destination: ' + address &&
        (node.props as React.ComponentProps<typeof ReviewPublicValue>).forceFull === forceFull,
      );
    expect(destinationRow(first, true)).toBeDefined();
    expect(destinationRow(second, true)).toBeDefined();
    expect(destinationRow(third, false)).toBeDefined();
    expect(find(reviewed, node => node.type === PassphrasePrompt)).toBeUndefined();
  });

  it('shows a destination and a colliding issuer in different operations in full', () => {
    const destination = 'GABC' + 'A'.repeat(48) + 'CDEF';
    const issuer = 'GABC' + 'B'.repeat(48) + 'CDEF';
    const source = 'G' + 'D'.repeat(55);
    const tree = DappSignSheet({
      intent: {
        hash: 'abc', source, sequence: '7', fee: '200', memo: null,
        operations: [
          { type: 'payment', source, destination, amount: '1', assetCode: 'XLM' },
          { type: 'payment', source, destination: source, amount: '2', assetCode: 'USD', assetIssuer: issuer },
        ],
      },
      origin: 'https://demo.example.org',
      network: 'Mainnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    for (const value of ['dapps.sign.destination: ' + destination, 'dapps.sign.issuer: ' + issuer]) {
      expect(find(tree, node => node.type === ReviewPublicValue &&
        (node.props as React.ComponentProps<typeof ReviewPublicValue>).value === value &&
        (node.props as React.ComponentProps<typeof ReviewPublicValue>).forceFull === true,
      )).toBeDefined();
    }
  });

  it('discloses the 10-claimant reserve and its release before requesting the passphrase', () => {
    const onConfirm = jest.fn();
    const op = {
      type: 'create-claimable-balance' as const,
      amount: '0.0000001',
      asset: { code: 'XLM' },
      claimants: Array.from({ length: 10 }, (_, i) => `GCLAIMANT${i}`),
    };
    const intent = { hash: 'abc', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [op] };
    const props = {
      origin: 'https://demo.example.org',
      network: 'Mainnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm,
      onReject: jest.fn(),
    };
    const missing = DappSignSheet({ ...props, intent });
    const proceed = (tree: React.ReactNode) => find(tree, node => node.props.label === 'passphrase.review.continue');
    expect(proceed(missing)?.props.disabled).toBe(true);
    proceed(missing)?.props.onPress?.();
    expect(onConfirm).not.toHaveBeenCalled();
    si = 0;
    ri = 0;
    const reviewedIntent = { ...intent, operations: [{ ...op, reserveXlm: '5.0000000' }] };
    const reviewed = DappSignSheet({ ...props, intent: reviewedIntent });
    const row = (label: string, value: string | null) =>
      find(reviewed, node => {
        const children = node.props.children;
        return Array.isArray(children) && children[0] === label && children[1] === value;
      });
    expect(find(reviewed, node => Array.isArray(node.props.children) &&
      node.props.children[0] === '100' && node.props.children[1] === ' stroops')).toBeDefined();
    expect(row('dapps.sign.amount', ': 0.0000001 XLM')).toBeDefined();
    expect(row('dapps.sign.claimableReserve', ': 5 XLM')).toBeDefined();
    expect(row('dapps.sign.claimableReserveRelease', null)).toBeDefined();
    for (const claimant of op.claimants) expect(row('dapps.sign.claimant', `: ${claimant}`)).toBeDefined();
    expect(find(reviewed, node => node.type === PassphrasePrompt)).toBeUndefined();
    expect(proceed(reviewed)?.props.disabled).toBe(false);
    proceed(reviewed)?.props.onPress?.();
    si = 0;
    ri = 0;
    expect(find(DappSignSheet({ ...props, intent: reviewedIntent }), node => node.type === PassphrasePrompt)).toBeDefined();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows both UTC claim windows beside their corresponding accounts before entering a password', () => {
    const cutoffUtc = '2030-01-01T09:00:00.000Z';
    const tree = DappSignSheet({
      intent: {
        hash: 'hash',
        source: 'GSOURCE',
        sequence: '7',
        fee: '100',
        memo: null,
        operations: [
          {
            type: 'create-claimable-balance',
            amount: '2.0000000',
            asset: { code: 'XLM' },
            claimants: ['GSOURCE', 'GDEST'],
            refundWindow: { recipient: 'GDEST', refundAccount: 'GSOURCE', cutoffUtc },
            reserveXlm: '1.0000000',
          },
        ],
      },
      origin: 'https://example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    for (const [label, value] of [
      ['claimCutoffUtc', cutoffUtc],
      ['claimBeforeCutoff', 'GDEST'],
      ['reclaimFromCutoff', 'GSOURCE'],
      ['claimableReserve', '1 XLM'],
    ]) {
      expect(
        find(
          tree,
          n =>
            Array.isArray(n.props.children) &&
            n.props.children[0] === 'dapps.sign.' + label &&
            n.props.children[1] === ': ' + value,
        ),
      ).toBeDefined();
    }
    expect(find(tree, n => n.props.children === 'dapps.sign.refundWindowWarning')).toBeDefined();
    expect(find(tree, n => n.props.children === 'dapps.sign.claimableWarning')).toBeUndefined();
  });

  it.each([
    ['soroban-supply-collateral', 2, true],
    ['soroban-borrow', 4, false],
  ] as const)('shows the verified authorization effects and collapsible tree for %s', (type, requestType, intoPool) => {
    const operation = {
      type,
      contract: 'CPOOL',
      destination: intoPool ? 'CPOOL' : 'GSOURCE',
      amount: '1.2345678',
      assetCode: 'XLM',
      blendAuthorization: {
        account: 'GSOURCE',
        assetContract: 'CTOKEN',
        requestType,
        transfersXlmToPool: intoPool,
      },
    };
    const tree = DappSignSheet({
      intent: { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [operation] },
      origin: 'https://demo.example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    const section = find(tree, node => (node.props as { operation?: unknown }).operation === operation);
    expect(section).toBeDefined();
    if (!section) throw new Error('missing authorization section');
    const renderSection = section.type as (props: { operation: typeof operation }) => React.ReactElement;
    const authorization = renderSection({ operation });
    const treeSection = find(authorization, node => node.props.label === 'dapps.signAuth.callTree');
    expect(treeSection).toBeDefined();
    const debit = (node: React.ReactElement<{ children?: React.ReactNode }>) =>
      node.props.children === 'dapps.signAuth.authorizedTransfer';
    expect(Boolean(find(authorization, debit))).toBe(intoPool);
    expect(find(treeSection, debit)).toBeUndefined();
    const hasTransfer = find(treeSection, node => React.Children.toArray(node.props.children).includes(' · transfer'));
    expect(Boolean(hasTransfer)).toBe(intoPool);
  });

  it.each([
    ['soroban-supply-collateral', 2, 'dapps.sign.supplyCollateral', undefined],
    ['soroban-withdraw-collateral', 3, 'dapps.sign.blendWithdrawCollateral', 'dapps.sign.blendCollateralWarning'],
    ['soroban-borrow', 4, 'dapps.sign.blendBorrow', 'dapps.sign.blendBorrowWarning'],
  ] as const)('reviews detached %s as a contract authorization, not as a payment', (type, code, title, warning) => {
    const debit = code === 2;
    const operation = {
      type,
      contract: 'CPOOL',
      destination: debit ? 'CPOOL' : 'GSOURCE',
      amount: '1.2345678',
      assetCode: 'XLM',
      blendAuthorization: {
        account: 'GSOURCE',
        assetContract: 'CTOKEN',
        requestType: code,
        transfersXlmToPool: debit,
      },
    };
    const tree = DappSignSheet({
      authorizationIntent: {
        functionName: 'submit',
        operation,
        assetCode: 'XLM',
        amount: operation.amount,
        signerAddress: 'GSOURCE',
        destination: operation.destination,
        contract: operation.contract,
        preimageHash: 'fixed-hash',
        expiresAtLedger: 120,
        nonce: '751',
      },
      origin: 'https://example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    expect(find(tree, n => n.props.children === 'dapps.signAuth.notice')).toBeDefined();
    expect(find(tree, n => n.props.children === title)).toBeDefined();
    if (warning) expect(find(tree, n => n.props.children === warning)).toBeDefined();
    expect(
      find(tree, n => n.props.children === (code === 3 ? 'dapps.sign.maximumAmount' : 'dapps.sign.amount')),
    ).toBeDefined();
    const section = find(tree, n => (n.props as { operation?: unknown }).operation === operation);
    if (!section) throw new Error('missing authorized invocation');
    const effects = (section.type as (props: { operation: typeof operation }) => React.ReactElement)({ operation });
    expect(Boolean(find(effects, n => n.props.children === 'dapps.signAuth.authorizedTransfer'))).toBe(debit);
    expect(find(effects, n => n.props.label === 'dapps.signAuth.callTree')).toBeDefined();
    expect(find(tree, n => n.type === PassphrasePrompt)).toBeUndefined();
  });
  it.each([true, false])('warns before signing and blocks only known missing Memo (%s)', known => {
    const tree = DappSignSheet({
      intent: {
        hash: 'hash',
        source: 'GSOURCE',
        sequence: '7',
        fee: '100',
        memo: null,
        operations: [],
        memoCheck: known ? { required: ['GDEST'], unchecked: [] } : { required: [], unchecked: ['GDEST'] },
      },
      origin: 'https://demo.example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    expect(
      find(tree, node => node.props.children === (known ? 'dapps.sign.memoRequired' : 'dapps.sign.memoUnchecked')),
    ).toBeDefined();
    expect(find(tree, node => node.props.selectable === true && node.props.children === 'GDEST')).toBeDefined();
    expect(Boolean(find(tree, node => node.props.label === 'passphrase.review.continue'))).toBe(!known);
    expect(find(tree, node => node.props.children === 'dapps.sign.reject')).toBeDefined();
  });

  it('shows distinct colliding issuers, debit cap, and separate trustline reserve before asking for a password', () => {
    const issuer = 'GAAA' + 'X'.repeat(48) + 'ZZZZ';
    const otherIssuer = 'GAAA' + 'Y'.repeat(48) + 'ZZZZ';
    const tree = DappSignSheet({
      intent: {
        hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '200', memo: null,
        classicCombination: {
          kind: 'new-trustline-swap', maxDebitedXlm: '5.0000200', lockedReserveXlm: '0.5000000', issuerCanClawBack: true,
        },
        operations: [
          { type: 'change-trust', assetCode: 'USD', assetIssuer: issuer, limit: '15.0000000' },
          {
            type: 'path-payment-strict-send', destination: 'GSOURCE', sendAsset: { code: 'XLM' },
            destinationAsset: { code: 'USD', issuer }, sendAmount: '5.0000000', destinationAmount: '3.0000000',
            path: [{ code: 'USD', issuer: otherIssuer }],
          },
        ],
      },
      origin: 'https://demo.example.org', network: 'Testnet', visible: true,
      passphraseRequired: true, failed: false, onConfirm: jest.fn(), onReject: jest.fn(),
    });
    for (const key of ['maximumFee', 'totalDebit', 'trustlineReserve', 'swapNotice', 'clawbackNotice']) {
      expect(find(tree, node => node.props.children === ('dapps.combination.' + key))).toBeDefined();
    }
    const hasAmount = (amount: string) =>
      find(tree, node => React.Children.toArray(node.props.children).join('') === amount);
    expect(hasAmount('5.00002 XLM')).toBeDefined();
    expect(hasAmount('0.5 XLM')).toBeDefined();
    for (const address of [issuer, otherIssuer]) {
      expect(find(tree, node => {
        if (node.type !== ReviewPublicValue) return false;
        const { value, forceFull } = node.props as React.ComponentProps<typeof ReviewPublicValue>;
        return forceFull === true && value.includes(address);
      })).toBeDefined();
    }
    expect(find(tree, node => node.type === PassphrasePrompt)).toBeUndefined();
  });

  it('identifies the minimum new account balance as part of the funding and keeps the following payout visible', () => {
    const tree = DappSignSheet({
      intent: {
        hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '200', memo: null,
        classicCombination: {
          kind: 'account-funding', maxDebitedXlm: '8.0000200', fundingReservePerAccountXlm: '1.0000000',
        },
        operations: [
          { type: 'create-account', assetCode: 'XLM', amount: '3.0000000', destination: 'GNEW' },
          { type: 'payment', source: 'GSOURCE', assetCode: 'XLM', amount: '5.0000000', destination: 'GNEW' },
        ],
      },
      origin: 'https://demo.example.org', network: 'Testnet', visible: true,
      passphraseRequired: true, failed: false, onConfirm: jest.fn(), onReject: jest.fn(),
    });
    expect(find(tree, node => node.props.children === 'dapps.combination.accountReserve')).toBeDefined();
    expect(find(tree, node => node.props.children === 'dapps.combination.fundingNotice')).toBeDefined();
    expect(find(tree, node => node.props.children === 'dapps.combination.trustlineReserve')).toBeUndefined();
    expect(find(tree, node => React.Children.toArray(node.props.children).join('') === 'dapps.sign.createAccount 1')).toBeDefined();
    expect(find(tree, node => React.Children.toArray(node.props.children).join('') === 'dapps.sign.payment 2')).toBeDefined();
  });

  it('passes the confirmed Classic combination evidence and original envelope to the signing port', async () => {
    const combination = {
      kind: 'account-funding',
      maxDebitedXlm: '5.0000200',
      fundingReservePerAccountXlm: '1.0000000',
    } as const;
    const sign = jest.fn<ReturnType<DappTransactionSigner>, Parameters<DappTransactionSigner>>(async input => {
      if (input.phase === 'inspect') {
        return {
          status: 'ready',
          intent: {
            hash: 'combo-hash', source: 'GSOURCE', sequence: '7', fee: '200', memo: null,
            operations: [
              { type: 'create-account', assetCode: 'XLM', destination: 'GDEST', amount: '3' },
              { type: 'payment', source: 'GSOURCE', assetCode: 'XLM', destination: 'GDEST', amount: '2' },
            ],
            classicCombination: combination,
          },
        };
      }
      return { status: 'signed', signedTransaction: 'BBBB', signerAddress: input.accountAddress };
    });
    render(true, sign);
    refs[1].current = { reply: replies };
    const webview = find(render(true, sign), node => node.type === BrowserSurface);
    const origin = 'https://demo.example.org/start';
    webview?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
    find(render(true, sign), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    webview?.props.onMessage?.(
      JSON.stringify({ source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', token, messageId: 4, type: 'SUBMIT_TRANSACTION', transactionXdr: 'AAAA' }),
      origin,
      '74f3db5b-10b8-4abd-8198-cfc869980742',
    );
    await Promise.resolve();
    await Promise.resolve();
    const sheet = find(render(true, sign), node => node.type === DappSignSheet);
    expect(sheet?.props).toMatchObject({ intent: { classicCombination: combination } });
    expect(sign).toHaveBeenCalledTimes(1);
    sheet?.props.onConfirm?.('test-only');
    await Promise.resolve();
    await Promise.resolve();
    expect(sign.mock.calls[1]?.[0]).toMatchObject({
      phase: 'sign', reviewedHash: 'combo-hash', transactionXdrBase64: 'AAAA', reviewedClassicCombination: combination,
    });
    expect(replies).toHaveBeenCalledWith(
      expect.not.objectContaining({ reviewedClassicCombination: expect.anything() }),
      { replyId: '74f3db5b-10b8-4abd-8198-cfc869980742' },
    );
  });

  describe('Classic approval expiry with the real signing port', () => {
    const origin = 'https://demo.example.org';
    const firstReply = '74f3db5b-10b8-4abd-8198-cfc869980742';
    const nextReply = '74f3db5b-10b8-4abd-8198-cfc869980743';

    beforeEach(() => jest.useFakeTimers({ now: Date.UTC(2030, 0, 1) }));
    afterEach(() => jest.useRealTimers());

    function deferred<T>() {
      let resolveValue: (value: T) => void = () => undefined;
      let rejectValue: (reason: Error) => void = () => undefined;
      const promise = new Promise<T>((resolve, reject) => {
        resolveValue = resolve;
        rejectValue = reject;
      });
      return { promise, resolve: resolveValue, reject: rejectValue };
    }

    function classicBrowser(useBiometrics = false) {
      const source = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(121));
      const accountId = 'fixture-source';
      const txSelection = { ...selection, address: source, accountId };
      const ledger = { baseFeeStroops: 100, baseReserveStroops: 5_000_000 };
      const loadLedgerParameters = jest.fn(async () => ledger);
      const nativeSigner = jest.fn().mockResolvedValue('MOCKED_SIGNATURE');
      const sign = createDappTransactionSigner({
        sdk: {
          signWithPassphrase: nativeSigner,
          signReviewedWithStrictBiometrics: nativeSigner,
        } as unknown as FresnicaSdkPort,
        prefersBiometrics: () => useBiometrics,
        repository: {
          getAccount: () => ({ id: accountId, address: source, networkId: txSelection.networkId }),
          listSignersForAccount: () => [{ id: 'fixture', kind: 'protected-software', publicKey: source, envelopeJson: '{}' }],
        } as unknown as AccountSignerRepository,
        loadMemoAccount: async address => address !== source ? { status: 'inactive', address } : {
          status: 'active', account: {
            address, sequence: '10', memoRequired: false, subentryCount: 0, numSponsoring: 0, numSponsored: 0,
            flags: { authRequired: false, authClawbackEnabled: false },
            balances: [{ kind: 'native', balance: '100', sellingLiabilities: '0' }],
          },
        },
        loadLedgerParameters,
      });
      const show = () => render(true, sign, undefined, undefined, undefined, undefined, undefined, txSelection);
      const sheet = () => find(show(), node => node.type === DappSignSheet);
      show();
      refs[1].current = { reply: replies };
      const browser = find(show(), node => node.type === BrowserSurface);
      if (!browser?.props.onMessage) throw new Error('Missing browser');
      browser.props.onMessage(request('REQUEST_ACCESS', 2), origin);
      find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      replies.mockClear();

      const inspect = async (id: number, replyId: string, expiresAt: number) => {
        const fresh = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(id));
        const other = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(id + 1));
        const transactionXdr = new TransactionBuilder(new Account(source, '10'), {
          fee: '100', networkPassphrase: Networks.TESTNET,
        })
          .addOperation(Operation.createAccount({ destination: fresh, startingBalance: '2' }))
          .addOperation(Operation.createAccount({ destination: other, startingBalance: '2' }))
          .addMemo(Memo.text('test fixture'))
          .setTimeout(30)
          .build()
          .toXDR();
        browser.props.onMessage?.(JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', token, messageId: id, type: 'SUBMIT_TRANSACTION', transactionXdr,
        }), origin, replyId, expiresAt);
        await jest.advanceTimersByTimeAsync(0);
        expect(sheet()?.props).toMatchObject({ intent: { classicCombination: { kind: 'account-funding' } } });
        return transactionXdr;
      };
      return { browser, inspect, ledger, loadLedgerParameters, nativeSigner, sheet };
    }

    it.each([false, true])('releases only the old read lock at expiry (native event=%s)', async nativeExpiry => {
      const fixture = classicBrowser();
      const expiry = Date.now() + 1_000;
      const firstXdr = await fixture.inspect(20, firstReply, expiry);
      const lateLedger = deferred<typeof fixture.ledger>();
      fixture.loadLedgerParameters.mockImplementationOnce(() => lateLedger.promise);
      const approveOld = fixture.sheet()?.props.onConfirm;
      approveOld?.('first fake wallet password');
      approveOld?.('duplicate click');
      await jest.advanceTimersByTimeAsync(999);
      expect(fixture.sheet()?.props.busy).toBe(true);
      expect(fixture.loadLedgerParameters).toHaveBeenCalledTimes(2);
      expect(fixture.nativeSigner).not.toHaveBeenCalled();

      if (nativeExpiry) {
        // Native can report expiry before JS wall time agrees (for example after a clock correction).
        jest.setSystemTime(Date.now() - 10_000);
        fixture.browser.props.onReplyExpired?.(firstReply, origin);
      } else {
        await jest.advanceTimersByTimeAsync(1);
      }
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.sheet()).toBeUndefined();
      expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 20, error: 'request-expired' }), {
        replyId: firstReply, expiresAt: expiry,
      });

      const secondXdr = await fixture.inspect(30, nextReply, Date.now() + 20_000);
      expect(secondXdr).not.toBe(firstXdr);
      const pendingNative = deferred<string>();
      fixture.nativeSigner.mockImplementationOnce(() => pendingNative.promise);
      const approveNext = fixture.sheet()?.props.onConfirm;
      approveNext?.('next fake wallet password');
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.nativeSigner).toHaveBeenCalledTimes(1);
      expect(fixture.nativeSigner).toHaveBeenLastCalledWith(expect.objectContaining({ transactionXdrBase64: secondXdr }));

      if (nativeExpiry) lateLedger.reject(new Error('late Horizon error'));
      else lateLedger.resolve(fixture.ledger);
      approveOld?.('stale consent');
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.sheet()?.props.busy).toBe(true);
      approveNext?.('wait for the existing native operation');
      expect(fixture.nativeSigner).toHaveBeenCalledTimes(1);
      pendingNative.resolve('MOCKED_SECOND_SIGNATURE');
      await jest.advanceTimersByTimeAsync(0);
      expect(replies).toHaveBeenCalledTimes(2);
      expect(replies).toHaveBeenLastCalledWith(
        expect.objectContaining({ messagedId: 30, signedTransaction: 'MOCKED_SECOND_SIGNATURE' }),
        expect.objectContaining({ replyId: nextReply }),
      );
    });

    it.each([false, true])('awaits a native signer already started when the request expires (biometrics=%s)', async useBiometrics => {
      const fixture = classicBrowser(useBiometrics);
      const approval = useBiometrics ? '' : 'fake wallet password';
      await fixture.inspect(20, firstReply, Date.now() + 1_000);
      const nativeInProgress = deferred<string>();
      fixture.nativeSigner.mockImplementationOnce(() => nativeInProgress.promise);
      fixture.sheet()?.props.onConfirm?.(approval);
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.nativeSigner).toHaveBeenCalledTimes(1);
      expect(Boolean(fixture.nativeSigner.mock.calls[0]?.[0]?.reason)).toBe(useBiometrics);
      fixture.browser.props.onReplyExpired?.(firstReply, origin);
      await fixture.inspect(30, nextReply, Date.now() + 20_000);
      expect(fixture.sheet()?.props.busy).toBe(true);
      fixture.sheet()?.props.onConfirm?.(approval);
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.nativeSigner).toHaveBeenCalledTimes(1);

      nativeInProgress.resolve('EXPIRED_NATIVE_RESULT');
      await jest.advanceTimersByTimeAsync(0);
      expect(fixture.sheet()?.props.busy).toBe(false);
      fixture.sheet()?.props.onConfirm?.(approval);
      await jest.advanceTimersByTimeAsync(0);
      expect(replies).toHaveBeenCalledTimes(2);
      expect(replies.mock.calls[0]?.[0]).toMatchObject({ messagedId: 20, error: 'request-expired' });
      expect(replies.mock.calls[1]?.[0]).toMatchObject({ messagedId: 30, signedTransaction: 'MOCKED_SIGNATURE' });
      expect(fixture.nativeSigner).toHaveBeenCalledTimes(2);
    });
  });

  it('shows each cancellation identity and each current amount and price before allowing approval', () => {
    const buying = { kind: 'credit', code: 'USD', issuer: 'GUSD' } as const;
    const old = [
      { id: '73', seller: 'GSOURCE', amount: '3', price: { n: 2, d: 1 }, selling: { kind: 'native' } as const, buying },
      { id: '12', seller: 'GSOURCE', amount: '2', price: { n: 5, d: 2 }, selling: { kind: 'native' } as const, buying },
    ];
    const props: React.ComponentProps<typeof DappSignSheet> = {
      intent: {
        hash: 'mock', source: 'GSOURCE', sequence: '7', fee: '200', memo: null,
        classicCombination: { kind: 'order-cancel-batch', latestLedger: 210, canceledOffers: old, maxDebitedXlm: '0.0000200' },
        operations: old.map(offer => ({
          type: 'cancel-offer', offerId: offer.id, side: 'sell', price: offer.price,
          selling: { code: 'XLM' }, buying: { code: 'USD', issuer: 'GUSD' }, amount: '0',
        })),
      },
      origin: 'https://demo.example.org', network: 'Testnet', visible: true, passphraseRequired: true,
      failed: false, onConfirm: jest.fn(), onReject: jest.fn(),
    };
    const sheet = DappSignSheet(props);
    expect(find(sheet, node => node.props.children === 'dapps.combination.cancelBatchNotice')).toBeDefined();
    for (const value of ['3 XLM · 2/1', '2 XLM · 5/2']) {
      expect(find(sheet, node =>
        node.type === ReviewPublicValue && (node.props as React.ComponentProps<typeof ReviewPublicValue>).value.includes(value),
      )).toBeDefined();
    }
    expect(find(sheet, node => node.props.label === 'passphrase.review.continue')).toBeDefined();

    si = 0; ri = 0;
    if (!props.intent) throw new Error('missing test review');
    const incomplete = DappSignSheet({
      ...props, intent: { ...props.intent, classicCombination: { kind: 'order-cancel-batch', latestLedger: 210, canceledOffers: [old[0]], maxDebitedXlm: '0.0000200' } },
    });
    expect(find(incomplete, node => node.props.label === 'passphrase.review.continue')?.props.disabled).toBe(true);
  });

  it.each([
    ['path-payment-strict-send', 'exactSend', 'minimumReceive'],
    ['path-payment-strict-receive', 'maximumSend', 'exactReceive'],
  ] as const)('shows the exact bounds and full route identity for %s', (type, sendLabel, receiveLabel) => {
    const tree = DappSignSheet({
      intent: {
        hash: 'hash',
        source: 'GSOURCE',
        sequence: '7',
        fee: '100',
        memo: null,
        operations: [
          {
            type,
            destination: 'G' + 'D'.repeat(55),
            sendAsset: { code: 'XLM' },
            destinationAsset: { code: 'USD', issuer: 'G' + 'E'.repeat(55) },
            sendAmount: '3.0000000',
            destinationAmount: '2.0000000',
            path: [
              { code: 'USD', issuer: 'G' + 'F'.repeat(55) },
              { code: 'EUR', issuer: 'G' + 'H'.repeat(55) },
            ],
          },
        ],
      },
      origin: 'https://demo.example.org',
      network: 'Testnet',
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });
    const displayed = (parts: string[]) =>
      find(tree, node => {
        if (node.type !== ReviewPublicValue) return false;
        const { value } = node.props as React.ComponentProps<typeof ReviewPublicValue>;
        return parts.every(part => value.includes(part));
      });
    expect(displayed(['dapps.sign.destination', 'G' + 'D'.repeat(55)])).toBeDefined();
    expect(displayed(['dapps.sign.' + sendLabel, '3 XLM'])).toBeDefined();
    expect(displayed(['dapps.sign.' + receiveLabel, '2 USD · G' + 'E'.repeat(55)])).toBeDefined();
    expect(displayed(['dapps.sign.intermediateAssets', 'USD · G' + 'F'.repeat(55) + ' → EUR · G' + 'H'.repeat(55)])).toBeDefined();
  });

  it.each([
    ['Mainnet', false],
    ['Testnet', true],
  ])('shows %s on the transaction confirmation sheet (submitsAsset=%s)', (network, submitsAsset) => {
    const tree = DappSignSheet({
      intent: { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] },
      origin: 'https://demo.example.org',
      network,
      submitsAsset,
      visible: true,
      passphraseRequired: true,
      failed: false,
      onConfirm: jest.fn(),
      onReject: jest.fn(),
    });

    expect(find(tree, node => node.props.children === network)).toBeDefined();
  });

  it.each([false, true])('keeps both uncertain asset hashes in the wallet (expired=%s)', async expired => {
    const origin = 'https://demo.example.org';
    const replyId = 'asset-document';
    const result = { status: 'submission-uncertain', transactionHash: 'a'.repeat(64) } as const;
    let finishSubmission!: (value: typeof result) => void;
    const submission = new Promise<typeof result>(resolve => {
      finishSubmission = resolve;
    });
    const nextResult: typeof result = { ...result, transactionHash: 'b'.repeat(64) };
    const submit = jest
      .fn((_passphrase: string, _isCurrent: () => boolean) => submission)
      .mockImplementationOnce(() => submission)
      .mockResolvedValueOnce(nextResult);
    const addAsset: DappAssetRequest = async () => ({
      intent: { hash: 'hash', source: 'GSOURCE', sequence: '7', fee: '100', memo: null, operations: [] },
      contractId: 'USD:GISSUER',
      submit,
    });
    const show = () => render(true, undefined, undefined, undefined, undefined, addAsset);
    const browser = find(show(), node => node.type === BrowserSurface);
    refs[1].current = { reply: replies };
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 75), origin);
    find(show(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
    replies.mockClear();
    const requestAsset = (messageId: number, assetCode: string, handle: string) =>
      browser?.props.onMessage?.(
        JSON.stringify({
          source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
          token,
          type: 'SUBMIT_TOKEN',
          issuer: 'GISSUER',
          assetCode,
          messageId,
        }),
        origin,
        handle,
      );
    requestAsset(76, 'USD', replyId);
    await Promise.resolve();
    await Promise.resolve();

    find(show(), node => node.type === DappSignSheet)?.props.onConfirm?.('test passphrase');
    expect(submit).toHaveBeenCalledTimes(1);
    const [, isCurrent] = submit.mock.calls[0];
    expect(isCurrent()).toBe(true);

    if (expired) {
      browser?.props.onReplyExpired?.(replyId, origin);
      expect(isCurrent()).toBe(false);
      expect(find(show(), node => node.type === DappSignSheet)).toBeUndefined();
    }
    finishSubmission(result);
    await submission;

    const secondReplyId = 'asset-document-2';
    requestAsset(77, 'EUR', secondReplyId);
    await Promise.resolve();
    await Promise.resolve();
    find(show(), node => node.type === DappSignSheet)?.props.onConfirm?.('test passphrase');
    expect(submit).toHaveBeenCalledTimes(2);
    await submit.mock.results[1].value;

    const tree = show();
    expect(find(tree, node => node.props.children === 'dapps.sign.assetUncertain')).toBeDefined();
    expect(find(tree, node => node.props.children === result.transactionHash)?.props.selectable).toBe(true);
    expect(find(tree, node => node.props.children === nextResult.transactionHash)?.props.selectable).toBe(true);
    expect(find(tree, node => node.type === DappSignSheet)).toBeUndefined();
    expect(replies.mock.calls).toEqual([
      [
        {
          source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
          messagedId: 76,
          error: expired ? 'request-expired' : 'submission-uncertain',
          apiError: { code: -1, apiCode: -1, message: expired ? 'request-expired' : 'submission-uncertain' },
        },
        { replyId },
      ],
      [
        {
          source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
          messagedId: 77,
          error: 'submission-uncertain',
          apiError: { code: -1, apiCode: -1, message: 'submission-uncertain' },
        },
        { replyId: secondReplyId },
      ],
    ]);
  });
});

describe('browser connection controls', () => {
  const origin = 'https://demo.example.org';
  const other = { origin, accountId: 'other-wallet', networkId: selection.networkId };
  const scope = { origin, accountId: selection.accountId, networkId: selection.networkId };

  const openControls = () => {
    const tree = render();
    find(tree, node => node.props.label === 'dapps.browser.connection')?.props.onPress?.();
    return render();
  };

  it('shows the authorized public address and revokes only the active site/account/network', () => {
    permissions.grant(scope);
    permissions.grant(other);
    const tree = openControls();
    const web = find(tree, node => node.type === BrowserSurface);
    expect(find(tree, node => node.props.children === 'dapps.browser.connectedRead')).toBeDefined();
    const identity = find(tree, node => node.props.label === 'dapps.browser.switchAccount')?.props.identity;
    expect(identity?.type).toBe(AccountIdentity);
    expect(identity?.props.address).toBe(selection.address);
    expect(identity?.props.showAddress).toBe(false);
    const switchRow = find(tree, node => node.props.label === 'dapps.browser.switchAccount');
    expect(find(switchRow, node => node.props.selectable === true)).toBeUndefined();
    expect(find(tree, node => node.props.selectable === true && node.props.children === selection.address)).toBeDefined();
    find(tree, node => node.props.accessibilityLabel === 'dapps.browser.disconnect')?.props.onPress?.();
    expect(navigateClose).not.toHaveBeenCalled();
    expect(permissions.has(scope)).toBe(false);
    expect(permissions.has(other)).toBe(true);
    const disconnected = openControls();
    expect(find(disconnected, node => node.props.children === 'dapps.browser.disconnected')).toBeDefined();
    expect(find(disconnected, node => node.type === BrowserSurface)).toBeDefined();
    web?.props.onMessage?.(request('REQUEST_ACCESS', 91), origin);
    expect(replies).not.toHaveBeenCalled();
    const freshConsent = find(render(), node => node.type === DappConnectSheet);
    expect(freshConsent).toBeDefined();
    freshConsent?.props.onAllowAlways?.();
    expect(permissions.has(scope)).toBe(true);
  });

  it.each([true, false])('retires inspection on disconnect and replies only to a live handle (live: %s)', async live => {
    permissions.grant(scope);
    let finish!: () => void;
    const inspection = new Promise<void>(resolve => { finish = resolve; });
    const signer = jest.fn(async () => { await inspection; return { status: 'invalid' as const }; });
    render(true, signer);
    refs[1].current = { reply: replies };
    const web = find(render(true, signer), node => node.type === BrowserSurface);
    const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
    web?.props.onMessage?.(JSON.stringify({
      source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', token, type: 'SUBMIT_TRANSACTION',
      messageId: 91, networkPassphrase: selection.networkPassphrase, transactionXdr: 'AAAA',
    }), origin, live ? replyId : undefined);
    expect(signer).toHaveBeenCalledTimes(1);
    find(openControls(), node => node.props.accessibilityLabel === 'dapps.browser.disconnect')?.props.onPress?.();
    expect(permissions.has(scope)).toBe(false);
    expect(find(render(), node => node.type === BrowserSurface)).toBeDefined();
    if (live) expect(replies).toHaveBeenCalledWith(
      expect.objectContaining({ messagedId: 91, error: 'user-declined' }), { replyId },
    );
    finish();
    await inspection;
    await Promise.resolve();
    expect(replies).toHaveBeenCalledTimes(live ? 1 : 0);
    expect(find(render(), node => node.type === DappSignSheet)).toBeUndefined();
  });

  it('stops the session but does not claim that a failed revocation was saved', () => {
    permissions.grant(scope);
    const revoke = jest.spyOn(permissions, 'revoke').mockImplementationOnce(() => {
      throw new Error('realm-write-failed');
    });
    try {
      const tree = openControls();
      find(tree, node => node.props.accessibilityLabel === 'dapps.browser.disconnect')?.props.onPress?.();
      expect(navigateClose).not.toHaveBeenCalled();
      expect(permissions.has(scope)).toBe(true);
      const closed = render();
      expect(find(closed, node => node.type === BrowserSurface)).toBeUndefined();
      expect(find(closed, node => node.props.children === 'dapps.browser.revokeFailed')).toBeDefined();
    } finally {
      revoke.mockRestore();
    }
  });

  it.each([
    ['dapps.browser.copyOrigin', copyWebsite],
    ['dapps.browser.openExternalOrigin', openExternalOrigin],
  ] as const)('hands off only a verified public origin via %s', async (label, action) => {
    const initialMenu = openControls();
    const initialAction = find(initialMenu, node => node.props.label === label);
    expect(initialAction?.props.disabled).toBe(true);
    await initialAction?.props.onPress?.();
    expect(action).not.toHaveBeenCalled();

    const browser = find(render(), node => node.type === BrowserSurface);
    const url = origin + '/private-path?private=fixture#fragment';
    browser?.props.onDocumentStart?.(url);
    browser?.props.onNavigation?.({ url, canGoBack: false, canGoForward: false });
    const menu = openControls();
    const onPress = find(menu, node => node.props.label === label)?.props.onPress;
    expect(onPress).toBeDefined();
    await onPress?.();
    expect(action).toHaveBeenCalledWith(origin);
    expect(navigateClose).not.toHaveBeenCalled();
    browser?.props.onDocumentStart?.('https://other.example.org/next');
    await onPress?.();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('blocks callbacks from retired menus and suppresses a handoff during a newly arrived wallet approval', async () => {
    const browser = find(render(), node => node.type === BrowserSurface);
    browser?.props.onDocumentStart?.(origin + '/fixture');
    const first = openControls();
    const staleOpen = find(first, node => node.props.label === 'dapps.browser.openExternalOrigin')?.props.onPress;
    find(first, node => node.props.accessibilityLabel === 'common.close')?.props.onPress?.();
    const second = openControls();
    const newOpen = find(second, node => node.props.label === 'dapps.browser.openExternalOrigin')?.props.onPress;
    expect(staleOpen).toBeDefined();
    expect(newOpen).toBeDefined();
    await staleOpen?.();
    expect(openExternalOrigin).not.toHaveBeenCalled();

    // The request arrives after drawing the menu and before its prior callback is used.
    browser?.props.onMessage?.(request('REQUEST_ACCESS', 821), origin);
    expect(find(render(), node => node.type === DappConnectSheet)).toBeDefined();
    await newOpen?.();
    expect(openExternalOrigin).not.toHaveBeenCalled();
  });

  it('groups account and network separately from site actions without exposing disconnected identity', () => {
    testCatalogEntry = { id: 'demo', title: 'Demo', description: '', category: 'Tools', websiteUrl: origin + '/start' };
    const tree = openControls();
    const account = find(tree, node => node.props.label === 'dapps.browser.switchAccount');
    const network = find(tree, node => node.props.label === 'dapps.browser.switchNetwork');
    const accountGroup = find(tree, node => React.Children.toArray(node.props.children).some(
      child => React.isValidElement<NodeProps>(child) && child.props.label === 'dapps.browser.switchAccount',
    ));
    expect(account?.props.identity).toBeUndefined();
    expect(network?.props.title).toBe('networkManage.name.stellar-testnet');
    expect(React.Children.toArray(accountGroup?.props.children)).toEqual([account, network].map(
      row => expect.objectContaining({ props: expect.objectContaining({ label: row?.props.label }) }),
    ));
    const label = 'dapps.browser.copyOrigin';
    const siteGroup = find(tree, node => React.Children.toArray(node.props.children).some(
      child => React.isValidElement<NodeProps>(child) && child.props.label === label,
    ));
    expect(React.Children.toArray(siteGroup?.props.children).flatMap(
      child => React.isValidElement<NodeProps>(child) ? [child.props.label] : [],
    )).toEqual(['dapps.browser.about', label, 'dapps.browser.shareOrigin', 'dapps.browser.openExternalOrigin']);
  });

  it('shares only the current site origin and ignores stale controls after navigation', () => {
    const start = render();
    const web = find(start, node => node.type === BrowserSurface);
    const url = origin + '/review?private=fixture#fragment';
    web?.props.onDocumentStart?.(url);
    web?.props.onNavigation?.({ url, canGoBack: false, canGoForward: false });
    const tree = openControls();
    expect(find(tree, node => node.props.children === 'dapps.browser.disconnected')).toBeDefined();
    expect(find(tree, node => node.props.children === selection.address)).toBeUndefined();
    const share = find(tree, node => node.props.label === 'dapps.browser.shareOrigin');
    share?.props.onPress?.();
    expect(shareWebsite).toHaveBeenCalledWith(origin);
    web?.props.onDocumentStart?.('https://other.example.org/path');
    share?.props.onPress?.();
    expect(shareWebsite).toHaveBeenCalledTimes(1);
  });
});

describe('Soroban tracking requests', () => {
  const origin = 'https://demo.example.org';
  const id = 'C' + 'A'.repeat(55);
  const target = 'contract-request';
  const payload = JSON.stringify({
    source: 'FREIGHTER_EXTERNAL_MSG_REQUEST',
    type: 'SUBMIT_TOKEN',
    messageId: 404,
    contractId: id,
    networkPassphrase: selection.networkPassphrase,
  });

  function openAssetReview() {
    permissions.grant({ origin, accountId: selection.accountId, networkId: selection.networkId });
    render();
    refs[1].current = { reply: replies };
    const web = find(render(), node => node.type === BrowserSurface);
    web?.props.onMessage?.(payload, origin, target);
    const approve = find(render(), node => node.props.label === 'dapps.contract.confirm')?.props.onPress;
    expect(approve).toBeDefined();
    return { web, approve };
  }

  it('does not read or write before wallet confirmation and returns only to its document', async () => {
    const track = jest.fn(
      async (_selection: DappPublicSelection, _id: string, _signal: AbortSignal, isCurrent: () => boolean) =>
        isCurrent(),
    );
    testTracking = { canReview: () => true, track };
    const { approve } = openAssetReview();
    expect(track).not.toHaveBeenCalled();
    approve?.();
    await Promise.resolve();
    expect(track).toHaveBeenCalledTimes(1);
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ messagedId: 404, contractId: id }), {
      replyId: target,
    });
  });

  it('refuses contract review until the next document becomes active after toolbar reload', () => {
    const track = jest.fn(async () => true);
    testTracking = { canReview: () => true, track };
    const { web, approve } = openAssetReview();
    refs[1].current = { reply: replies, reload };
    find(browserMenu(), node => node.props.label === 'dapps.browser.reload')?.props.onPress?.();
    approve?.();
    web?.props.onMessage?.(payload, origin, 'next-request');
    expect(find(render(), node => node.props.label === 'dapps.contract.confirm')).toBeUndefined();
    expect(track).not.toHaveBeenCalled();
    web?.props.onDocumentStart?.(origin);
    web?.props.onMessage?.(payload, origin, 'new-document-request');
    expect(find(render(), node => node.props.label === 'dapps.contract.confirm')).toBeDefined();
  });

  it('aborts an approved read after expiry and never replies late', async () => {
    let finish: (() => void) | undefined;
    const track = jest.fn(
      (_selection: DappPublicSelection, _id: string, signal: AbortSignal, isCurrent: () => boolean) =>
        new Promise<boolean>(resolve => {
          finish = () => resolve(!signal.aborted && isCurrent());
        }),
    );
    testTracking = { canReview: () => true, track };
    const { web, approve } = openAssetReview();
    approve?.();
    web?.props.onReplyExpired?.(target, origin);
    finish?.();
    await Promise.resolve();
    expect(track.mock.calls[0]?.[2].aborted).toBe(true);
    expect(replies).toHaveBeenCalledTimes(1);
    expect(replies).not.toHaveBeenCalledWith(expect.objectContaining({ contractId: id }), expect.anything());
  });
});

it('retires the original bridge before handing an account switch to wallet navigation', () => {
  const next = { id: 'wallet2', networkId: selection.networkId, address: 'GSECOND' } as AccountRecord;
  testAccounts = [next];
  testSwitch = jest.fn(async () => undefined);
  const tree = render();
  const web = find(tree, node => node.type === BrowserSurface);
  refs[1].current = { reply: replies };
  find(tree, node => node.props.label === 'dapps.browser.connection')?.props.onPress?.();
  find(render(), node => node.props.label === 'dapps.browser.switchAccount')?.props.onPress?.();
  const picker = find(render(), node => node.type === AccountPickerSheet);
  expect(picker?.props.selectedAccountId).toBe(selection.accountId);
  expect(picker?.props.accounts).toEqual([next]);
  void picker?.props.onSelectAccount?.(next.id);
  expect(testSwitch).toHaveBeenCalledWith('wallet2', 'https://demo.example.org');
  web?.props.onMessage?.(request('REQUEST_ACCESS', 500), 'https://demo.example.org');
  expect(replies).not.toHaveBeenCalled();
  expect(find(render(), node => node.type === BrowserSurface)).toBeUndefined();
});

it.each([
  [240, 1, true], [320, 1, false], [390, 2, true], [600, 1, false],
] as const)('keeps the trusted origin and two 44-dp targets visible at %s dp / font scale %s', (width, fontScale, stacked) => {
  mockWindow = { ...mockWindow, width, fontScale };
  const origin = 'https://demo.example.org';
  testCatalogEntry = { id: 'test', title: 'Directory label', description: '', category: 'Tools', websiteUrl: origin };
  const web = find(render(), node => node.type === BrowserSurface);
  web?.props.onNavigation?.({ url: origin + '/start?private=1', title: origin, canGoBack: false, canGoForward: false });
  const header = find(render(), node => !!node.props.onLayout)!;
  expect(StyleSheet.flatten(header.props.style)?.flexDirection).toBe(stacked ? 'column' : 'row');
  const groups = React.Children.toArray(header.props.children) as React.ReactElement<NodeProps>[];
  expect(groups).toHaveLength(2);
  const [identity, tools] = groups;
  expect(StyleSheet.flatten(identity.props.style)?.flex).toBe(stacked ? 0 : 1);
  // A long origin can wrap and scroll without pushing Close off the screen.
  const bounded = find(identity, node => node.type === ScrollView);
  expect(StyleSheet.flatten(bounded?.props.style)?.maxHeight).toBe(mockWindow.height / 3);
  const originText = find(identity, node => node.props.selectable === true);
  expect(originText?.props.children).toBe(origin);
  expect(originText?.props.numberOfLines).toBeUndefined();
  expect(find(tools, node => !!node.props.selectable)).toBeUndefined();
  const entries = React.Children.toArray(tools.props.children) as React.ReactElement<NodeProps>[];
  expect(entries.map(button => button.props.label)).toEqual(['connection', 'close']
    .map(key => 'dapps.browser.' + key));
  for (const entry of entries) {
    const button = (entry.type as (props: NodeProps) => React.ReactElement<React.ComponentProps<typeof Pressable>>)(entry.props);
    expect(button.type).toBe(Pressable);
    const appearance = button.props.style;
    expect(StyleSheet.flatten(typeof appearance === 'function' ? appearance({ pressed: false }) : appearance))
      .toMatchObject({ minWidth: 44, minHeight: 44 });
  }
});

it('keeps navigation available in the menu before a document is eligible for wallet actions', () => {
  const initial = render();
  refs[1].current = { reply: replies, reload };
  find(initial, node => node.type === BrowserSurface)?.props.onNavigation?.({
    url: 'https://other.example.org/start', canGoBack: false, canGoForward: false,
  });
  const menu = browserMenu();
  expect(find(menu, node => node.props.accessibilityLabel === 'dapps.browser.disconnect')).toBeUndefined();
  expect(find(menu, node => node.props.label === 'dapps.browser.switchNetwork')).toBeUndefined();
  const refresh = find(menu, node => node.props.label === 'dapps.browser.reload');
  expect(refresh).toBeDefined();
  refresh?.props.onPress?.();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('uses the measured toolbar width in split view and keeps a spoofed title subordinate to the real origin', () => {
  mockWindow = { ...mockWindow, width: 800 };
  const initial = render();
  const web = find(initial, node => node.type === BrowserSurface);
  web?.props.onNavigation?.({ url: 'https://demo.example.org/start?private=1', title: 'https://fake.example',
    canGoBack: false, canGoForward: false });
  find(initial, node => !!node.props.onLayout)?.props.onLayout?.({ nativeEvent: { layout: { width: 240, height: 96 } } });
  const header = find(render(), node => !!node.props.onLayout)!;
  expect(StyleSheet.flatten(header.props.style)?.flexDirection).toBe('column');
  expect(find(header, node => !!node.props.selectable)?.props.children).toBe('https://demo.example.org');
  expect(find(header, node => node.props.children === 'https://fake.example')?.props.selectable).not.toBe(true);
});

it('puts catalog details behind the browser menu and removes identity on an origin change', () => {
  testCatalogEntry = {
    id: 'demo',
    title: 'Catalog identity',
    description: 'Directory summary',
    category: 'Tools',
    websiteUrl: 'https://demo.example.org/start',
  };
  const initial = render();
  const web = find(initial, node => node.type === BrowserSurface);
  expect(find(initial, node => node.props.children === 'Catalog identity')).toBeDefined();
  expect(find(initial, node => node.props.label === 'dapps.browser.about')).toBeUndefined();
  web?.props.onNavigation?.({
    url: 'https://demo.example.org/start',
    title: 'Page title',
    canGoBack: false,
    canGoForward: false,
  });
  const browser = render();
  expect(find(browser, node => node.props.children === 'Page title')).toBeDefined();
  expect(find(browser, node => node.props.children === 'https://demo.example.org')).toBeDefined();
  find(browser, node => node.props.label === 'dapps.browser.connection')?.props.onPress?.();
  const menu = render();
  find(menu, node => node.props.label === 'dapps.browser.about')?.props.onPress?.();
  const { DappDetailSheet } = require('../../../DappDetailSheet') as typeof import('../../../DappDetailSheet');
  expect(find(render(), node => node.type === DappDetailSheet)).toBeDefined();
  web?.props.onDocumentStart?.('https://other.example.org');
  expect(find(render(), node => node.type === DappDetailSheet)).toBeUndefined();
  expect(find(render(), node => node.props.children === 'Catalog identity')).toBeUndefined();
  web?.props.onNavigation?.({ url: 'https://other.example.org', title: 'Other', canGoBack: true, canGoForward: false });
  expect(find(render(), node => node.type === DappDetailSheet)).toBeUndefined();
  expect(find(render(), node => node.props.children === 'Catalog identity')).toBeUndefined();
});


describe('AddressV2 authorization in the embedded browser', () => {
  const replyId = '74f3db5b-10b8-4abd-8198-cfc869980742';
  const origin = 'https://demo.example.org';
  const payload = (id: number) => JSON.stringify({
    source: 'FREIGHTER_EXTERNAL_MSG_REQUEST', messageId: id,
    type: 'SUBMIT_AUTH_ENTRY', apiVersion: '6.0.1', entryXdr: 'AAAA',
    accountToSign: selection.address, networkPassphrase: selection.networkPassphrase,
  });
  const signature = 'A'.repeat(86) + '==';
  const intent = {
    contract: 'CAUTH',
    functionName: 'transfer' as const,
    assetCode: 'XLM' as const,
    signerAddress: selection.address,
    destination: 'GDEST',
    amount: '1.0000000',
    nonce: '123',
    expiresAtLedger: 120,
    preimageHash: 'reviewed-preimage',
  };
  const settle = async () => { for (let n = 0; n < 6; n += 1) await Promise.resolve(); };

  function setup() {
    const inspect = jest.fn<ReturnType<DappAuthorizationSigner['inspect']>, Parameters<DappAuthorizationSigner['inspect']>>().mockResolvedValue(intent);
    const sign = jest.fn<ReturnType<DappAuthorizationSigner['sign']>, Parameters<DappAuthorizationSigner['sign']>>()
      .mockResolvedValue({ status: 'signed', signature, signerAddress: selection.address });
    const mount = () => render(true, undefined, undefined, undefined, undefined, undefined, { inspect, sign });
    mount();
    refs[1].current = { reply: replies, goBack, goForward, reload };
    const browser = find(mount(), node => node.type === BrowserSurface);
    const send = (id: number, target?: string) => browser?.props.onMessage?.(payload(id), origin, target);
    const sheet = () => find(mount(), node => node.type === DappSignSheet);
    const connect = () => {
      browser?.props.onMessage?.(request('REQUEST_ACCESS', 2), origin);
      find(mount(), node => node.type === DappConnectSheet)?.props.onAllowOnce?.();
      replies.mockClear();
    };
    const navigate = (action: 'back' | 'forward' | 'reload') =>
      find(browserMenu(mount), node => node.props.label === `dapps.browser.${action}`)?.props.onPress?.();
    return { browser, send, sheet, connect, inspect, sign, navigate };
  }

  it('requires existing connection and a native document-bound request, then returns only the detached signature', async () => {
    const t = setup();
    t.send(3, replyId);
    expect(replies).toHaveBeenLastCalledWith(expect.objectContaining({ error: 'not-authorized' }), { replyId });
    t.connect();
    t.send(4);
    expect(t.inspect).not.toHaveBeenCalled();
    t.send(5, replyId);
    await settle();
    const sheet = t.sheet();
    expect(sheet?.props).toMatchObject({ authorizationIntent: intent, passphraseRequired: true, network: 'Testnet' });
    expect(t.sign).not.toHaveBeenCalled();
    sheet?.props.onConfirm?.('');
    expect(t.sign).not.toHaveBeenCalled();
    sheet?.props.onConfirm?.('test-only');
    await settle();
    expect(t.sign).toHaveBeenLastCalledWith(expect.objectContaining({ reviewedHash: intent.preimageHash, preimage: 'AAAA', appPassphrase: 'test-only' }));
    expect(replies).toHaveBeenCalledWith({
      source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: 5, signedAuthEntry: signature, signature, signerAddress: selection.address,
    }, { replyId });
    expect(t.sheet()).toBeUndefined();
  });

  it('uses one user-approved detached biometric step and returns only the detached signature on password fallback', async () => {
    const t = setup();
    t.connect();
    const biometricReview = Object.freeze({});
    t.inspect.mockResolvedValueOnce({ ...intent, biometricReview });
    t.sign.mockResolvedValueOnce({ status: 'passphrase-required' });
    t.send(7, replyId);
    await settle();
    expect(t.sign).not.toHaveBeenCalled();
    const initial = t.sheet();
    expect(initial?.props).toMatchObject({ passphraseRequired: false });
    initial?.props.onConfirm?.('');
    await settle();
    expect(t.sign.mock.calls[0]?.[0]).toMatchObject({ biometricReview, reviewedHash: intent.preimageHash, preimage: 'AAAA', appPassphrase: '' });
    expect(replies).not.toHaveBeenCalled();
    const fallback = t.sheet();
    expect(fallback?.props).toMatchObject({ passphraseRequired: true, startWithPassphrase: true });
    initial?.props.onConfirm?.('');
    expect(t.sign).toHaveBeenCalledTimes(1);
    fallback?.props.onConfirm?.('wallet password');
    await settle();
    expect(t.sign).toHaveBeenCalledTimes(2);
    expect(replies).toHaveBeenCalledWith({
      source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: 7, signedAuthEntry: signature, signature, signerAddress: selection.address,
    }, { replyId });
  });

  it('tells the originating website to regenerate a legacy request before showing any signing prompt', async () => {
    const t = setup();
    t.connect();
    t.inspect.mockResolvedValueOnce({ status: 'address-v2-required' });
    t.send(6, replyId);
    await settle();
    expect(t.sheet()).toBeUndefined();
    expect(t.sign).not.toHaveBeenCalled();
    expect(replies).toHaveBeenLastCalledWith(
      expect.objectContaining({
        messagedId: 6,
        error: 'invalid-authorization',
        apiError: expect.objectContaining({ message: expect.stringContaining('Regenerate') }),
      }),
      { replyId },
    );
    t.send(7, replyId);
    await settle();
    expect(t.sheet()?.props).toMatchObject({ authorizationIntent: intent });
  });

  it.each(['back', 'forward', 'reload'] as const)(
    'blocks old-document authorization from toolbar %s until native navigation confirms a document',
    async action => {
      const t = setup();
      const navigation = { url: origin + '/history', canGoBack: true, canGoForward: true };
      t.browser?.props.onNavigation?.(navigation);
      t.connect();

      t.navigate(action);
      expect({ back: goBack, forward: goForward, reload }[action]).toHaveBeenCalledTimes(1);
      t.send(10, replyId);
      t.browser?.props.onNavigation?.(navigation);
      t.send(11, replyId);
      await settle();

      expect(t.inspect).not.toHaveBeenCalled();
      expect(t.sheet()).toBeUndefined();
      expect(t.sign).not.toHaveBeenCalled();
      expect(replies).toHaveBeenLastCalledWith(
        expect.objectContaining({ messagedId: 11, error: 'invalid-authorization' }),
        { replyId },
      );

      if (action === 'reload') t.browser?.props.onDocumentStart?.(navigation.url);
      else t.browser?.props.onNavigation?.({ ...navigation, sameDocumentHistory: true });
      t.send(12, replyId);
      await settle();
      expect(t.inspect).toHaveBeenCalledTimes(1);
      expect(t.sheet()?.props).toMatchObject({ authorizationIntent: intent });
    },
  );

  it('invalidates an in-flight ledger review as soon as toolbar navigation starts', async () => {
    const t = setup();
    t.connect();
    let stillCurrent: (() => boolean) | undefined;
    let finish: (() => void) | undefined;
    t.inspect.mockImplementationOnce(({ isCurrent }) => {
      stillCurrent = isCurrent;
      return new Promise(resolve => { finish = () => resolve(intent); });
    });

    t.send(13, replyId);
    expect(stillCurrent?.()).toBe(true);
    t.navigate('reload');
    expect(stillCurrent?.()).toBe(false);
    finish?.();
    await settle();
    expect(t.sheet()).toBeUndefined();
    expect(t.sign).not.toHaveBeenCalled();
  });

  it('ignores an old confirmation after toolbar navigation and a new authorization review', async () => {
    const t = setup();
    const navigation = { url: origin + '/history', canGoBack: true, canGoForward: true };
    t.browser?.props.onNavigation?.(navigation);
    t.connect();
    t.send(14, replyId);
    await settle();
    const oldConfirm = t.sheet()?.props.onConfirm;
    expect(oldConfirm).toBeDefined();

    t.navigate('back');
    oldConfirm?.('test-only');
    expect(t.sign).not.toHaveBeenCalled();
    t.browser?.props.onNavigation?.({ ...navigation, sameDocumentHistory: true });
    t.send(15, '74f3db5b-10b8-4abd-8198-cfc869980743');
    await settle();
    expect(t.sheet()?.props).toMatchObject({ authorizationIntent: intent });
    oldConfirm?.('test-only');
    expect(t.sign).not.toHaveBeenCalled();
    t.sheet()?.props.onConfirm?.('test-only');
    await settle();
    expect(t.sign).toHaveBeenCalledTimes(1);
  });

  it('retires asynchronous signing when a different document starts', async () => {
    const t = setup();
    t.connect();
    let complete: (() => void) | undefined;
    let stillCurrent: (() => boolean) | undefined;
    t.sign.mockImplementationOnce(({ isCurrent }) => {
      stillCurrent = isCurrent;
      return new Promise(resolve => { complete = () => resolve({ status: 'signed', signature, signerAddress: selection.address }); });
    });
    t.send(5, replyId);
    await settle();
    t.sheet()?.props.onConfirm?.('test-only');
    expect(stillCurrent?.()).toBe(true);
    t.browser?.props.onDocumentStart?.('https://demo.example.org/different-path');
    expect(stillCurrent?.()).toBe(false);
    complete?.();
    await settle();
    expect(replies.mock.calls.some(([value]) => 'signedAuthEntry' in value || 'signature' in value)).toBe(false);
    expect(t.sheet()).toBeUndefined();
  });

  it('handles native expiry before the ledger review resolves and never signs', async () => {
    const t = setup();
    t.connect();
    let finish: (() => void) | undefined;
    t.inspect.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(intent); }));
    t.send(5, replyId);
    t.browser?.props.onReplyExpired?.(replyId, origin);
    finish?.();
    await settle();
    expect(t.sheet()).toBeUndefined();
    expect(t.sign).not.toHaveBeenCalled();
    expect(replies).toHaveBeenCalledWith(expect.objectContaining({ error: 'request-expired', messagedId: 5 }), { replyId });
  });
});
