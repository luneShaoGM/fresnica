import React from 'react';
import {
  createDappRecentHistory,
  type DappRecentHistory,
} from '../../../capabilities/dapp-interaction/dappRecentHistory';
import { NativeModules, Platform, Share } from 'react-native';

import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import type { DappNetworkNavigation } from '../dappNetworkResume';
import type { DAppsStackParamList } from '../navigationTypes';
import type { DappCatalogEntry, DappCatalogPort } from '../../../capabilities/dapp-catalog/catalog';
import type { DappPublicSelection } from '../../../capabilities/dapp-interaction/freighterSession';
import type { LedgerReadRuntime } from '../../readModels/LedgerReadRuntime';

const mockNavigate = jest.fn();
const mockCopyPublicText = jest.fn(async (_value: string) => undefined);
const mockOpenExternalUrl = jest.fn(async (_value: string) => undefined);
const mockReadClipboardText = jest.fn(async () => 'example.org');
jest.mock('@platform/system/requestIngress', () => ({
  reactNativeRequestIngress: { readClipboardText: () => mockReadClipboardText() },
}));
const mockPreventRemove = jest.fn();

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({ Navigator: 'StackNavigator', Screen: 'StackScreen' }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useIsFocused: () => true,
  usePreventRemove: (...args: unknown[]) => mockPreventRemove(...args),
}));
jest.mock('@features/dapps/screens/DAppsScreen', () => ({ DAppsScreen: () => null }));
jest.mock('@features/dapps/screens/DappBrowserScreen/DappBrowserScreen', () => ({ DappBrowserScreen: () => null }));
jest.mock('../../../platform/dapp-browser/SecureDappWebView', () => ({ SecureDappWebView: () => null }));
jest.mock('../../../platform/dapp-browser/secureNonce', () => ({ createDappBridgeNonce: () => 'a'.repeat(64) }));

const react = jest.requireActual<typeof import('react')>('react');
jest
  .spyOn(react, 'useSyncExternalStore')
  .mockImplementation(((_subscribe: unknown, get: () => unknown) => get()) as typeof react.useSyncExternalStore);
jest.spyOn(react, 'useEffect').mockImplementation(() => undefined);
jest.spyOn(react, 'useCallback').mockImplementation(((callback: unknown) => callback) as typeof react.useCallback);
let routeState: unknown[] = [];
let stateIndex = 0;
jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const i = stateIndex++;
  if (!(i in routeState)) routeState[i] = initial;
  return [
    routeState[i],
    (next: unknown) => {
      routeState[i] = typeof next === 'function' ? (next as (old: unknown) => unknown)(routeState[i]) : next;
    },
  ];
}) as typeof react.useState);
let renderRefs: Array<{ current: unknown }> | undefined;
let refIndex = 0;
jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  if (!renderRefs) return { current: initial };
  const i = refIndex++;
  return (renderRefs[i] ??= { current: initial });
}) as typeof react.useRef);

const { createCatalogBrowserLaunch } = require('../catalogBrowserLaunch') as typeof import('../catalogBrowserLaunch');
const { DAppsStackNavigator } = require('../DAppsStackNavigator') as typeof import('../DAppsStackNavigator');

const liveEntry: DappCatalogEntry = {
  id: 'directory-dex',
  title: 'Listed Dex',
  description: 'Public listing',
  category: 'Finance',
  websiteUrl: 'https://dex.example.org/app',
};
const selectedWallet: DappPublicSelection = {
  accountId: 'wallet-A',
  address: 'GSOURCE',
  networkId: 'stellar-testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
  networkUrl: 'https://horizon-testnet.stellar.org',
  revision: 4,
};

