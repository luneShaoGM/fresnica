import { RefreshAction } from '@ui/components/RefreshAction';
import React from 'react';
import { FlatList, Pressable, type FlatListProps, type LayoutChangeEvent } from 'react-native';
import type { DappCatalogEntry, DappCatalogLoadResult, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort } from '@capabilities/dapp-catalog/dappPublicMedia';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

type Effect = { deps: readonly unknown[]; run: () => void | (() => void); cleanup?: () => void; pending: boolean };
type Bucket = { states: unknown[]; refs: Array<{ current: unknown }>; effects: Effect[] };
const buckets = new Map<string, Bucket>();
let bucket: Bucket;
let si = 0,
  ri = 0,
  ei = 0;
const react = jest.requireActual<typeof import('react')>('react');
jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const slot = si++;
  const current = bucket;
  if (!(slot in current.states))
    current.states[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
  return [
    current.states[slot],
    (next: unknown) => {
      current.states[slot] =
        typeof next === 'function' ? (next as (value: unknown) => unknown)(current.states[slot]) : next;
    },
  ];
}) as typeof react.useState);
jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  const index = ri++;
  return bucket.refs[index] ?? (bucket.refs[index] = { current: initial });
}) as typeof react.useRef);
jest.spyOn(react, 'useMemo').mockImplementation(((factory: () => unknown) => factory()) as typeof react.useMemo);
jest
  .spyOn(react, 'useSyncExternalStore')
  .mockImplementation(((_subscribe: unknown, get: () => unknown) => get()) as typeof react.useSyncExternalStore);
jest.spyOn(react, 'useEffect').mockImplementation(((run: Effect['run'], deps: readonly unknown[] = []) => {
  const index = ei++;
  const previous = bucket.effects[index];
  const changed =
    !previous || deps.length !== previous.deps.length || deps.some((dep, i) => !Object.is(dep, previous.deps[i]));
  if (changed) previous?.cleanup?.();
  bucket.effects[index] = { deps, run, pending: changed, cleanup: changed ? undefined : previous?.cleanup };
}) as typeof react.useEffect);
const { ActionsFeatured } = require('../ActionsFeatured') as typeof import('../ActionsFeatured');
function renderWith<T>(key: string, run: () => T): T {
  bucket = buckets.get(key) ?? { states: [], refs: [], effects: [] };
  buckets.set(key, bucket);
  si = 0;
  ri = 0;
  ei = 0;
  return run();
}
async function flush() {
  for (const value of buckets.values())
    for (const effect of value.effects)
      if (effect.pending) {
        effect.pending = false;
        const cleanup = effect.run();
        if (cleanup) effect.cleanup = cleanup;
      }
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
function find(
  node: React.ReactNode,
  predicate: (element: React.ReactElement<Record<string, unknown>>) => boolean,
): React.ReactElement<Record<string, unknown>> | undefined {
  if (!React.isValidElement<Record<string, unknown>>(node)) return;
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props.children as React.ReactNode)) {
    const value = find(child, predicate);
    if (value) return value;
  }
}
const entry: DappCatalogEntry = {
  id: 'featured',
  title: 'Featured',
  description: 'Public metadata',
  category: 'Tools',
  websiteUrl: 'https://featured.example.org/app',
};
const ready = (entries: readonly DappCatalogEntry[], stale = false): DappCatalogLoadResult => ({
  kind: 'ready',
  entries,
  featured: entries,
  stale,
});
function setup(catalog: DappCatalogPort) {
  const onOpen = jest.fn(() => true);
  const render = (active = true, online = true, owner = catalog, inVerticalViewport = true) =>
    renderWith('section', () => ActionsFeatured({ catalog: owner, active, online, inVerticalViewport, onOpen }));
  return { render, onOpen };
}
function items(tree: React.ReactNode): readonly DappCatalogEntry[] {
  return (find(tree, node => node.type === FlatList)?.props.data ?? []) as readonly DappCatalogEntry[];
}
function rowElement(tree: React.ReactNode, index = 0) {
  const list = find(tree, node => node.type === FlatList)!;
  return (list.props.renderItem as (input: { item: DappCatalogEntry }) => React.ReactElement<Record<string, unknown>>)({
    item: items(tree)[index],
  });
}
function reportVisible(tree: React.ReactNode, indices: readonly number[]) {
  const list = find(tree, node => node.type === FlatList)!;
  const onChange = list.props.onViewableItemsChanged as FlatListProps<DappCatalogEntry>['onViewableItemsChanged'];
  onChange?.({
    viewableItems: indices.map(index => ({
      item: items(tree)[index],
      index,
      key: items(tree)[index].id,
      isViewable: true,
    })),
    changed: [],
  });
}
function pressRow(tree: React.ReactNode) {
  return rowElement(tree).props.onPress as () => void;
}
function decision(tree: React.ReactNode, label = 'dapps.website.entryTitle') {
  return find(tree, node => node.props.label === label)!.props.onPress as () => void;
}
function refreshAction(tree: React.ReactNode) {
  return find(tree, node => node.type === RefreshAction) as React.ReactElement<React.ComponentProps<typeof RefreshAction>> | undefined;
}
function text(tree: React.ReactNode, key: string) {
  return !!find(tree, node => node.props.children === key);
}
beforeEach(() => buckets.clear());
afterAll(() => jest.restoreAllMocks());

