import React from 'react';
import { ActivityIndicator, Image, StyleSheet, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppIcon } from '@ui/components/AppIcon';
import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { SelectableChip } from '@ui/components/SelectableChip';
import { defaultTheme } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { createStyles } from '../styles';
import { createDappRecentHistory } from '@capabilities/dapp-interaction/dappRecentHistory';

import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort, PublicDappDetailResult } from '@capabilities/dapp-catalog/dappPublicMedia';

jest.mock('@fresnica/ui-native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    StateView: ({ title }: { title: string }) => ReactActual.createElement('StateView', { title }),
    Field: (props: Record<string, unknown>) => ReactActual.createElement('Field', props),
    Button: (props: Record<string, unknown>) => ReactActual.createElement('Button', props),
    useUiTheme: () => ({ colors: {} }),
    Screen: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(ReactActual.Fragment, null, children),
  };
});

jest.mock('@ui/components', () => ({
  Screen: ({ children }: { children?: React.ReactNode }) => children ?? null,
  BottomSheet: 'BottomSheet',
}));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string) => key,
  }),
}));

type StateSlot = { current: unknown };
type EffectSlot = {
  effect: () => void | (() => void);
  deps: readonly unknown[];
  cleanup?: () => void;
  pending: boolean;
};

const stateSlots: StateSlot[] = [];
const refSlots: StateSlot[] = [];
let refCursor = 0;
const effectSlots: EffectSlot[] = [];
let stateCursor = 0;
let effectCursor = 0;

const react = jest.requireActual<typeof import('react')>('react');
jest.spyOn(react, 'useContext').mockReturnValue(undefined);
jest.spyOn(react, 'useCallback').mockImplementation(((callback: unknown) => callback) as typeof react.useCallback);

jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const index = stateCursor;
  stateCursor += 1;
  if (!stateSlots[index]) {
    stateSlots[index] = {
      current: typeof initial === 'function' ? (initial as () => unknown)() : initial,
    };
  }
  const slot = stateSlots[index];
  const setState = (next: unknown) => {
    slot.current = typeof next === 'function' ? (next as (value: unknown) => unknown)(slot.current) : next;
  };
  return [slot.current, setState];
}) as typeof react.useState);

jest.spyOn(react, 'useEffect').mockImplementation(((effect: () => void | (() => void), deps?: readonly unknown[]) => {
  const index = effectCursor;
  effectCursor += 1;
  const previous = effectSlots[index];
  const nextDeps = deps ?? [];
  const changed =
    previous === undefined ||
    nextDeps.length !== previous.deps.length ||
    nextDeps.some((dep, depIndex) => !Object.is(dep, previous.deps[depIndex]));
  if (changed) previous?.cleanup?.();
  effectSlots[index] = {
    effect,
    deps: nextDeps,
    pending: changed,
    cleanup: changed ? undefined : previous?.cleanup,
  };
}) as typeof react.useEffect);

jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  const index = refCursor++;
  if (!refSlots[index]) refSlots[index] = { current: initial };
  return refSlots[index];
}) as typeof react.useRef);

jest.spyOn(react, 'useMemo').mockImplementation(((factory: () => unknown) => factory()) as typeof react.useMemo);
// This light-weight tree walker executes nested function components without
// a React renderer. Read-only icon subscriptions must use the test snapshot
// without a real dispatcher or side effects.
jest
  .spyOn(react, 'useSyncExternalStore')
  .mockImplementation(((_subscribe: unknown, getSnapshot: () => unknown) =>
    getSnapshot()) as typeof react.useSyncExternalStore);

const { ListQueryHeader, ListSearchField } = require('@ui/components/ListQueryHeader') as typeof import('@ui/components/ListQueryHeader');
const { DappCatalogIcon } = require('../../../DappCatalogIcon') as typeof import('../../../DappCatalogIcon');
const { DAppsScreen: ScreenImplementation } = require('../DAppsScreen') as typeof import('../DAppsScreen');
const historyRepository = { read: jest.fn(() => [] as readonly string[]), replace: jest.fn() };
let history = createDappRecentHistory(historyRepository, 'stellar-testnet');
function DAppsScreen(props: Parameters<typeof ScreenImplementation>[0]) {
  return ScreenImplementation({ ...props, recentHistory: props.recentHistory ?? history });
}
const openExternalUrl = jest.fn(async (_url: string) => {});

const entry: DappCatalogEntry = {
  id: 'demo',
  title: 'Demo Exchange',
  description: 'A public catalog row',
  category: 'Exchange',
  websiteUrl: 'https://example.invalid',
};

function resetHarness() {
  history.close();
  historyRepository.read.mockReset().mockReturnValue([]);
  historyRepository.replace.mockReset();
  history = createDappRecentHistory(historyRepository, 'stellar-testnet');
  stateSlots.length = 0;
  refSlots.length = 0;
  effectSlots.length = 0;
}

function beginRender() {
  stateCursor = 0;
  refCursor = 0;
  effectCursor = 0;
}

async function settle() {
  for (const slot of effectSlots) {
    if (!slot.pending) continue;
    slot.pending = false;
    const cleanup = slot.effect();
    if (typeof cleanup === 'function') slot.cleanup = cleanup;
  }
  for (let step = 0; step < 20; step += 1) {
    await Promise.resolve();
  }
}

async function renderCatalog(
  catalog: DappCatalogPort,
  showInterfaceSample = false,
  active = true,
  online = true,
  focused = active,
) {
  const props = { catalog, showInterfaceSample, openExternalUrl, active, online, focused };
  beginRender();
  DAppsScreen(props);
  await settle();
  beginRender();
  return DAppsScreen(props);
}

type NodeProps = Readonly<{
  children?: React.ReactNode;
  title?: string;
  label?: string;
  value?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { selected?: boolean; busy?: boolean; disabled?: boolean };
  selected?: boolean;
  size?: string;
  appearance?: 'filter';
  autoCapitalize?: string;
  autoCorrect?: boolean;
  secureTextEntry?: boolean;
  onPress?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { y: number; height: number } } }) => void;
  onScroll?: (event: { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number } } }) => void;
  loadWhenVisible?: boolean;
  styles?: ReturnType<typeof createStyles>['listIcon'];
  entry?: DappCatalogEntry;
  refreshControl?: React.ReactElement<{ refreshing: boolean; onRefresh: () => void }>;
  onChangeText?: (value: string) => void;
  onSubmitEditing?: () => void;
  disabled?: boolean;
  visible?: boolean;
  closeLabel?: string;
  onClose?: () => void;
}>;

function walk(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (Array.isArray(node)) {
    React.Children.forEach(node, child => walk(child, callback));
    return;
  }
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  if (typeof node.type === 'function' && !(node.type.prototype && node.type.prototype instanceof React.Component)) {
    try {
      walk((node.type as (props: NodeProps) => React.ReactNode)(node.props), callback);
      return;
    } catch {
      // Host components from React Native keep their own hooks. Read their children instead.
    }
  }
  React.Children.forEach(node.props.children, child => walk(child, callback));
}

function elements(node: React.ReactNode) {
  const found: React.ReactElement<NodeProps>[] = [];
  walk(node, element => found.push(element));
  return found;
}

function openUrlSheetFrom(nodes: ReturnType<typeof elements>) {
  const launcher = nodes.find(node => node.props.accessibilityLabel === 'dapps.website.customTitle');
  expect(launcher).toBeDefined();
  launcher?.props.onPress?.();
}

afterAll(() => jest.restoreAllMocks());