function catalogRoute(
  verified: boolean,
  getSelection: () => DappPublicSelection | undefined = () => selectedWallet,
  recentHistory?: DappRecentHistory,
  chooseBrowserAccount?: (id: string) => Promise<void>,
  network?: { settings: NetworkSettings; navigation: DappNetworkNavigation },
  browserParams: DAppsStackParamList['dapp-browser'] = { url: liveEntry.websiteUrl },
  catalogLaunch?: ReturnType<typeof createCatalogBrowserLaunch>,
  onManageConnections?: () => void,
) {
  routeState = [];
  const catalog: DappCatalogPort = catalogLaunch?.catalog ?? {
    load: async () => ({ kind: 'ready', entries: [liveEntry] }),
    isTrustedLiveEntry: () => verified,
  };
  const stack = DAppsStackNavigator({
    catalog,
    catalogLaunch,
    recentHistory,
    networkId: 'stellar-testnet',
    onManageConnections,
    chooseBrowserAccount,
    browserNetworks: network?.settings,
    dappNetworkNavigation: network?.navigation,
    openExternalUrl: mockOpenExternalUrl,
    copyPublicText: mockCopyPublicText,
    runtime: {
      subscribe: () => () => undefined,
      getSnapshot: () => ({ foreground: true, connectivity: 'online' }),
    } as unknown as LedgerReadRuntime,
    currentSelection: getSelection,
    subscribeSelection: () => () => undefined,
    signTransaction: async () => ({ status: 'invalid' }),
    permissions: {
      has: () => false,
      grant: () => undefined,
      revoke: () => undefined,
      revokeAccount: () => undefined,
      list: () => [],
      subscribe: () => () => undefined,
      getRevision: () => 0,
    },
  });
  const pages = React.Children.toArray(stack.props.children).filter(React.isValidElement) as React.ReactElement<{
    name: string;
    children: (input: unknown) => React.ReactElement;
  }>[];
  const listing = pages.find(screen => screen.props.name === 'dapps');
  const browser = pages.find(screen => screen.props.name === 'dapp-browser');
  if (!listing || !browser) throw new Error('browser-route-unavailable');
  const clearConfirmation = jest.fn();
  const readListing = (params?: DAppsStackParamList['dapps']) =>
    listing.props.children({
      route: { params },
      navigation: { setParams: clearConfirmation },
    }) as React.ReactElement<{ scannedUrl?: string; shortcutUrl?: string; clearScannedUrl: () => void }>;
  const renderListing = (params?: DAppsStackParamList['dapps']) => {
    const listingRoute = readListing(params);
    return (
      listingRoute.type as (props: Record<string, unknown>) => React.ReactElement<{
        openCatalogInApp?: (entry: DappCatalogEntry, fresh: boolean, resumed?: true) => void;
        openInApp?: (url: string, fromShortcut?: true, resumed?: true) => void;
        recentHistory?: DappRecentHistory;
        readClipboardText?: () => Promise<string>;
      }>
    )(listingRoute.props as Record<string, unknown>);
  };
  const listingSurface = renderListing();
  const closeBrowser = jest.fn();
  const popTo = jest.fn();
  const dispatch = jest.fn();
  const navigateParent = jest.fn();
  const browserRoute = browser.props.children({
    route: { params: browserParams },
    navigation: { goBack: closeBrowser, popTo, dispatch, getParent: () => ({ navigate: navigateParent }) },
  });
  type BrowserProps = {
    trustedCatalogOrigin?: string;
    catalogEntry?: DappCatalogEntry;
    requireFreshConnection?: boolean;
    shareWebsite?: (origin: string) => Promise<unknown>;
    onVisit?: (url: string) => void;
    onClose: () => void;
    onTransportUnavailable?: () => void;
    onSwitchNetwork?: (target: { catalogId: string } | { origin: string }) => void;
    onSwitchAccount?: (id: string, origin: string) => Promise<void>;
    url: string;
    copyWebsite: (origin: string) => Promise<void>;
    openExternalOrigin: (origin: string) => Promise<void>;
  };
  const browserRefs: Array<{ current: unknown }> = [];
  const browserChildren = () => {
    stateIndex = refIndex = 0;
    renderRefs = browserRefs;
    const fragment = (
      browserRoute.type as (props: Record<string, unknown>) => React.ReactElement<{
        children: React.ReactNode;
      }>
    )(browserRoute.props as Record<string, unknown>);
    renderRefs = undefined;
    return React.Children.toArray(fragment.props.children);
  };
  const browserSurface = () => {
    const child = browserChildren().find(React.isValidElement<BrowserProps>);
    if (!child) throw new Error('browser-surface-unavailable');
    return child;
  };
  return {
    listingSurface,
    renderListing,
    browserSurface,
    browserChildren,
    closeBrowser,
    popTo,
    dispatch,
    navigateParent,
    readListing,
    clearConfirmation,
  };
}