describe('Actions featured lifecycle', () => {
  it('renders cache synchronously, refreshes once, and retires old item callbacks on replacement', async () => {
    let resolve!: (value: DappCatalogLoadResult) => void;
    const catalog: DappCatalogPort = {
      readCached: () => ready([entry], true),
      load: jest.fn(
        () =>
          new Promise(done => {
            resolve = done;
          }),
      ),
    };
    const { render, onOpen } = setup(catalog);
    const initial = render();
    const late = pressRow(initial);
    expect(items(initial)).toEqual([entry]);
    expect(catalog.load).not.toHaveBeenCalled();
    await flush();
    expect(catalog.load).toHaveBeenCalledTimes(1);
    const fresh = { ...entry, id: 'fresh', title: 'Fresh' };
    resolve(ready([fresh]));
    await flush();
    const refreshed = render();
    expect(items(refreshed)).toEqual([fresh]);
    late();
    expect(onOpen).not.toHaveBeenCalled();
    const open = pressRow(refreshed);
    open();
    open();
    expect(onOpen).not.toHaveBeenCalled();
    const confirm = decision(render());
    confirm();
    confirm();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('does not fetch if closed before its queued refresh starts, and a rejected handoff remains retryable', async () => {
    const catalog: DappCatalogPort = {
      readCached: () => ready([entry], true),
      load: jest.fn(async () => ready([entry])),
    };
    const { render, onOpen } = setup(catalog);
    render();
    render(false);
    await flush();
    expect(catalog.load).not.toHaveBeenCalled();
    const opened = render(true);
    await flush();
    onOpen.mockReturnValueOnce(false);
    const open = pressRow(opened);
    open();
    open();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('fits four flat tiles at the measured sheet width without removing overflow suggestions', () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      ...entry, id: String(i), title: 'App ' + i, websiteUrl: `https://app${i}.example.org`,
    }));
    const { render } = setup({ readCached: () => ready(entries), load: jest.fn() });
    const first = render();
    const list = find(first, node => node.type === FlatList)!;
    const layout = list.props.onLayout as (event: LayoutChangeEvent) => void;
    layout({ nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 70 } } } as LayoutChangeEvent);
    const measured = render();
    expect(items(measured)).toHaveLength(5);
    expect(rowElement(measured).props.width).toBe((358 - 24) / 4);
    expect(find(measured, node => node.type === FlatList)?.props.showsHorizontalScrollIndicator).toBe(false);
  });

  it('omits visible website text and preserves the canonical origin in the accessibility label', () => {
    const first = { ...entry, websiteUrl: 'https://a.very-long-public-website.example.org/app?mode=preview' };
    const second = { ...entry, id: 'second', websiteUrl: 'https://b.very-long-public-website.example.org:8443/path' };
    const { render, onOpen } = setup({ readCached: () => ready([first, second]), load: jest.fn() });
    const tree = render();
    [first, second].forEach((app, index) => {
      const row = rowElement(tree, index);
      const renderTile = row.type as (props: Record<string, unknown>) => React.ReactElement<Record<string, unknown>>;
      const button = renderWith(`origin-row-${index}`, () => renderTile(row.props));
      const site = new URL(app.websiteUrl);
      expect(button.props.accessibilityLabel).toBe(`${entry.title}: ${site.origin}`);
      expect(find(button, node => node.props.children === site.host)).toBeUndefined();
      expect(find(button, node => node.props.children === app.websiteUrl)).toBeUndefined();
    });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('reviews same-name destinations with port and retires canceled or inactive confirmations', async () => {
    const second = { ...entry, id: 'other', websiteUrl: 'https://other.example.org:8443/app?mode=preview' };
    const { render, onOpen } = setup({ load: async () => ready([entry, second]) });
    render();
    await flush();
    (rowElement(render(), 1).props.onPress as () => void)();
    const review = render();
    expect(text(review, 'https://other.example.org:8443')).toBe(true);
    expect(text(review, second.websiteUrl)).toBe(false);
    const late = decision(review);
    decision(review, 'common.cancel')();
    pressRow(render())();
    late();
    expect(onOpen).not.toHaveBeenCalled();
    const next = render();
    expect(text(next, 'https://featured.example.org')).toBe(true);
    const retired = decision(next);
    render(false);
    retired();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('ignores a cached tap after refresh and requires a new confirmation after a rejected launch', async () => {
    const { render, onOpen } = setup({ readCached: () => ready([entry]), load: async () => ready([entry]) });
    const staleTap = pressRow(render());
    await flush();
    const fresh = render();
    staleTap();
    pressRow(fresh)();
    const confirm = decision(render());
    onOpen.mockReturnValueOnce(false);
    confirm();
    confirm();
    expect(onOpen).toHaveBeenCalledTimes(1);
    pressRow(render())();
    decision(render())();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('does not mark a cached recommendation fresh, even when the cache omits its stale flag', () => {
    const { render, onOpen } = setup({ readCached: () => ready([entry]), load: jest.fn() });
    pressRow(render())();
    expect(onOpen).toHaveBeenCalledWith(entry, false);
  });

  it('uses only canonical listed recommendations, excluding a changed path and a featured-only entry', async () => {
    const other = { ...entry, id: 'other' };
    const catalog: DappCatalogPort = {
      load: async () => ({
        kind: 'ready',
        entries: [entry, other],
        featured: [
          { ...other, websiteUrl: 'https://featured.example.org/changed' },
          { ...entry, title: 'Not authoritative for display' },
          { ...entry, id: 'not-listed' },
          entry,
        ],
      }),
    };
    const { render, onOpen } = setup(catalog);
    render();
    await flush();
    const tree = render();
    expect(items(tree)).toEqual([entry]);
    pressRow(tree)();
    decision(render())();
    expect(onOpen).toHaveBeenCalledWith(entry, true);
  });

  it('keeps cards through silent refresh, failure and duplicate rapid retries, without granting cached trust', async () => {
    let completeRetry!: (value: DappCatalogLoadResult) => void;
    const onlineRetry = new Promise<DappCatalogLoadResult>(done => { completeRetry = done; });
    const load = jest.fn().mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(onlineRetry);
    const { render, onOpen } = setup({ readCached: () => ready([entry], true), load });
    const initial = render();
    expect(items(initial)).toEqual([entry]);
    expect(refreshAction(initial)).toBeUndefined();
    await flush();
    const failed = render();
    expect(items(failed)).toEqual([entry]);
    expect(text(failed, 'dapps.catalog.stale')).toBe(false);
    expect(refreshAction(failed)?.props).toMatchObject({ label: 'dapps.catalog.retry: dapps.catalog.error', disabled: false });
    const retry = refreshAction(failed)!.props.onPress;
    retry();
    retry();
    const busy = render();
    expect(items(busy)).toEqual([entry]);
    expect(refreshAction(busy)?.props).toMatchObject({ label: 'dapps.catalog.loading', busy: true, disabled: true });
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    const during = render();
    expect(items(during)).toEqual([entry]);
    pressRow(during)();
    expect(onOpen).toHaveBeenCalledWith(entry, false);
    completeRetry(ready([]));
    await flush();
    expect(render()).toBeNull();
  });

  it('uses a stale display snapshot returned by the same catalog without making it fresh', async () => {
    const { render, onOpen } = setup({ load: async () => ready([entry], true) });
    render();
    await flush();
    const tree = render();
    expect(items(tree)).toEqual([entry]);
    expect(refreshAction(tree)?.props.label).toBe('dapps.catalog.retry: dapps.catalog.error');
    pressRow(tree)();
    expect(onOpen).toHaveBeenCalledWith(entry, false);
  });

  it('ignores close-time results and callbacks, then refreshes on reopening', async () => {
    let resolve!: (value: DappCatalogLoadResult) => void;
    const load = jest.fn(
      () =>
        new Promise<DappCatalogLoadResult>(done => {
          resolve = done;
        }),
    );
    const { render, onOpen } = setup({ readCached: () => ready([entry], true), load });
    const late = pressRow(render());
    await flush();
    render(false);
    await flush();
    resolve(ready([{ ...entry, id: 'late' }]));
    await flush();
    expect(items(render(false))).toEqual([entry]);
    late();
    expect(onOpen).not.toHaveBeenCalled();
    render(true);
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('never displays an old network snapshot or accepts its late response/callback', async () => {
    let resolve!: (value: DappCatalogLoadResult) => void;
    const old: DappCatalogPort = {
      readCached: () => ({ kind: 'ready', entries: [entry], featured: [], stale: true }),
      load: () =>
        new Promise(done => {
          resolve = done;
        }),
    };
    const nextEntry = { ...entry, id: 'main', websiteUrl: 'https://main.example.org/' };
    const nextResult = { kind: 'ready' as const, entries: [nextEntry] };
    const next: DappCatalogPort = { readCached: () => ({ ...nextResult, stale: true }), load: async () => nextResult };
    const { render, onOpen } = setup(old);
    const late = pressRow(render());
    await flush();
    expect(items(render(true, true, next))).toEqual([nextEntry]);
    await flush();
    resolve({ kind: 'ready', entries: [entry], featured: [] });
    await flush();
    expect(items(render(true, true, next))).toEqual([nextEntry]);
    late();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('does not reserve space for cold loading or confirmed empty; failures use only a compact accessible retry', async () => {
    const load = jest.fn().mockResolvedValueOnce(ready([])).mockRejectedValueOnce(new Error('offline'));
    const { render } = setup({ load });
    expect(render()).toBeNull();
    await flush();
    expect(render()).toBeNull();
    render(false);
    render(true);
    await flush();
    const failed = render();
    expect(text(failed, 'actions.suggestions')).toBe(true);
    expect(text(failed, 'dapps.catalog.error')).toBe(false);
    expect(items(failed)).toEqual([]);
    const action = refreshAction(failed)!;
    expect(action.props).toMatchObject({ label: 'dapps.catalog.retry: dapps.catalog.error', disabled: false });
    const pressable = find(RefreshAction(action.props), node => node.type === Pressable)!;
    expect(pressable.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'dapps.catalog.retry: dapps.catalog.error' });
    const style = pressable.props.style as (input: { pressed: boolean }) => Array<{ minWidth?: number; minHeight?: number }>;
    expect(style({ pressed: false })[0]).toMatchObject({ minWidth: 44, minHeight: 44 });
  });

  it('does not enable refresh or start a new load while offline', async () => {
    const load = jest.fn();
    const { render } = setup({ readCached: () => ready([entry], true), load });
    const offline = render(true, false);
    expect(items(offline)).toEqual([entry]);
    expect(refreshAction(offline)?.props).toMatchObject({ label: 'dapps.catalog.offline', disabled: true });
    refreshAction(offline)?.props.onPress();
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(items(render(true, false))).toEqual([entry]);
  });

  it.each(['empty', 'absent'])('fills up to four rows from API catalog order when featured is %s', async featuredState => {
    const all = Array.from({ length: 5 }, (_, index) => ({
      ...entry,
      id: `app-${index}`,
      websiteUrl: `https://catalog.example.org/app-${index}`,
    }));
    const load = jest.fn(async (): Promise<DappCatalogLoadResult> => ({
      kind: 'ready',
      entries: [all[0], { ...all[0], id: 'same-url' }, { ...all[1], id: all[0].id }, ...all.slice(1)],
      ...(featuredState === 'empty' ? { featured: [] } : {}),
    }));
    const { render, onOpen } = setup({ load });
    render();
    await flush();
    const tree = render();
    expect(items(tree)).toEqual(all.slice(0, 4));
    pressRow(tree)();
    decision(render())();
    expect(onOpen).toHaveBeenCalledWith(all[0], true);
  });

  it('shows fewer than four when the current API catalog has fewer, including offline cache without granting freshness', async () => {
    const second = { ...entry, id: 'second', websiteUrl: 'https://second.example.org/app' };
    const allOnly = { kind: 'ready' as const, entries: [entry, second], featured: [] };
    const load = jest.fn(async () => allOnly);
    const { render, onOpen } = setup({ readCached: () => ({ ...allOnly, stale: true }), load });
    const tree = render(true, false);
    expect(items(tree)).toEqual([entry, second]);
    pressRow(tree)();
    expect(onOpen).toHaveBeenCalledWith(entry, false);
    await flush();
    expect(load).not.toHaveBeenCalled();
    render(true, true);
    await flush();
    expect(items(render())).toEqual([entry, second]);
  });

  it('cancels retained horizontal cards when their row leaves the outer vertical viewport', async () => {
    const loadIcon = jest.fn((_entry: DappCatalogEntry, _signal: AbortSignal) => new Promise<undefined>(() => {}));
    const media = {
      available: true,
      getIconState: () => ({ enabled: true, revision: 0 }),
      subscribeIcons: () => () => {},
      readIcon: () => undefined,
      loadIcon,
    } as unknown as DappPublicMediaPort;
    const catalog: DappCatalogPort = {
      readCached: () => ready([entry]),
      load: async () => ready([entry]),
      publicMedia: media,
    };
    const { render } = setup(catalog);
    reportVisible(render(true, true, catalog, false), [0]);
    const renderRow = (inVerticalViewport: boolean) => {
      const row = rowElement(render(true, true, catalog, inVerticalViewport));
      return renderWith('retained-row', () =>
        (row.type as (props: Record<string, unknown>) => React.ReactElement)(row.props),
      );
    };
    renderRow(false);
    await flush();
    expect(loadIcon).not.toHaveBeenCalled(); // Short viewport: row below Recent has never appeared.
    renderRow(true);
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(1);
    const first = loadIcon.mock.calls[0][1];
    renderRow(false);
    await flush();
    expect(first.aborted).toBe(true);
    expect(loadIcon).toHaveBeenCalledTimes(1);
    renderRow(true);
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(2);
    reportVisible(render(true, true, catalog, true), []);
    renderRow(true);
    await flush();
    expect(loadIcon.mock.calls[1][1].aborted).toBe(true); // Vertical visibility cannot bypass horizontal gating.
  });

  it('does not request icons for retained offscreen rows and aborts when a mounted row scrolls out', async () => {
    const loadIcon = jest.fn((_entry: DappCatalogEntry, _signal: AbortSignal) => new Promise<undefined>(() => {}));
    const media = {
      available: true,
      getIconState: () => ({ enabled: true, revision: 0 }),
      subscribeIcons: () => () => {},
      readIcon: () => undefined,
      loadIcon,
    } as unknown as DappPublicMediaPort;
    const other = { ...entry, id: 'other' };
    const catalog: DappCatalogPort = {
      readCached: () => ready([entry, other]),
      load: async () => ready([entry, other]),
      publicMedia: media,
    };
    const { render } = setup(catalog);
    const ViewabilityHelper = jest.requireActual<{
      default: new (config: unknown) => { onUpdate: (...args: unknown[]) => void; dispose: () => void };
    }>('@react-native/virtualized-lists/Lists/ViewabilityHelper').default;
    const nativeViewability = new ViewabilityHelper(
      find(render(), node => node.type === FlatList)!.props.viewabilityConfig,
    );
    const reportScroll = (offset: number) => {
      const tree = render();
      const data = items(tree);
      nativeViewability.onUpdate(
        { data, getItemCount: (rows: readonly DappCatalogEntry[]) => rows.length },
        offset,
        140,
        { getCellMetrics: (index: number) => ({ offset: index * 148, length: 140 }) },
        (index: number, isViewable: boolean) => ({ item: data[index], index, key: data[index].id, isViewable }),
        find(tree, node => node.type === FlatList)!.props.onViewableItemsChanged,
      );
    };
    const renderRetainedRow = () => {
      const row = rowElement(render());
      return renderWith('retained-row', () =>
        (row.type as (props: Record<string, unknown>) => React.ReactElement)(row.props),
      );
    };
    renderRetainedRow();
    await flush();
    expect(loadIcon).not.toHaveBeenCalled(); // Mounted before the first native visibility report.
    reportScroll(148);
    renderRetainedRow();
    await flush();
    expect(loadIcon).not.toHaveBeenCalled(); // First row stays mounted, but only the second is visible.
    reportScroll(0);
    renderRetainedRow();
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(1);
    const signal = loadIcon.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    reportScroll(148);
    renderRetainedRow();
    await flush();
    expect(signal.aborted).toBe(true);
    expect(loadIcon).toHaveBeenCalledTimes(1);
    reportScroll(0);
    renderRetainedRow();
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(2); // A fresh request is allowed when it becomes visible again.
    nativeViewability.dispose();
  });

  it('requires a fresh visibility report when the recommendation order changes', async () => {
    let resolve!: (value: DappCatalogLoadResult) => void;
    const other = { ...entry, id: 'other' };
    const catalog: DappCatalogPort = {
      readCached: () => ready([entry, other]),
      load: () =>
        new Promise(done => {
          resolve = done;
        }),
    };
    const { render } = setup(catalog);
    const initial = render();
    await flush();
    reportVisible(initial, [0]);
    const old = render();
    expect(rowElement(old).props.visible).toBe(true);
    await flush();
    resolve(ready([other, entry]));
    await flush();
    const reordered = render();
    expect(find(reordered, node => node.type === FlatList)?.key).not.toBe(
      find(old, node => node.type === FlatList)?.key,
    );
    expect(rowElement(reordered).props.visible).toBe(false);
    reportVisible(old, [0]);
    expect(rowElement(render()).props.visible).toBe(false);
    reportVisible(reordered, [0]);
    expect(rowElement(render()).props.visible).toBe(true);
  });

  it("does not reuse another provider's visibility or accept its retired list callback", () => {
    const catalog: DappCatalogPort = { readCached: () => ready([entry]), load: async () => ready([entry]) };
    const next: DappCatalogPort = { ...catalog };
    const { render } = setup(catalog);
    const first = render();
    reportVisible(first, [0]);
    expect(rowElement(render()).props.visible).toBe(true);
    const switched = render(true, true, next);
    expect(find(switched, node => node.type === FlatList)?.key).not.toBe(
      find(first, node => node.type === FlatList)?.key,
    );
    expect(rowElement(switched).props.visible).toBe(false);
    reportVisible(first, [0]);
    expect(rowElement(render(true, true, next)).props.visible).toBe(false);
    reportVisible(switched, [0]);
    expect(rowElement(render(true, true, next)).props.visible).toBe(true);
  });

  it('loads fallback row icons only when visible and enabled, and aborts when hidden or disabled', async () => {
    let enabled = false;
    const loadIcon = jest.fn(async () => undefined);
    const media = {
      available: true,
      getIconState: () => ({ enabled, revision: 0 }),
      subscribeIcons: () => () => {},
      readIcon: () => undefined,
      loadIcon,
    } as unknown as DappPublicMediaPort;
    const catalog: DappCatalogPort = {
      readCached: () => ({ kind: 'ready', entries: [entry], featured: [] }),
      load: async () => ({ kind: 'ready', entries: [entry], featured: [] }),
      publicMedia: media,
    };
    const { render } = setup(catalog);
    reportVisible(render(), [0]);
    const row = rowElement(render());
    const renderRow = (active: boolean, online = true) =>
      renderWith('row', () =>
        (row.type as (props: Record<string, unknown>) => React.ReactElement)({ ...row.props, active, online }),
      );
    renderRow(true);
    await flush();
    expect(loadIcon).not.toHaveBeenCalled();
    enabled = true;
    renderRow(true);
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(1);
    const signal = (loadIcon.mock.calls[0] as unknown as [DappCatalogEntry, AbortSignal])[1];
    renderRow(true, false);
    await flush();
    expect(signal.aborted).toBe(true);
    renderRow(true);
    await flush();
    expect(loadIcon).toHaveBeenCalledTimes(2);
    const second = (loadIcon.mock.calls[1] as unknown as [DappCatalogEntry, AbortSignal])[1];
    enabled = false;
    renderRow(true);
    await flush();
    expect(second.aborted).toBe(true);
    expect(loadIcon).toHaveBeenCalledTimes(2);
    enabled = true;
    renderRow(true);
    await flush();
    const third = (loadIcon.mock.calls[2] as unknown as [DappCatalogEntry, AbortSignal])[1];
    renderRow(false);
    await flush();
    expect(third.aborted).toBe(true);
    expect(find(renderRow(false), node => node.type === Pressable)?.props.disabled).toBe(true);
  });
});