describe('catalog presentation parity', () => {
  beforeEach(() => {
    resetHarness();
    openExternalUrl.mockClear();
  });

  it('uses the catalog recommendation order without promoting conflicting or duplicate entries', async () => {
    const alpha = { ...entry, id: 'a', title: 'Alpha', websiteUrl: 'https://alpha.example.org' };
    const beta = { ...entry, id: 'b', title: 'Beta', websiteUrl: 'https://beta.example.org' };
    const listing: DappCatalogPort = {
      load: async () => ({
        kind: 'ready',
        entries: [alpha, beta],
        featured: [{ ...alpha, websiteUrl: beta.websiteUrl }, beta, beta],
      }),
    };
    const nodes = elements(await renderCatalog(listing));
    const headingAt = (name: string) => nodes.findIndex(node => node.props.children === name);
    const recommended = headingAt('dapps.catalog.featured');
    const all = headingAt('dapps.catalog.allApps');
    expect(recommended).toBeGreaterThanOrEqual(0);
    expect(all).toBeGreaterThan(recommended);
    expect(
      nodes.slice(recommended, all).filter(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Beta'),
    ).toHaveLength(1);
    expect(
      nodes.slice(recommended, all).some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Alpha'),
    ).toBe(false);
  });

  it('finds a listed app using its host and catalog ID, without opening it or reloading the directory', async () => {
    const listing = { ...entry, id: 'asset-lune', websiteUrl: 'https://portal.fresnica.example.org/' };
    const another = { ...entry, id: 'other', title: 'Another App' };
    const catalog: DappCatalogPort = {
      load: jest.fn(async () => ({ kind: 'ready' as const, entries: [listing, another] })),
    };
    const initial = elements(await renderCatalog(catalog));
    const field = initial.find(node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search');
    field?.props.onChangeText?.('PORTAL  asset-lune');
    const searched = elements(await renderCatalog(catalog));
    expect(searched.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: ' + listing.title)).toBe(true);
    expect(searched.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: ' + another.title)).toBe(false);
    expect(catalog.load).toHaveBeenCalledTimes(1);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it.each([false, true])('keeps catalog list artwork transparent and initials readable (dark=%s)', dark => {
    const theme = createAppearanceTheme(dark);
    const styles = createStyles(theme);
    // The PNG contains one transparent pixel alongside an opaque purple pixel.
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGNgAII045n/AQRrAjKt4+DfAAAAAElFTkSuQmCC';
    const svg = '<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4" fill="rebeccapurple"/></svg>';
    let uri: string | undefined = png;
    const media: DappPublicMediaPort = {
      available: true,
      readCachedDetail: () => undefined,
      loadDetail: jest.fn(),
      loadIcon: jest.fn(),
      getIconState: () => ({ enabled: true, revision: 0 }),
      subscribeIcons: () => () => undefined,
      setIconsEnabled: jest.fn(),
      setIconsReadable: jest.fn(),
      readIcon: () => uri,
      close: jest.fn(),
    };
    const render = (iconStyles: React.ComponentProps<typeof DappCatalogIcon>['styles'] = styles.listIcon) => {
      beginRender();
      return DappCatalogIcon({ entry, media, styles: iconStyles });
    };

    const bitmap = render();
    expect(bitmap.type).toBe(Image);
    expect(bitmap.props.source).toEqual({ uri: png });
    expect(StyleSheet.flatten(bitmap.props.style).backgroundColor).toBe('transparent');

    uri = 'data:image/svg+xml,' + svg;
    const vector = render();
    expect(vector.type).toBe(View);
    expect(vector.props.children.type).toBe(SvgXml);
    expect(vector.props.children.props.xml).toBe(svg);
    expect(StyleSheet.flatten(vector.props.style).backgroundColor).toBe('transparent');
    expect(StyleSheet.flatten(render(styles).props.style).backgroundColor).toBe(
      theme.colors.surfaceStrong,
    );

    uri = undefined;
    const fallback = render();
    expect(fallback.props.children.props.children).toBe('DE');
    expect(StyleSheet.flatten(fallback.props.style).backgroundColor).toBe(theme.colors.surfaceMuted);
    expect(StyleSheet.flatten(fallback.props.children.props.style).color).toBe(theme.colors.textPrimary);
  });

  it('limits directory icon loading to measured visible rows and stops when unfocused', async () => {
    const alpha = { ...entry, id: 'a', title: 'Alpha' };
    const beta = { ...entry, id: 'b', title: 'Beta' };
    const listing: DappCatalogPort = {
      load: async () => ({ kind: 'ready', entries: [alpha, beta] }),
    };
    const icon = (nodes: ReturnType<typeof elements>, id: string) =>
      nodes.find(node => node.props.entry?.id === id && node.props.loadWhenVisible !== undefined);
    const render = (focused = true) => {
      beginRender();
      return elements(DAppsScreen({ catalog: listing, openExternalUrl, active: true, focused }));
    };
    const nodes = elements(await renderCatalog(listing));
    expect(icon(nodes, 'a')?.props.loadWhenVisible).toBe(false);
    expect(icon(nodes, 'a')?.props.styles).toEqual(createStyles(defaultTheme).listIcon);
    expect(icon(nodes, 'b')?.props.loadWhenVisible).toBe(false);
    const scroll = nodes.find(node => node.props.onScroll && node.props.refreshControl)!;
    scroll.props.onLayout?.({ nativeEvent: { layout: { y: 0, height: 200 } } });
    const row = (name: string) =>
      nodes.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: ' + name)!;
    row('Alpha').props.onLayout?.({ nativeEvent: { layout: { y: 100, height: 80 } } });
    row('Beta').props.onLayout?.({ nativeEvent: { layout: { y: 220, height: 80 } } });
    let after = render();
    expect(icon(after, 'a')?.props.loadWhenVisible).toBe(true);
    expect(icon(after, 'b')?.props.loadWhenVisible).toBe(false);
    after
      .find(node => node.props.onScroll && node.props.refreshControl)
      ?.props.onScroll?.({
        nativeEvent: { contentOffset: { y: 200 }, layoutMeasurement: { height: 200 } },
      });
    after = render();
    expect(icon(after, 'a')?.props.loadWhenVisible).toBe(false);
    expect(icon(after, 'b')?.props.loadWhenVisible).toBe(true);
    after = render(false);
    expect(icon(after, 'b')?.props.loadWhenVisible).toBe(false);
  });

  it('labels known Recent sites without granting them the catalog launch path', async () => {
    const named = { ...entry, websiteUrl: 'https://named.example.org/catalog' };
    history.record('https://named.example.org/private?q=secret');
    const listing: DappCatalogPort = {
      load: async () => ({ kind: 'ready', entries: [named] }),
      isTrustedLiveEntry: () => true,
    };
    const home = elements(await renderCatalog(listing));
    home.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    const recent = elements(await renderCatalog(listing));
    const row = recent.find(node => node.props.label === 'Demo Exchange · https://named.example.org');
    expect(row).toBeDefined();
    row?.props.onPress?.();
    const confirmation = elements(await renderCatalog(listing));
    expect(confirmation.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });
});

describe('dApp catalog pull to refresh', () => {
  beforeEach(resetHarness);

  it('keeps existing entries during a pull, coalesces repeated pulls, and displays fresh results', async () => {
    let resolveRefresh: ((value: Awaited<ReturnType<DappCatalogPort['load']>>) => void) | undefined;
    const load = jest
      .fn()
      .mockResolvedValueOnce({ kind: 'ready', entries: [entry] })
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveRefresh = resolve;
          }),
      );
    const catalog: DappCatalogPort = { load };
    const selectRefresh = (tree: React.ReactNode) =>
      elements(tree).find(node => node.props.refreshControl)?.props.refreshControl;
    const initial = await renderCatalog(catalog);
    const first = selectRefresh(initial);
    const selectAction = (tree: React.ReactNode) =>
      elements(tree).find(node => node.props.accessibilityLabel === 'dapps.catalog.refresh');
    expect(first?.props.refreshing).toBe(false);
    expect(elements(initial).some(node => node.type === HeaderActionButton)).toBe(true);
    const idleIcon = selectAction(initial)?.props.children as unknown as (state: { pressed: boolean }) => React.ReactElement<{ children: React.ReactNode }>;
    expect(React.Children.toArray(idleIcon({ pressed: false }).props.children)[0]).toMatchObject({
      type: AppIcon, props: { name: 'refresh', size: 20 },
    });
    expect(selectAction(initial)?.props).toMatchObject({
      accessibilityRole: 'button',
      focusable: true,
      disabled: false,
    });
    first?.props.onRefresh();
    selectAction(initial)?.props.onPress?.();
    const waiting = await renderCatalog(catalog);
    expect(selectRefresh(waiting)?.props.refreshing).toBe(true);
    expect(selectAction(waiting)?.props).toMatchObject({
      disabled: true, accessibilityState: { disabled: true, busy: true }, children: { type: ActivityIndicator },
    });
    expect(
      elements(waiting).some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange'),
    ).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    resolveRefresh?.({ kind: 'ready', entries: [{ ...entry, title: 'Updated directory entry' }] });
    const done = await renderCatalog(catalog);
    expect(selectRefresh(done)?.props.refreshing).toBe(false);
    expect(
      elements(done).some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Updated directory entry'),
    ).toBe(true);
  });

  it('provides a focusable refresh action after the initial load fails, sharing the pull guard', async () => {
    const load = jest
      .fn()
      .mockRejectedValueOnce(new Error('directory-down'))
      .mockResolvedValueOnce({
        kind: 'ready',
        entries: [entry],
      });
    const catalog = { load };
    const failed = elements(await renderCatalog(catalog));
    expect(failed.some(node => node.props.title === 'dapps.catalog.loadFailed')).toBe(true);
    const action = failed.find(node => node.props.accessibilityLabel === 'dapps.catalog.refresh');
    expect(action?.props.accessibilityRole).toBe('button');
    expect(action?.props.disabled).toBe(false);
    expect(action?.props).toMatchObject({ focusable: true });
    expect(failed.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    action?.props.onPress?.();
    failed.find(node => node.props.refreshControl)?.props.refreshControl?.props.onRefresh();
    const recovered = elements(await renderCatalog(catalog));
    expect(load).toHaveBeenCalledTimes(2);
    expect(recovered.some(node => node.props.children === entry.title)).toBe(true);
  });

  it('allows the alternative action on an empty directory and rejects retired callbacks', async () => {
    const load = jest.fn().mockResolvedValue({ kind: 'ready', entries: [] });
    const catalog = { load };
    const initial = elements(await renderCatalog(catalog));
    const refresh = initial.find(node => node.props.accessibilityLabel === 'dapps.catalog.refresh');
    expect(refresh?.props).toMatchObject({ accessibilityRole: 'button', focusable: true, disabled: false });
    expect(initial.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    refresh?.props.onPress?.();
    const updated = elements(await renderCatalog(catalog));
    expect(load).toHaveBeenCalledTimes(2);
    const old = updated.find(node => node.props.accessibilityLabel === 'dapps.catalog.refresh');
    updated.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    const recent = elements(await renderCatalog(catalog));
    expect(recent.some(node => node.props.accessibilityLabel === 'dapps.catalog.refresh')).toBe(false);
    old?.props.onPress?.();
    await renderCatalog(catalog);
    expect(load).toHaveBeenCalledTimes(2);
    resetHarness();
    const offline = elements(await renderCatalog(catalog, false, true, false));
    expect(offline.some(node => node.props.accessibilityLabel === 'dapps.catalog.refresh')).toBe(false);
    const unfocused = elements(await renderCatalog(catalog, false, true, true, false));
    expect(unfocused.some(node => node.props.accessibilityLabel === 'dapps.catalog.refresh')).toBe(false);
  });

  it('ends the spinner and retains the catalog as stale when a refresh fails', async () => {
    const load = jest
      .fn()
      .mockResolvedValueOnce({ kind: 'ready', entries: [entry] })
      .mockRejectedValueOnce(new Error('network unavailable'));
    const catalog: DappCatalogPort = { load };
    const control = (tree: React.ReactNode) =>
      elements(tree).find(node => node.props.refreshControl)?.props.refreshControl;
    control(await renderCatalog(catalog))?.props.onRefresh();
    const done = await renderCatalog(catalog);
    expect(control(done)?.props.refreshing).toBe(false);
    const nodes = elements(done);
    expect(nodes.some(node => node.props.children === 'dapps.catalog.stale')).toBe(false);
    expect(nodes.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    expect(nodes.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange')).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    load.mockResolvedValueOnce({ kind: 'ready', entries: [entry] });
    control(done)?.props.onRefresh();
    const recovered = await renderCatalog(catalog);
    expect(control(recovered)?.props.refreshing).toBe(false);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('does not expose pull to refresh on Recent or while offline', async () => {
    const load = jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] });
    const catalog: DappCatalogPort = { load };
    const initial = elements(await renderCatalog(catalog));
    initial.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    const recentNodes = elements(await renderCatalog(catalog));
    expect(recentNodes.some(node => node.props.title === 'dapps.website.recentEmpty')).toBe(true);
    expect(recentNodes.some(node => node.props.refreshControl)).toBe(false);
    resetHarness();
    const offlineNodes = elements(await renderCatalog(catalog, false, true, false));
    expect(offlineNodes.some(node => node.props.refreshControl)).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('DAppsScreen native field and catalog states', () => {
  it('uses the Tab Bar bottom inset and a compact catalog scroll ending', async () => {
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) };
    const tree = await renderCatalog(catalog);
    expect(tree.props.safeAreaEdges).toEqual(['top', 'right', 'left']);
    expect(createStyles(defaultTheme).content.paddingBottom).toBe(defaultTheme.spacing.sm);
  });

  beforeEach(() => {
    resetHarness();
  });

  it('scanned HTTPS opens only the untrusted URL confirmation, not the wallet browser', async () => {
    openExternalUrl.mockClear();
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) };
    const clearScannedUrl = jest.fn();
    const props = {
      catalog,
      showInterfaceSample: false,
      openExternalUrl,
      scannedUrl: 'https://wallet.example.org/page',
      openInApp: jest.fn(),
      clearScannedUrl,
    };
    beginRender();
    DAppsScreen(props);
    await settle();
    expect(clearScannedUrl).toHaveBeenCalledTimes(1);
    beginRender();
    const nodes = elements(DAppsScreen({ ...props, scannedUrl: undefined }));
    expect(nodes.some(node => node.props.label === 'dapps.website.confirm')).toBe(true);
    expect(nodes.some(node => node.props.children === 'https://wallet.example.org/page')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
    expect(props.openInApp).not.toHaveBeenCalled();
    nodes.find(node => node.props.label === 'dapps.website.cancel')?.props.onPress?.();
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('opens the fixed shortcut directly in the manual browser, only while active and focused', async () => {
    const openInApp = jest.fn();
    const openCatalogInApp = jest.fn();
    const clearShortcut = jest.fn();
    const props = {
      catalog: { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) },
      showInterfaceSample: false,
      openExternalUrl: jest.fn(),
      shortcutUrl: 'https://fex.fresnica.com',
      clearShortcut,
      openInApp,
      openCatalogInApp,
    };
    beginRender();
    DAppsScreen({ ...props, active: false, focused: true });
    await settle();
    expect(openInApp).not.toHaveBeenCalled();
    expect(clearShortcut).not.toHaveBeenCalled();

    beginRender();
    DAppsScreen(props);
    await settle();
    expect(openInApp).toHaveBeenCalledTimes(1);
    expect(openInApp).toHaveBeenCalledWith('https://fex.fresnica.com/', true);
    expect(clearShortcut).toHaveBeenCalledTimes(1);
    expect(openCatalogInApp).not.toHaveBeenCalled();
    expect(props.openExternalUrl).not.toHaveBeenCalled();

    // A re-render before navigation commits its parameter removal cannot reopen it.
    const nextOpener = jest.fn();
    beginRender();
    DAppsScreen({ ...props, openInApp: nextOpener });
    await settle();
    expect(nextOpener).not.toHaveBeenCalled();

    beginRender();
    const nodes = elements(DAppsScreen({ ...props, shortcutUrl: undefined }));
    expect(nodes.some(node => node.props.label === 'dapps.website.confirm')).toBe(false);
  });

  it.each([undefined, () => false])(
    'keeps website confirmation when the shortcut cannot start the manual browser (%p)',
    async openInApp => {
      const props = {
        catalog: { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) },
        showInterfaceSample: false,
        openExternalUrl: jest.fn(),
        shortcutUrl: 'https://fex.fresnica.com',
        clearShortcut: jest.fn(),
        openInApp,
      };
      beginRender();
      DAppsScreen(props);
      await settle();

      beginRender();
      const nodes = elements(DAppsScreen({ ...props, shortcutUrl: undefined }));
      expect(props.clearShortcut).toHaveBeenCalledTimes(1);
      expect(nodes.some(node => node.props.label === 'dapps.website.confirm')).toBe(true);
      expect(props.openExternalUrl).not.toHaveBeenCalled();
    },
  );

  it('shows the unconfigured catalog without a search field', async () => {
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) };
    const tree = await renderCatalog(catalog);
    const nodes = elements(tree);

    expect(nodes.some(node => node.props.title === 'dapps.catalog.unavailable')).toBe(true);
    expect(nodes.some(node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search')).toBe(
      false,
    );
    expect(nodes.some(node => node.props.label === 'dapps.website.preview')).toBe(true);
  });

  it('shows a labeled layout sample under the unconfigured catalog', async () => {
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) };
    const tree = await renderCatalog(catalog, true);
    const nodes = elements(tree);
    const field = nodes.find(node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search');
    const button = nodes.find(node => node.props.label === 'dapps.catalog.previewClear');

    expect(nodes.some(node => node.props.title === 'dapps.catalog.unavailable')).toBe(true);
    expect(nodes.some(node => node.props.children === 'dapps.catalog.previewNotice')).toBe(true);
    expect(nodes.some(node => node.props.children === 'dapps.catalog.sample.directory.title')).toBe(true);
    expect(field?.props.secureTextEntry).toBeUndefined();
    expect(button?.props.label).toBe('dapps.catalog.previewClear');
    expect(nodes.some(node => node.type === SelectableChip && node.props.appearance === 'filter')).toBe(true);

    field?.props.onChangeText?.('missing-sample');
    beginRender();
    const filtered = elements(DAppsScreen({ catalog, showInterfaceSample: true, openExternalUrl }));
    expect(filtered.some(node => node.props.title === 'dapps.catalog.noMatch')).toBe(true);
    expect(filtered.some(node => node.props.children === 'dapps.catalog.sample.directory.title')).toBe(false);

    filtered.find(node => node.props.label === 'dapps.catalog.previewClear')?.props.onPress?.();
    beginRender();
    const cleared = elements(DAppsScreen({ catalog, showInterfaceSample: true, openExternalUrl }));
    expect(
      cleared.find(node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search')?.props
        .value,
    ).toBe('');
    expect(cleared.some(node => node.props.children === 'dapps.catalog.sample.tools.title')).toBe(true);
  });

  it('keeps category filtering in dApps while rendering shared filter buttons', async () => {
    const utility = { ...entry, id: 'utility', title: 'Utility dApp', category: 'Utility' };
    const catalog: DappCatalogPort = {
      load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry, utility] }),
    };
    const initial = elements(await renderCatalog(catalog));
    const exchange = initial.find(node => node.type === SelectableChip && node.props.label === 'Exchange');
    expect(exchange?.props.appearance).toBe('filter');

    expect(exchange?.props.selected).toBe(false);
    exchange?.props.onPress?.();
    beginRender();
    const filtered = elements(DAppsScreen({ catalog, openExternalUrl }));

    expect(filtered.find(node => node.type === SelectableChip && node.props.label === 'Exchange')?.props.selected).toBe(
      true,
    );
    expect(filtered.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange')).toBe(
      true,
    );
    expect(filtered.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Utility dApp')).toBe(
      false,
    );
  });

  it('places directory search after the page switch and before categories; clearing it preserves the category', async () => {
    const utility = { ...entry, id: 'utility', title: 'Only Utility', category: 'Utility' };
    const catalog: DappCatalogPort = {
      load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry, utility] }),
    };
    const initial = elements(await renderCatalog(catalog));
    const recentIndex = initial.findIndex(node => node.props.label === 'dapps.catalog.recent');
    const controlsIndex = initial.findIndex(node => node.type === ListQueryHeader);
    const searchIndex = initial.findIndex(node => node.type === ListSearchField);
    const exchangeIndex = initial.findIndex(node => node.type === SelectableChip && node.props.label === 'Exchange');
    expect(recentIndex).toBeGreaterThanOrEqual(0);
    expect(controlsIndex).toBeGreaterThan(recentIndex);
    expect(searchIndex).toBeGreaterThan(controlsIndex);
    expect(exchangeIndex).toBeGreaterThan(searchIndex);

    initial[exchangeIndex].props.onPress?.();
    initial[searchIndex].props.onChangeText?.('Only Utility');
    beginRender();
    const empty = elements(DAppsScreen({ catalog, openExternalUrl }));
    expect(empty.some(node => node.props.title === 'dapps.catalog.noMatch')).toBe(true);
    const clear = empty.find(node => node.props.accessibilityLabel === 'common.clearSearch');
    expect(clear).toBeDefined();
    clear!.props.onPress!();

    beginRender();
    const restored = elements(DAppsScreen({ catalog, openExternalUrl }));
    expect(restored.find(node => node.type === SelectableChip && node.props.label === 'Exchange')?.props.selected).toBe(true);
    expect(restored.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange')).toBe(true);
    expect(restored.some(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Only Utility')).toBe(false);
    expect(catalog.load).toHaveBeenCalledTimes(1);
  });

  it('keeps search as a public text field and reports no match', async () => {
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] }) };
    const tree = await renderCatalog(catalog);
    const field = elements(tree).find(
      node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search',
    );

    expect(field?.props.accessibilityLabel).toBe('dapps.catalog.search');
    expect(field?.props.autoCapitalize).toBe('none');
    expect(field?.props.autoCorrect).toBe(false);
    expect(field?.props.secureTextEntry).toBeUndefined();

    field?.props.onChangeText?.('missing-catalog-row');
    beginRender();
    const searched = DAppsScreen({ catalog, openExternalUrl });
    const searchedNodes = elements(searched);
    const searchedField = searchedNodes.find(
      node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search',
    );

    expect(searchedField?.props.value).toBe('missing-catalog-row');
    expect(searchedNodes.some(node => node.props.title === 'dapps.catalog.noMatch')).toBe(true);
  });

  it('shows fallback rows without a status banner or Retry button and permits pull to refresh', async () => {
    const catalog: DappCatalogPort = {
      load: jest.fn().mockResolvedValue({ kind: 'ready', stale: true, entries: [entry] }),
    };
    const nodes = elements(await renderCatalog(catalog));
    expect(nodes.some(node => node.props.children === 'dapps.catalog.stale')).toBe(false);
    expect(nodes.some(node => node.props.children === 'dapps.catalog.cached')).toBe(false);
    expect(nodes.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    expect(nodes.some(node => node.props.refreshControl)).toBe(true);
    expect(nodes.some(node => node.props.children === 'Demo Exchange')).toBe(true);
  });

  it.each([true, false])('reuses recent %s directory content without network on opening and refocusing, but refresh forces load', async hasRows => {
    const fresh = { kind: 'ready' as const, entries: hasRows ? [entry] : [] };
    const load = jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] });
    const readReusable = jest.fn(() => fresh);
    const catalog = { load, readReusable };
    const checkContent = (tree: React.ReactNode) => {
      const nodes = elements(tree);
      if (hasRows) expect(nodes.some(node => node.props.children === entry.title)).toBe(true);
      else expect(nodes.some(node => node.props.title === 'dapps.catalog.empty')).toBe(true);
      return nodes;
    };
    checkContent(await renderCatalog(catalog));
    await renderCatalog(catalog, false, false);
    const nodes = checkContent(await renderCatalog(catalog));
    expect(load).not.toHaveBeenCalled();
    expect(readReusable).toHaveBeenCalledTimes(2);
    nodes.find(node => node.props.refreshControl)?.props.refreshControl?.props.onRefresh();
    const refreshed = elements(await renderCatalog(catalog));
    expect(load).toHaveBeenCalledTimes(1);
    expect(refreshed.some(node => node.props.children === entry.title)).toBe(true);
    await renderCatalog(catalog, false, false);
    await renderCatalog(catalog);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shows an old display-only row while revalidating and never flashes old network rows on catalog swap', async () => {
    const old = { kind: 'ready' as const, entries: [entry], stale: true };
    let finish: (value: typeof old) => void = () => undefined;
    const load = jest.fn(() => new Promise<typeof old>(resolve => { finish = resolve; }));
    const catalog = { load, readReusable: () => undefined, readCached: () => old };
    const openCatalogInApp = jest.fn();
    const props = { catalog, openExternalUrl, openCatalogInApp };
    beginRender();
    DAppsScreen(props);
    await settle();
    beginRender();
    const prior = elements(DAppsScreen(props));
    const row = prior.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange');
    expect(row).toBeDefined();
    row?.props.onPress?.();
    expect(openCatalogInApp).toHaveBeenCalledWith(entry, false);
    const other = { load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [] }) };
    beginRender();
    const replacement = elements(DAppsScreen({ ...props, catalog: other }));
    expect(replacement.some(node => node.props.children === entry.title)).toBe(false);
    finish(old);
    await settle();
    beginRender();
    const latest = elements(DAppsScreen({ ...props, catalog: other }));
    expect(latest.some(node => node.props.children === entry.title)).toBe(false);
    expect(latest.some(node => node.props.title === 'dapps.catalog.empty')).toBe(true);
  });

  it('shows persisted public catalog on offline startup, without starting a network request', async () => {
    const load = jest.fn();
    const readCached = jest.fn(() => ({ kind: 'ready' as const, stale: true as const, entries: [entry] }));
    const catalog: DappCatalogPort = { load, readCached };
    const nodes = elements(await renderCatalog(catalog, false, true, false));
    expect(readCached).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
    expect(nodes.some(node => node.props.children === 'dapps.catalog.cached')).toBe(false);
    expect(nodes.some(node => node.props.children === 'Demo Exchange')).toBe(true);
    expect(nodes.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    expect(nodes.some(node => node.props.refreshControl)).toBe(false);
  });

  it('never shows the previous catalog after a source change while offline', async () => {
    const original: DappCatalogPort = {
      load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] }),
    };
    const first = elements(await renderCatalog(original));
    expect(first.some(node => node.props.children === 'Demo Exchange')).toBe(true);
    const other: DappCatalogPort = {
      load: jest.fn(),
      readCached: jest.fn(() => ({ kind: 'unavailable' as const })),
    };
    const second = elements(await renderCatalog(other, false, true, false));
    expect(second.some(node => node.props.children === 'Demo Exchange')).toBe(false);
    expect(second.some(node => node.props.title === 'dapps.catalog.offline')).toBe(true);
    expect(other.load).not.toHaveBeenCalled();
  });

  it.each(['error', 'empty'] as const)('pulls to refresh an initial %s catalog', async initial => {
    const load = jest.fn();
    if (initial === 'error') load.mockRejectedValueOnce(new Error('catalog-down'));
    else load.mockResolvedValueOnce({ kind: 'ready', entries: [] });
    load.mockResolvedValueOnce({ kind: 'ready', entries: [entry] });
    const catalog = { load };
    const nodes = elements(await renderCatalog(catalog));
    const title = initial === 'error' ? 'dapps.catalog.loadFailed' : 'dapps.catalog.empty';
    expect(nodes.some(node => node.props.title === title)).toBe(true);
    expect(nodes.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    const control = nodes.find(node => node.props.refreshControl)?.props.refreshControl;
    expect(control?.props.refreshing).toBe(false);
    control?.props.onRefresh();

    const retried = elements(await renderCatalog(catalog));
    expect(load).toHaveBeenCalledTimes(2);
    expect(retried.some(node => node.props.title === title)).toBe(false);
    expect(retried.some(node => node.props.children === 'Demo Exchange')).toBe(true);
    expect(retried.find(node => node.props.refreshControl)?.props.refreshControl?.props.refreshing).toBe(false);
  });

  it.each([false, true])(
    'opens a stale=%s directory row directly without querying detail or showing a risk sheet',
    async stale => {
      const openCatalogInApp = jest.fn();
      const loadDetail = jest.fn().mockRejectedValue(new Error('detail-unavailable'));
      const catalog: DappCatalogPort = {
        load: jest.fn(async () => ({ kind: 'ready' as const, entries: [entry], stale })),
        publicMedia: {
          available: true,
          getIconState: () => ({ enabled: false, revision: 0 }),
          subscribeIcons: () => () => {},
          setIconsEnabled: jest.fn(),
          setIconsReadable: jest.fn(),
          readIcon: jest.fn(),
          loadIcon: jest.fn(),
          readCachedDetail: jest.fn(),
          loadDetail,
          close: jest.fn(),
        },
        isTrustedLiveEntry: () => !stale,
      };
      await renderCatalog(catalog);
      beginRender();
      const tree = elements(DAppsScreen({ catalog, openExternalUrl, openCatalogInApp }));
      const launch = tree.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange');
      expect(launch?.props.accessibilityRole).toBe('button');
      launch?.props.onPress?.();
      launch?.props.onPress?.();
      beginRender();
      const after = elements(DAppsScreen({ catalog, openExternalUrl, openCatalogInApp }));
      expect(openCatalogInApp).toHaveBeenCalledTimes(1);
      expect(openCatalogInApp).toHaveBeenCalledWith(entry, !stale);
      expect(loadDetail).not.toHaveBeenCalled();
      expect(after.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(false);
      expect(openExternalUrl).not.toHaveBeenCalled();
    },
  );

  it('blocks an old row after switching the directory provider', async () => {
    const openCatalogInApp = jest.fn();
    const one: DappCatalogPort = { load: async () => ({ kind: 'ready', entries: [entry] }) };
    const two: DappCatalogPort = { load: async () => ({ kind: 'ready', entries: [] }) };
    await renderCatalog(one);
    beginRender();
    const tree = elements(DAppsScreen({ catalog: one, openExternalUrl, openCatalogInApp }));
    const old = tree.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange');
    await renderCatalog(two);
    old?.props.onPress?.();
    expect(openCatalogInApp).not.toHaveBeenCalled();
  });

  it('keeps system browser confirmation when the embedded browser is unavailable', async () => {
    const publicEntry = { ...entry, websiteUrl: 'https://dex.example.org/app' };
    const catalog: DappCatalogPort = {
      load: jest.fn(async () => ({ kind: 'ready' as const, entries: [publicEntry] })),
    };
    const nodes = elements(await renderCatalog(catalog));
    nodes.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange')?.props.onPress?.();
    beginRender();
    const reviewed = elements(DAppsScreen({ catalog, openExternalUrl }));
    expect(reviewed.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('leaves the catalog search behind when Recent is selected', async () => {
    const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] }) };
    const tree = await renderCatalog(catalog);
    const recent = elements(tree).filter(node => node.props.accessibilityState?.selected !== undefined)[1];

    recent?.props.onPress?.();
    beginRender();
    const recentTree = DAppsScreen({ catalog, openExternalUrl });
    const nodes = elements(recentTree);

    expect(nodes.some(node => node.props.title === 'dapps.website.recentEmpty')).toBe(true);
    expect(nodes.some(node => node.type === TextInput && node.props.accessibilityLabel === 'dapps.catalog.search')).toBe(
      false,
    );
  });
});