it('keeps public website handoffs guarded at the system boundary', async () => {
  const fixture = catalogRoute(true);
  const browser = fixture.browserSurface();
  const { copyWebsite, openExternalOrigin } = browser.props;
  const origin = 'https://dex.example.org';
  for (const action of [copyWebsite, openExternalOrigin]) {
    await expect(action(origin + '/private?token=test#hidden')).rejects.toThrow('dapp-invalid');
    await expect(action('http://dex.example.org')).rejects.toThrow('dapp-invalid');
    await action(origin);
  }
  expect(mockCopyPublicText.mock.calls).toEqual([[origin]]);
  expect(mockOpenExternalUrl.mock.calls).toEqual([[origin]]);
});

const originalOS = Platform.OS;
const originalGuard = NativeModules.DappNetworkGuard;
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  NativeModules.DappNetworkGuard = originalGuard;
  mockNavigate.mockClear();
  mockCopyPublicText.mockClear();
  mockOpenExternalUrl.mockClear();
  mockPreventRemove.mockClear();
});
afterAll(() => jest.restoreAllMocks());

function screens() {
  const stack = DAppsStackNavigator({
    catalog: { load: async () => ({ kind: 'unavailable' }) } as DappCatalogPort,
    openExternalUrl: async () => undefined,
    runtime: {
      subscribe: () => () => undefined,
      getSnapshot: () => ({ foreground: true, connectivity: 'online' }),
    } as unknown as LedgerReadRuntime,
    currentSelection: () => undefined,
    subscribeSelection: () => () => undefined,
    signTransaction: async () => ({ status: 'invalid' }),
    permissions: {
      has: () => false,
      grant: () => undefined,
      revoke: () => undefined,
      revokeAccount: () => undefined,
      list: () => [],
      subscribe: () => () => undefined,
      getRevision: () => 0,
    },
  });
  return React.Children.toArray(stack.props.children).filter(React.isValidElement) as React.ReactElement<{
    name: string;
    children: (input: unknown) => React.ReactElement;
  }>[];
}

describe('dApps navigation availability by platform', () => {
  it('does not register an Android browser without native protection', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const original = NativeModules.DappNetworkGuard;
    NativeModules.DappNetworkGuard = undefined;
    expect(screens().map(screen => screen.props.name)).toEqual(['dapps']);
    NativeModules.DappNetworkGuard = original;
  });

  it('keeps only the listing route when Android cannot confirm same-document navigation', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const original = NativeModules.DappNetworkGuard;
    NativeModules.DappNetworkGuard = { available: true, sameDocumentNavigation: false };
    try {
      const pages = screens();
      expect(pages.map(screen => screen.props.name)).toEqual(['dapps']);
      const listing = pages[0].props.children({});
      const surface = (listing.type as (props: unknown) => React.ReactElement)(listing.props);
      expect(surface.props).toMatchObject({
        inAppUnavailable: true,
        openInApp: undefined,
        openCatalogInApp: undefined,
        openExternalUrl: expect.any(Function),
      });
    } finally {
      NativeModules.DappNetworkGuard = original;
    }
  });

  it('registers the Android browser with native protection and navigation support', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const original = NativeModules.DappNetworkGuard;
    NativeModules.DappNetworkGuard = { available: true, sameDocumentNavigation: true };
    expect(screens().map(screen => screen.props.name)).toEqual(['dapps', 'dapp-browser']);
    NativeModules.DappNetworkGuard = original;
  });

  it('auto-connects the fixed FEX shortcut and returns failed transport to ordinary confirmation', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const url = 'https://fex.fresnica.com/';
    const params = { url, fromFexShortcut: true } as const;
    const { renderListing, browserSurface, popTo, readListing, clearConfirmation } = catalogRoute(
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      params,
    );
    renderListing({ openFex: true }).props.openInApp?.(url, true);
    expect(mockNavigate).toHaveBeenLastCalledWith('dapp-browser', params);
    const browser = browserSurface();
    expect(browser.props.trustedCatalogOrigin).toBe('https://fex.fresnica.com');
    expect(browser.props.catalogEntry).toBeUndefined();
    browser.props.onTransportUnavailable?.();
    expect(popTo).toHaveBeenCalledWith('dapps', { confirmFex: true }, { merge: true });
    const confirmation = readListing({ confirmFex: true });
    expect(confirmation.props.scannedUrl).toBe('https://fex.fresnica.com');
    expect(confirmation.props.shortcutUrl).toBeUndefined();
    confirmation.props.clearScannedUrl();
    expect(clearConfirmation).toHaveBeenCalledWith({ scannedUrl: undefined, confirmFex: undefined });

    const manual = catalogRoute(true, undefined, undefined, undefined, undefined, { url });
    manual.renderListing({ confirmFex: true }).props.openInApp?.(url);
    expect(mockNavigate).toHaveBeenLastCalledWith('dapp-browser', { url });
    expect(manual.browserSurface().props.onTransportUnavailable).toBeUndefined();
    expect(manual.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
  });

  it.each([
    ['ios', 'GO_BACK'],
    ['ios', 'POP'],
    ['android', 'GO_BACK'],
  ])('restores the actual FEX entry tab on %s %s without changing the browser proof', (platform, type) => {
    Object.defineProperty(Platform, 'OS', { value: platform, configurable: true });
    if (platform === 'android') {
      NativeModules.DappNetworkGuard = { available: true, sameDocumentNavigation: true };
    }
    const url = 'https://fex.fresnica.com/';
    const params = { url, fromFexShortcut: true, fexReturnTab: 'home' } as const;
    const { renderListing, browserSurface, dispatch, navigateParent, closeBrowser, popTo } = catalogRoute(
      true, undefined, undefined, undefined, undefined, params,
    );
    renderListing({ openFex: true, fexReturnTab: 'home' }).props.openInApp?.(url, true);
    expect(mockNavigate).toHaveBeenLastCalledWith('dapp-browser', params);
    const browser = browserSurface();
    expect(browser.props.trustedCatalogOrigin).toBe('https://fex.fresnica.com');
    const [enabled, onRemove] = mockPreventRemove.mock.calls.at(-1) ?? [];
    expect(enabled).toBe(true);

    browser.props.onClose();
    expect(closeBrowser).toHaveBeenCalledTimes(1);
    const action = { type };
    onRemove({ data: { action } });
    expect(dispatch).toHaveBeenCalledWith(action);
    expect(navigateParent).toHaveBeenCalledWith('home');
    expect(dispatch.mock.invocationCallOrder[0]).toBeLessThan(navigateParent.mock.invocationCallOrder[0]);

    navigateParent.mockClear();
    const reset = { type: 'RESET' };
    onRemove({ data: { action: reset } });
    expect(dispatch).toHaveBeenLastCalledWith(reset);
    expect(navigateParent).not.toHaveBeenCalled();
    browser.props.onTransportUnavailable?.();
    expect(popTo).toHaveBeenCalledWith('dapps', { confirmFex: true }, { merge: true });
    expect(navigateParent).not.toHaveBeenCalled();
  });

  it('restores a fresh FEX browser without staging another generic URL or losing the return tab', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const url = 'https://fex.fresnica.com/';
    const origin = 'https://fex.fresnica.com';
    const stageShareReturn = jest.fn();
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    try {
      const { browserSurface, navigateParent } = catalogRoute(
        false, undefined, undefined, undefined,
        { settings: {} as NetworkSettings, navigation: { consume: jest.fn(), select: jest.fn(), stageShareReturn } },
        { url, resumed: true, fexReturnTab: 'home' },
      );
      const browser = browserSurface();
      expect(browser.props.trustedCatalogOrigin).toBeUndefined();
      expect(browser.props.requireFreshConnection).toBe(true);
      await browser.props.shareWebsite?.(origin);
      expect(share).toHaveBeenCalledWith({ message: origin });
      expect(stageShareReturn).not.toHaveBeenCalled();
      const [enabled, onRemove] = mockPreventRemove.mock.calls.at(-1) ?? [];
      expect(enabled).toBe(true);
      onRemove({ data: { action: { type: 'GO_BACK' } } });
      expect(navigateParent).toHaveBeenCalledWith('home');
    } finally {
      share.mockRestore();
    }
  });

  it('regular directory and manual browser routes still close inside dApps', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const { browserSurface, closeBrowser, navigateParent } = catalogRoute(true);
    browserSurface().props.onClose();
    expect(mockPreventRemove.mock.calls.at(-1)?.[0]).toBe(false);
    expect(closeBrowser).toHaveBeenCalledTimes(1);
    expect(navigateParent).not.toHaveBeenCalled();
  });

  it('requires the actual fixed FEX entry, not route flags, identical manual URLs or lookalikes', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const url = 'https://fex.fresnica.com/';
    const params = { url, fromFexShortcut: true } as const;
    const bare = catalogRoute(false, undefined, undefined, undefined, undefined, params);
    expect(bare.browserSurface().props.trustedCatalogOrigin).toBeUndefined();

    const noShortcut = catalogRoute(false, undefined, undefined, undefined, undefined, params);
    noShortcut.listingSurface.props.openInApp?.(url, true);
    expect(noShortcut.browserSurface().props.trustedCatalogOrigin).toBeUndefined();

    const manual = catalogRoute(false, undefined, undefined, undefined, undefined, { url });
    manual.listingSurface.props.openInApp?.(url);
    expect(manual.browserSurface().props.trustedCatalogOrigin).toBeUndefined();

    for (const otherUrl of ['https://fex.fresnica.com/other', 'https://fex.fresnica.com.evil.example/']) {
      const other = catalogRoute(false, undefined, undefined, undefined, undefined, { url: otherUrl });
      other.renderListing({ openFex: true }).props.openInApp?.(otherUrl, true);
      expect(other.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
    }

    const resumed = catalogRoute(false, undefined, undefined, undefined, undefined, { ...params, resumed: true });
    resumed.renderListing({ openFex: true }).props.openInApp?.(url, true, true);
    expect(resumed.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
  });

  it.each(['live', 'cache', 'removed', 'account-changed', 'different-url', 'no-click'])(
    'requires the in-memory, exact catalog proof when opening from Actions: %s', kind => {
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      const catalogLaunch = createCatalogBrowserLaunch({
        load: async () => ({ kind: 'unavailable' }),
        isTrustedLiveEntry: () => kind !== 'removed',
      });
      let selection = selectedWallet;
      const url = kind === 'different-url' ? liveEntry.websiteUrl + '/other' : liveEntry.websiteUrl;
      const route = catalogRoute(true, () => selection, undefined, undefined, undefined, { url }, catalogLaunch);
      if (kind !== 'no-click') catalogLaunch.prepare(liveEntry, () => selection, kind !== 'cache', true);
      if (kind === 'account-changed') selection = { ...selection, revision: selection.revision + 1 };
      expect(route.browserSurface().props.trustedCatalogOrigin).toBe(
        kind === 'live' ? new URL(liveEntry.websiteUrl).origin : undefined,
      );
    },
  );

  it('retires the FEX launch proof if the selected account or network revision changes', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const url = 'https://fex.fresnica.com/';
    let selected = selectedWallet;
    const route = catalogRoute(false, () => selected, undefined, undefined, undefined, { url, fromFexShortcut: true });
    route.renderListing({ openFex: true }).props.openInApp?.(url, true);
    selected = { ...selectedWallet, revision: selectedWallet.revision + 1 };
    expect(route.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
  });

  it('converts only an explicitly tapped fresh API directory row into a one-use browser proof', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const { listingSurface, browserSurface } = catalogRoute(true);
    listingSurface.props.openCatalogInApp?.(liveEntry, true);
    expect(mockNavigate).toHaveBeenCalledWith('dapp-browser', { url: liveEntry.websiteUrl });
    const browser = browserSurface();
    expect(browser.props.url).toBe(liveEntry.websiteUrl);
    expect(browser.props.trustedCatalogOrigin).toBe('https://dex.example.org');
    expect(browser.props.catalogEntry).toBe(liveEntry);
    expect(mockNavigate.mock.calls[0][1]).toEqual({ url: liveEntry.websiteUrl });
  });

  it('never auto-connects stale, unsupported, mismatched or manually opened links', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    for (const [verified, fresh] of [
      [false, true],
      [true, false],
    ] as const) {
      const route = catalogRoute(verified);
      route.listingSurface.props.openCatalogInApp?.(liveEntry, fresh);
      expect(route.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
    }
    const manual = catalogRoute(true);
    manual.listingSurface.props.openInApp?.(liveEntry.websiteUrl);
    expect(manual.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
    expect(manual.browserSurface().props.catalogEntry).toBeUndefined();

    const superseded = catalogRoute(true);
    superseded.listingSurface.props.openCatalogInApp?.(liveEntry, true);
    superseded.listingSurface.props.openInApp?.(liveEntry.websiteUrl);
    expect(superseded.browserSurface().props.trustedCatalogOrigin).toBeUndefined();

    let selected = selectedWallet;
    const changed = catalogRoute(true, () => selected);
    changed.listingSurface.props.openCatalogInApp?.(liveEntry, true);
    selected = { ...selectedWallet, revision: selectedWallet.revision + 1 };
    expect(changed.browserSurface().props.trustedCatalogOrigin).toBeUndefined();
  });
  it('keeps the iOS browser route', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(screens().map(screen => screen.props.name)).toEqual(['dapps', 'dapp-browser']);
  });
});