describe('S15 untrusted URL risk confirmation and shared Recent', () => {
  beforeEach(() => {
    resetHarness();
    openExternalUrl.mockReset().mockResolvedValue(undefined);
  });

  const catalog: DappCatalogPort = { load: jest.fn().mockResolvedValue({ kind: 'unavailable' }) };
  function websiteNodes() {
    beginRender();
    return elements(DAppsScreen({ catalog, openExternalUrl, showInterfaceSample: false }));
  }

  it('opens the URL input in a sheet and dismisses without navigating', async () => {
    const initial = elements(await renderCatalog(catalog));
    const launch = initial.find(node => node.props.accessibilityLabel === 'dapps.website.customTitle');
    expect(launch).toBeDefined();
    launch?.props.onPress?.();
    let nodes = websiteNodes();
    expect(nodes.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(true);
    nodes
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org');
    nodes = websiteNodes();
    nodes.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.onClose?.();
    nodes = websiteNodes();
    expect(nodes.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('swaps the editor for explicit risk review inside the same visible bottom sheet', async () => {
    await renderCatalog(catalog);
    openUrlSheetFrom(websiteNodes());
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org/path');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    const nodes = websiteNodes();
    const sheet = nodes.find(node => node.props.closeLabel === 'dapps.website.cancel');
    expect(sheet?.props.visible).toBe(true);
    const content = elements(sheet?.props.children);
    expect(content.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
    expect(content.some(node => node.props.children === 'https://example.org/path')).toBe(true);
    expect(content.some(node => node.props.accessibilityLabel === 'dapps.website.input')).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('dismisses risk review through the shared sheet and retires its queued actions', async () => {
    await renderCatalog(catalog);
    const openInApp = jest.fn(() => true);
    const nodes = () => {
      beginRender();
      return elements(DAppsScreen({ catalog, openExternalUrl, openInApp, showInterfaceSample: false }));
    };
    const preview = (url: string) => {
      openUrlSheetFrom(nodes());
      nodes()
        .find(node => node.props.accessibilityLabel === 'dapps.website.input')
        ?.props.onChangeText?.(url);
      nodes()
        .find(node => node.props.label === 'dapps.website.preview')
        ?.props.onPress?.();
      return nodes().find(node => node.props.closeLabel === 'dapps.website.cancel');
    };
    const first = preview('https://first.example.org/path');
    const oldContent = elements(first?.props.children);
    first?.props.onClose?.();
    expect(nodes().find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(false);
    const next = preview('https://second.example.org/path');
    first?.props.onClose?.();
    oldContent.find(node => node.props.label === 'dapps.website.confirm')?.props.onPress?.();
    oldContent.find(node => node.props.label === 'dapps.website.openInApp')?.props.onPress?.();
    expect(openExternalUrl).not.toHaveBeenCalled();
    expect(openInApp).not.toHaveBeenCalled();
    expect(nodes().find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(true);
    elements(next?.props.children)
      .find(node => node.props.label === 'dapps.website.openInApp')
      ?.props.onPress?.();
    expect(openInApp).toHaveBeenCalledWith('https://second.example.org/path');
  });

  it('ignores a queued keyboard Go callback after the URL sheet is cancelled', async () => {
    await renderCatalog(catalog);
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.customTitle')
      ?.props.onPress?.();
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org/path');

    const pending = websiteNodes();
    const lateGo = pending.find(node => node.props.accessibilityLabel === 'dapps.website.input')?.props.onSubmitEditing;
    expect(lateGo).toBeDefined();
    pending.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.onClose?.();
    lateGo?.();

    const after = websiteNodes();
    expect(after.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(false);
    expect(after.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('rejects stale Go from a closed sheet even after another sheet is opened', async () => {
    await renderCatalog(catalog);
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.customTitle')
      ?.props.onPress?.();
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://old.example/path');

    const pending = websiteNodes();
    const lateGo = pending.find(node => node.props.accessibilityLabel === 'dapps.website.input')?.props.onSubmitEditing;
    const lateText = pending.find(node => node.props.accessibilityLabel === 'dapps.website.input')?.props.onChangeText;
    pending.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.onClose?.();

    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.customTitle')
      ?.props.onPress?.();
    lateGo?.();
    lateText?.('https://old.example/stale');

    const after = websiteNodes();
    expect(after.find(node => node.props.closeLabel === 'dapps.website.cancel')?.props.visible).toBe(true);
    expect(after.find(node => node.props.accessibilityLabel === 'dapps.website.input')?.props.value).toBe('');
    expect(after.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();

    after
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://new.example/path');
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onSubmitEditing?.();
    const reviewed = websiteNodes();
    expect(reviewed.some(node => node.props.children === 'https://new.example')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('never opens user URL on typing or preview, and Cancel discards the proposed origin', async () => {
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    const input = websiteNodes().find(
      node => node.type === 'Field' && node.props.accessibilityLabel === 'dapps.website.input',
    );
    input?.props.onChangeText?.('https://EXAMPLE.org/asset?a=1');
    let nodes = websiteNodes();
    expect(openExternalUrl).not.toHaveBeenCalled();
    nodes.find(node => node.props.label === 'dapps.website.preview')?.props.onPress?.();
    nodes = websiteNodes();
    expect(nodes.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
    expect(nodes.some(node => node.props.children === 'https://example.org')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
    nodes
      .filter(node => node.props.label === 'dapps.website.cancel')
      .slice(-1)[0]
      ?.props.onPress?.();
    nodes = websiteNodes();
    expect(nodes.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('explains the Android fail-closed policy while retaining the consented device-browser option', async () => {
    const first = elements(await renderCatalog(catalog));
    openUrlSheetFrom(first);
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org/');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    beginRender();
    const nodes = elements(
      DAppsScreen({ catalog, openExternalUrl, inAppUnavailable: true, showInterfaceSample: false }),
    );
    expect(nodes.some(node => node.props.children === 'dapps.browser.androidUnavailable')).toBe(true);
    expect(nodes.some(node => node.props.label === 'dapps.website.openInApp')).toBe(false);
    const external = nodes.find(node => node.props.label === 'dapps.website.confirm');
    expect(external).toBeDefined();
    external?.props.onPress?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(openExternalUrl).toHaveBeenCalledWith('https://example.org/');
  });

  it('fails closed for non-HTTPS input without creating a browser route', async () => {
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    const input = websiteNodes().find(
      node => node.type === 'Field' && node.props.accessibilityLabel === 'dapps.website.input',
    );
    input?.props.onChangeText?.('java' + 'script:alert(1)');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    const nodes = websiteNodes();
    expect(nodes.some(node => node.props.children === 'dapps.website.invalid')).toBe(true);
    expect(nodes.some(node => node.props.label === 'dapps.website.confirm')).toBe(false);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('handles external browser failure, retains consent review and blocks double-open', async () => {
    openExternalUrl.mockRejectedValueOnce(new Error('os-browser-unavailable')).mockResolvedValueOnce(undefined);
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    websiteNodes()
      .find(node => node.type === 'Field' && node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org/path');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    const proposal = websiteNodes();
    const confirm = proposal.find(node => node.props.label === 'dapps.website.confirm');
    confirm?.props.onPress?.();
    confirm?.props.onPress?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
    expect(websiteNodes().some(node => node.props.children === 'dapps.website.failed')).toBe(true);
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.confirm')
      ?.props.onPress?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(openExternalUrl).toHaveBeenCalledTimes(2);
    const home = websiteNodes();
    home.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    expect(websiteNodes().some(node => node.props.label === 'https://example.org')).toBe(true);
  });

  it('keeps a successful browser open successful when Recent cannot save, with retry feedback', async () => {
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org/path?private=x');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    historyRepository.replace.mockImplementationOnce(() => {
      throw new Error('disk-full');
    });
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.confirm')
      ?.props.onPress?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
    expect(history.getSnapshot().origins).toEqual([]);
    expect(websiteNodes().some(node => node.props.children === 'dapps.website.failed')).toBe(false);
    expect(websiteNodes().some(node => node.props.children === 'dapps.website.recentUnavailable')).toBe(true);
    websiteNodes()
      .filter(node => node.props.accessibilityState?.selected !== undefined)[1]
      ?.props.onPress?.();
    websiteNodes()
      .find(node => node.props.label === 'dapps.catalog.retry')
      ?.props.onPress?.();
    expect(history.getSnapshot().unavailable).toBe(false);
  });

  it('shows shared history offline and reopens only after explicit confirmation', async () => {
    history.record('https://visited.example.org/path?token=private');
    const initial = elements(await renderCatalog(catalog, false, true, false));
    initial.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    const recent = websiteNodes();
    recent.find(node => node.props.label === 'https://visited.example.org')?.props.onPress?.();
    expect(openExternalUrl).not.toHaveBeenCalled();
    expect(websiteNodes().some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
    expect(history.getSnapshot().origins).toEqual(['https://visited.example.org']);
  });

  it('deletes one offline without opening it, and clears the rest only after confirmation', async () => {
    history.record('https://first.example.org');
    history.record('https://second.example.org');
    const initial = elements(await renderCatalog(catalog, false, true, false));
    initial.filter(node => node.props.accessibilityState?.selected !== undefined)[1]?.props.onPress?.();
    websiteNodes()
      .find(node => node.props.accessibilityLabel === 'dapps.website.recentRemoveLabel')
      ?.props.onPress?.();
    expect(history.getSnapshot().origins).toEqual(['https://first.example.org']);
    const tap = (label: string) => {
      const button = websiteNodes().find(node => node.props.label === label);
      expect(button).toBeDefined();
      button?.props.onPress?.();
    };
    tap('dapps.website.recentClear');
    expect(history.getSnapshot().origins).toEqual(['https://first.example.org']);
    const stale = websiteNodes().find(node => node.props.label === 'dapps.website.recentClearConfirm');
    tap('dapps.website.recentClearCancel');
    stale?.props.onPress?.();
    expect(history.getSnapshot().origins).toEqual(['https://first.example.org']);
    tap('dapps.website.recentClear');
    tap('dapps.website.recentClearConfirm');
    expect(history.getSnapshot().origins).toEqual([]);
    expect(websiteNodes().some(node => node.props.title === 'dapps.website.recentEmpty')).toBe(true);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('hands only canonical origin to Recent after a pathless query opens on React Native', async () => {
    const originalURL = global.URL;
    global.URL = jest.requireActual<{ URL: typeof URL }>('react-native/Libraries/Blob/URL').URL;
    const record = jest.spyOn(history, 'record');
    try {
      const url = 'https://example.org?session=private';
      const initial = elements(await renderCatalog(catalog));
      openUrlSheetFrom(initial);
      websiteNodes()
        .find(node => node.props.accessibilityLabel === 'dapps.website.input')
        ?.props.onChangeText?.(url);
      websiteNodes()
        .find(node => node.props.label === 'dapps.website.preview')
        ?.props.onPress?.();
      expect(record).not.toHaveBeenCalled();
      websiteNodes()
        .find(node => node.props.label === 'dapps.website.confirm')
        ?.props.onPress?.();
      await Promise.resolve();
      await Promise.resolve();
      expect(openExternalUrl).toHaveBeenCalledWith(url);
      expect(record).toHaveBeenCalledWith('https://example.org');
      expect(history.getSnapshot().origins).toEqual(['https://example.org']);
      websiteNodes()
        .filter(node => node.props.accessibilityState?.selected !== undefined)[1]
        ?.props.onPress?.();
      const recent = websiteNodes();
      expect(JSON.stringify(recent)).not.toContain('private');
      recent.find(node => node.props.label === 'https://example.org')?.props.onPress?.();
      websiteNodes()
        .find(node => node.props.label === 'dapps.website.confirm')
        ?.props.onPress?.();
      await Promise.resolve();
      await Promise.resolve();
      expect(openExternalUrl.mock.lastCall?.[0]).toBe('https://example.org/');
    } finally {
      record.mockRestore();
      global.URL = originalURL;
    }
  });

  it('opens only after explicit approval and records only the origin in shared Recent', async () => {
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    websiteNodes()
      .find(node => node.type === 'Field' && node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('example.org/path');
    websiteNodes()
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    const proposal = websiteNodes();
    const confirm = proposal.find(node => node.props.label === 'dapps.website.confirm');
    expect(confirm).toBeDefined();
    confirm?.props.onPress?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
    expect(openExternalUrl).toHaveBeenCalledWith('https://example.org/path');
    const home = websiteNodes();
    const recent = home.filter(node => node.props.accessibilityState?.selected !== undefined)[1];
    recent?.props.onPress?.();
    const nodes = websiteNodes();
    expect(nodes.some(node => node.props.label === 'https://example.org')).toBe(true);
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
  });
});

describe('catalog and browser lifecycle', () => {
  beforeEach(() => {
    resetHarness();
    openExternalUrl.mockClear();
  });
  it.each(['ready', 'unavailable'] as const)(
    'shows offline on first entry and recovers to %s when online',
    async kind => {
      let resolve!: (value: Awaited<ReturnType<DappCatalogPort['load']>>) => void;
      const load = jest.fn(
        () =>
          new Promise<Awaited<ReturnType<DappCatalogPort['load']>>>(done => {
            resolve = done;
          }),
      );
      const catalog = { load };
      const offline = elements(await renderCatalog(catalog, true, true, false));
      expect(offline.some(node => node.props.title === 'dapps.catalog.offline')).toBe(true);
      expect(offline.some(node => node.props.accessibilityLabel === 'dapps.catalog.loading')).toBe(false);
      expect(load).not.toHaveBeenCalled();
      const loading = elements(await renderCatalog(catalog, true, true, true));
      expect(load).toHaveBeenCalledTimes(1);
      expect(loading.find(node => node.type === ListLoadingPlaceholder)?.props.title).toBe('dapps.catalog.loading');
      expect(loading.some(node => node.props.accessibilityLabel === 'dapps.catalog.loading')).toBe(true);
      resolve(kind === 'ready' ? { kind, entries: [entry] } : { kind });
      await settle();
      const recovered = elements(await renderCatalog(catalog, true, true, true));
      expect(recovered.some(node => node.props.title === 'dapps.catalog.offline')).toBe(false);
      expect(recovered.some(node => node.type === ListLoadingPlaceholder)).toBe(false);
      expect(
        recovered.some(node =>
          kind === 'ready' ? node.props.children === entry.title : node.props.title === 'dapps.catalog.unavailable',
        ),
      ).toBe(true);
      expect(load).toHaveBeenCalledTimes(1);
    },
  );
  it('gates loads on activity/connectivity, retains data on failed refresh and retries after recovery', async () => {
    const load = jest.fn().mockResolvedValue({ kind: 'ready', entries: [entry] });
    const catalog = { load };
    await renderCatalog(catalog, false, false);
    expect(load).not.toHaveBeenCalled();
    await renderCatalog(catalog);
    expect(load).toHaveBeenCalledTimes(1);
    await renderCatalog(catalog, false, true, false);
    expect(load).toHaveBeenCalledTimes(1);
    load.mockRejectedValueOnce(new Error('offline'));
    const stale = elements(await renderCatalog(catalog));
    expect(stale.some(node => node.props.children === entry.title)).toBe(true);
    expect(stale.some(node => node.props.children === 'dapps.catalog.stale')).toBe(false);
    expect(stale.some(node => node.props.label === 'dapps.catalog.retry')).toBe(false);
    stale.find(node => node.props.refreshControl)?.props.refreshControl?.props.onRefresh();
    const fresh = elements(await renderCatalog(catalog));
    expect(fresh.some(node => node.props.children === entry.title)).toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
  });
  it('drops an old catalog completion after leaving and starts a new activation read', async () => {
    let resolve!: (value: { kind: 'ready'; entries: readonly DappCatalogEntry[] }) => void;
    const load = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise(done => {
            resolve = done;
          }),
      )
      .mockResolvedValue({ kind: 'ready', entries: [] });
    const catalog = { load };
    await renderCatalog(catalog);
    await renderCatalog(catalog, false, false);
    resolve({ kind: 'ready', entries: [entry] });
    await settle();
    const resumed = elements(await renderCatalog(catalog));
    expect(resumed.some(node => node.props.children === entry.title)).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('clears a website proposal on leaving and blocks its queued confirmation callback', async () => {
    const catalog = { load: async () => ({ kind: 'unavailable' as const }) };
    const initial = elements(await renderCatalog(catalog));
    openUrlSheetFrom(initial);
    elements(await renderCatalog(catalog))
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org');
    elements(await renderCatalog(catalog))
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    const confirm = elements(await renderCatalog(catalog)).find(node => node.props.label === 'dapps.website.confirm');
    expect(confirm).toBeDefined();
    await renderCatalog(catalog, false, false);
    confirm?.props.onPress?.();
    expect(openExternalUrl).not.toHaveBeenCalled();
    const resumed = elements(await renderCatalog(catalog));
    expect(resumed.some(node => node.props.label === 'dapps.website.confirm')).toBe(false);
    confirm?.props.onPress?.();
    expect(openExternalUrl).not.toHaveBeenCalled();
  });
  it('does not retain a different catalog provider snapshot after replacement fails', async () => {
    await renderCatalog({ load: async () => ({ kind: 'ready', entries: [entry] }) });
    const replacement = { load: jest.fn().mockRejectedValue(new Error('new provider failed')) };
    const nodes = elements(await renderCatalog(replacement));
    expect(nodes.some(node => node.props.children === entry.title)).toBe(false);
    expect(nodes.some(node => node.props.title === 'dapps.catalog.loadFailed')).toBe(true);
  });
  it('ignores a browser handoff completion after the screen leaves', async () => {
    let opened!: () => void;
    openExternalUrl.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          opened = resolve;
        }),
    );
    const catalog = { load: async () => ({ kind: 'unavailable' as const }) };
    const nodes = elements(await renderCatalog(catalog));
    openUrlSheetFrom(nodes);
    elements(await renderCatalog(catalog))
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org');
    elements(await renderCatalog(catalog))
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    elements(await renderCatalog(catalog))
      .find(node => node.props.label === 'dapps.website.confirm')
      ?.props.onPress?.();
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
    await renderCatalog(catalog, false, false);
    opened();
    await settle();
    elements(await renderCatalog(catalog))
      .filter(node => node.props.accessibilityState?.selected !== undefined)[1]
      ?.props.onPress?.();
    const recent = elements(await renderCatalog(catalog));
    expect(recent.some(node => node.props.label === 'https://example.org')).toBe(false);
  });
  it('records a confirmed OS browser handoff across backgrounding while the same route stays focused', async () => {
    let opened!: () => void;
    openExternalUrl.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          opened = resolve;
        }),
    );
    const catalog = { load: async () => ({ kind: 'unavailable' as const }) };
    openUrlSheetFrom(elements(await renderCatalog(catalog)));
    elements(await renderCatalog(catalog))
      .find(node => node.props.accessibilityLabel === 'dapps.website.input')
      ?.props.onChangeText?.('https://example.org');
    elements(await renderCatalog(catalog))
      .find(node => node.props.label === 'dapps.website.preview')
      ?.props.onPress?.();
    elements(await renderCatalog(catalog))
      .find(node => node.props.label === 'dapps.website.confirm')
      ?.props.onPress?.();
    await renderCatalog(catalog, false, false, true, true);
    opened();
    await settle();
    elements(await renderCatalog(catalog))
      .filter(node => node.props.accessibilityState?.selected !== undefined)[1]
      ?.props.onPress?.();
    expect(elements(await renderCatalog(catalog)).some(node => node.props.label === 'https://example.org')).toBe(true);
  });
});

it.each(['destination', 'missing', 'stale'] as const)(
  'resumes by app ID using only the new catalog (%s)',
  async mode => {
    resetHarness();
    const destination = { ...entry, websiteUrl: 'https://testnet.example.org/new-path' };
    const openCatalogInApp = jest.fn();
    const handled = jest.fn();
    const catalog: DappCatalogPort = {
      readReusable: jest.fn(() => ({ kind: 'ready', entries: [entry], stale: true })),
      load: jest.fn(async () => ({ kind: 'ready' as const, entries: mode === 'missing' ? [] : [destination], stale: mode === 'stale' })),
    };
    const props = { catalog, openExternalUrl, openCatalogInApp, resumeCatalogId: entry.id, onResumeHandled: handled };
    beginRender();
    DAppsScreen(props);
    await settle();
    beginRender();
    DAppsScreen(props);
    await settle();
    beginRender();
    const tree = DAppsScreen(props);
    await settle();
    expect(handled).toHaveBeenCalledTimes(1);
    expect(catalog.readReusable).not.toHaveBeenCalled();
    expect(catalog.load).toHaveBeenCalledTimes(1);
    if (mode === 'destination') expect(openCatalogInApp.mock.calls).toEqual([[destination, true, true]]);
    else {
      expect(openCatalogInApp).not.toHaveBeenCalled();
      const notice = mode === 'missing' ? 'dapps.browser.resumeNotListed' : 'dapps.browser.resumeUnavailable';
      let shown = false;
      walk(tree, element => {
        if (element.props.children === notice) shown = true;
      });
      expect(shown).toBe(true);
    }
  },
);

it('uses the explicit system browser handoff when a directory row cannot start an embedded wallet session', async () => {
  resetHarness();
  openExternalUrl.mockClear();
  const publicEntry = { ...entry, websiteUrl: 'https://demo.example.org/app' };
  const catalog: DappCatalogPort = { load: async () => ({ kind: 'ready', entries: [publicEntry] }) };
  const openCatalogInApp = jest.fn(() => false);
  const props = { catalog, openExternalUrl, openCatalogInApp };
  await renderCatalog(catalog);
  beginRender();
  const before = elements(DAppsScreen(props));
  before.find(node => node.props.accessibilityLabel === 'dapps.website.openInApp: Demo Exchange')?.props.onPress?.();
  beginRender();
  const after = elements(DAppsScreen(props));
  expect(openCatalogInApp).toHaveBeenCalledWith(publicEntry, true);
  expect(after.some(node => node.props.children === 'dapps.website.unreviewed')).toBe(true);
  expect(openExternalUrl).not.toHaveBeenCalled();
  after.find(node => node.props.label === 'dapps.website.confirm')?.props.onPress?.();
  await settle();
  expect(openExternalUrl).toHaveBeenCalledWith(publicEntry.websiteUrl);
});

it('keeps cached browser details visible and coalesces refresh presses in the detail sheet', async () => {
  resetHarness();
  const { DappDetailSheet } = require('../../../DappDetailSheet') as typeof import('../../../DappDetailSheet');
  const cached: PublicDappDetailResult = {
    detail: { ...entry, longDescription: 'Cached details', developerName: 'Demo' },
    fromCache: true,
    stale: true,
    refreshFailed: false,
  };
  const updated: PublicDappDetailResult = {
    ...cached,
    detail: { ...cached.detail, longDescription: 'Updated details' },
    fromCache: false,
    stale: false,
  };
  let finish: ((result: PublicDappDetailResult) => void) | undefined;
  const loadDetail = jest
    .fn<ReturnType<DappPublicMediaPort['loadDetail']>, Parameters<DappPublicMediaPort['loadDetail']>>()
    .mockResolvedValueOnce(cached)
    .mockImplementationOnce(
      () => new Promise(resolve => {
        finish = resolve;
      }),
    );
  const media: DappPublicMediaPort = {
    available: true,
    readCachedDetail: () => cached,
    loadDetail,
    getIconState: () => ({ enabled: false, revision: 0 }),
    subscribeIcons: () => () => undefined,
    setIconsEnabled: jest.fn(),
    setIconsReadable: jest.fn(),
    readIcon: jest.fn(),
    loadIcon: jest.fn(),
    close: jest.fn(),
  };
  const styles = createStyles(defaultTheme);
  const frame = () => {
    beginRender();
    return elements(
      DappDetailSheet({
        entry,
        media,
        styles,
        active: true,
        online: true,
        onClose: jest.fn(),
        networkLabel: 'Testnet',
        siteOrigin: entry.websiteUrl,
      }),
    );
  };
  const action = (tree: ReturnType<typeof frame>) =>
    tree.find(node => node.props.accessibilityLabel === 'dapps.details.retry');

  frame();
  await settle();
  const press = action(frame())?.props.onPress;
  expect(press).toBeDefined();
  press?.();
  press?.();
  await settle();
  const pending = frame();
  expect(action(pending)?.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  expect(pending.some(node => node.props.children === 'Cached details')).toBe(true);
  action(pending)?.props.onPress?.();
  frame();
  await settle();
  expect(loadDetail).toHaveBeenCalledTimes(2);
  const [, signal, force] = loadDetail.mock.calls[1];
  expect(force).toBe(true);
  expect(signal.aborted).toBe(false);

  finish?.(updated);
  await settle();
  const done = frame();
  expect(action(done)?.props.accessibilityState).toMatchObject({ busy: false, disabled: false });
  expect(done.some(node => node.props.children === 'Updated details')).toBe(true);
});

test('the loaded directory registers its native lock background', async () => {
  resetHarness();
  const root = await renderCatalog({ load: async () => ({ kind: 'ready', entries: [entry], stale: false }) });
  expect(root.props).toMatchObject({ nativeID: 'fresnica-frost-dapps' });
});