it('passes the current network and existing Settings connection-management action to discovery', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const onManageConnections = jest.fn();
  const { listingSurface } = catalogRoute(false, undefined, undefined, undefined, undefined, undefined, undefined,
    onManageConnections);
  expect(listingSurface.props).toMatchObject({ networkId: 'stellar-testnet', onManageConnections });
});

it('wires one shared history to directory and real browser visits without conferring curated trust', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const history = createDappRecentHistory({ read: () => [], replace: () => {} }, 'stellar-testnet');
  const { listingSurface, browserSurface } = catalogRoute(false, () => selectedWallet, history);
  expect(listingSurface.props.recentHistory).toBe(history);
  listingSurface.props.openInApp?.(liveEntry.websiteUrl);
  expect(history.getSnapshot().origins).toEqual([]);
  const browser = browserSurface();
  expect(browser.props.trustedCatalogOrigin).toBeUndefined();
  browser.props.onVisit?.(liveEntry.websiteUrl);
  expect(history.getSnapshot().origins).toEqual(['https://dex.example.org']);
});

it('opens a new browser instance with no carried consent after an account change', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const choose = jest.fn(async (_id: string) => undefined);
  const { listingSurface, browserSurface } = catalogRoute(true, () => selectedWallet, undefined, choose);
  listingSurface.props.openCatalogInApp?.(liveEntry, true);
  const original = browserSurface();
  expect(original.props.trustedCatalogOrigin).toBe('https://dex.example.org');
  await original.props.onSwitchAccount?.('wallet-B', 'https://dex.example.org');
  const restarted = browserSurface();
  expect(choose).toHaveBeenCalledWith('wallet-B');
  expect(restarted.key).not.toBe(original.key);
  expect(restarted.props).toMatchObject({
    url: 'https://dex.example.org',
    requireFreshConnection: true,
    trustedCatalogOrigin: undefined,
  });
});

it('never enters an unusable wallet browser from a public row if Classic selection is unavailable', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const { listingSurface } = catalogRoute(true, () => undefined);
  expect(listingSurface.props.openInApp).toBeUndefined();
  expect(listingSurface.props.openCatalogInApp?.(liveEntry, true)).toBe(false);
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('keeps the current browser when the network picker is dismissed and stages only a confirmed selection', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const selectNode = jest.fn(async () => undefined);
  const select = jest.fn(
    async (_request: Parameters<DappNetworkNavigation['select']>[0], action: () => Promise<void>) => action(),
  );
  const route = catalogRoute(true, () => selectedWallet, undefined, undefined, {
    settings: { selectNode } as unknown as NetworkSettings,
    navigation: { select, consume: jest.fn() },
  });
  const picker = () => {
    const child = route.browserChildren()[1];
    if (!React.isValidElement<{ onClose: () => void; onSelectNode: NetworkSettings['selectNode'] }>(child))
      throw new Error('missing-picker');
    return child.props;
  };
  route.listingSurface.props.openCatalogInApp?.(liveEntry, true);
  const original = route.browserSurface();
  original.props.onSwitchNetwork?.({ catalogId: liveEntry.id });
  picker().onClose();
  expect(route.browserChildren()).toHaveLength(1);
  expect(route.browserSurface().key).toBe(original.key);
  expect(route.closeBrowser).not.toHaveBeenCalled();
  expect(selectNode).not.toHaveBeenCalled();
  original.props.onSwitchNetwork?.({ catalogId: liveEntry.id });
  await picker().onSelectNode('stellar-mainnet', 'https://horizon.stellar.org');
  expect(select).toHaveBeenCalledWith({ catalogId: liveEntry.id, networkId: 'stellar-mainnet' }, expect.any(Function));
  expect(selectNode).toHaveBeenCalledWith('stellar-mainnet', 'https://horizon.stellar.org');
});

it.each([
  { sameNetwork: true, selectedEndpoint: true, inCatalog: true, expectsResume: true },
  { sameNetwork: true, selectedEndpoint: false, inCatalog: true, expectsResume: false },
  { sameNetwork: false, selectedEndpoint: true, inCatalog: true, expectsResume: false },
  { sameNetwork: true, selectedEndpoint: true, inCatalog: false, expectsResume: true },
])(
  'stages a browser return only if removing the node retires the current session (%o)',
  async ({ sameNetwork, selectedEndpoint, inCatalog, expectsResume }) => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const id = 'stellar-testnet';
    const endpoint = 'https://custom.example.org';
    const removeNode = jest.fn(async () => undefined);
    const select = jest.fn(
      async (_request: Parameters<DappNetworkNavigation['select']>[0], action: () => Promise<void>) => action(),
    );
    const settings = {
      removeNode,
      getSnapshot: () => ({
        preferences: {
          networkId: sameNetwork ? id : 'stellar-mainnet',
          endpoints: { [id]: selectedEndpoint ? endpoint : 'https://other.example.org' },
        },
      }),
    } as unknown as NetworkSettings;
    const route = catalogRoute(true, () => selectedWallet, undefined, undefined, {
      settings,
      navigation: { select, consume: jest.fn() },
    });
    if (inCatalog) route.listingSurface.props.openCatalogInApp?.(liveEntry, true);
    const target = inCatalog ? { catalogId: liveEntry.id } : { origin: 'https://demo.example.org' };
    route.browserSurface().props.onSwitchNetwork?.(target);
    const child = route.browserChildren()[1];
    if (!React.isValidElement<{ onRemoveNode: NetworkSettings['removeNode'] }>(child))
      throw new Error('missing-picker');
    expect(removeNode).not.toHaveBeenCalled();
    await child.props.onRemoveNode(id, endpoint);
    expect(removeNode).toHaveBeenCalledWith(id, endpoint);
    expect(select).toHaveBeenCalledTimes(expectsResume ? 1 : 0);
    if (expectsResume) {
      expect(select).toHaveBeenCalledWith({ ...target, networkId: id }, expect.any(Function));
    }
  },
);

it('opens a resumed catalog browser without consuming curated access or reusing saved consent', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  const route = catalogRoute(true, undefined, undefined, undefined, undefined, {
    url: liveEntry.websiteUrl,
    resumed: true,
  });
  route.listingSurface.props.openCatalogInApp?.(liveEntry, true, true);
  expect(mockNavigate).toHaveBeenCalledWith('dapp-browser', { url: liveEntry.websiteUrl, resumed: true });
  expect(route.browserSurface().props).toMatchObject({
    catalogEntry: liveEntry,
    requireFreshConnection: true,
    trustedCatalogOrigin: undefined,
  });
});

it('exposes explicit address paste without reading the clipboard while opening the directory', async () => {
  const listing = catalogRoute(true).listingSurface;
  expect(mockReadClipboardText).not.toHaveBeenCalled();
  await expect(listing.props.readClipboardText?.()).resolves.toBe('example.org');
  expect(mockReadClipboardText).toHaveBeenCalledTimes(1);
});
