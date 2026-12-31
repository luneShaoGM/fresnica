import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import { AppIcon } from '@ui/components/AppIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { DappRecentHistory } from '@capabilities/dapp-interaction/dappRecentHistory';
import { useDappRecent } from '../../useDappRecent';
import type { DappCatalogEntry, DappCatalogLoadResult, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import {
  catalogCategories,
  filterCatalogEntries,
  listedFeaturedEntries,
  uniqueCatalogEntriesByOrigin,
} from '@capabilities/dapp-catalog/catalog';
import { normalizeUntrustedDappUrl, type UntrustedDappUrl } from '@capabilities/dapp-interaction/externalDappUrl';
import { BottomSheet, Screen } from '@ui/components';
import { PrimaryTabHeader, primaryTabScreenProps } from '@ui/components/Header';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { SelectableChip } from '@ui/components/SelectableChip';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { NativeButton } from '@ui/components/NativeButton';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { HeaderActionButton, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../../../locale';
import { createStyles } from './styles';
import { DappApprovalIntro } from '../../DappApprovalIntro';
import { DappCatalogIcon } from '../../DappCatalogIcon';
import { DappListRow } from '../../DappListRow';
import { useCatalogViewport } from './useCatalogViewport';

type CatalogState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'offline' }>
  | Readonly<{ kind: 'unavailable' }>
  | Readonly<{ kind: 'error' }>
  | Readonly<{
      kind: 'ready';
      entries: readonly DappCatalogEntry[];
      featured?: readonly DappCatalogEntry[];
      stale?: boolean;
    }>;

type Section = 'discover' | 'myApps' | 'recent';
type PersonalApp = Readonly<{ origin: string; title?: string }>;
type SavedDapp = PersonalApp & Readonly<{ catalogId: string; key: string; launchUrl: string }>;
type FavoriteScope = Readonly<{ scope: string; section: Section }>;
type FavoriteMenu = FavoriteScope & Readonly<{ app: SavedDapp }>;

function savedPublicPath(app: SavedDapp): string {
  // launchUrl is normalized and stripped of query/fragment by savedCatalogApp.
  return new URL(app.launchUrl).pathname || '/';
}

function personalIdentityKey(app: PersonalApp): string {
  return JSON.stringify([app.origin, app.title?.normalize('NFKC').toLowerCase()]);
}

function personalAppEntry(app: PersonalApp | SavedDapp): DappCatalogEntry {
  const saved = 'catalogId' in app ? app : undefined;
  return {
    id: saved?.catalogId ?? app.origin,
    title: app.title ?? app.origin,
    description: '',
    category: '',
    websiteUrl: saved?.launchUrl ?? app.origin,
  };
}

const POPULAR_PREVIEW_LIMIT = 4;
const CATEGORY_PREVIEW_LIMIT = 3;
const EMPTY_FAVORITES: readonly SavedDapp[] = [];

function savedCatalogApp(entry: DappCatalogEntry): SavedDapp | undefined {
  try {
    const target = normalizeUntrustedDappUrl(entry.websiteUrl);
    // Keep the advertised public path, never query or fragment data. A favorite
    // remains an unreviewed website, even if the Discover entry is live.
    const [launchUrl] = target.url.split(/[?#]/u, 1);
    return {
      catalogId: entry.id,
      key: JSON.stringify([entry.id, target.origin]),
      origin: target.origin,
      title: entry.title,
      launchUrl,
    };
  } catch {
    return undefined;
  }
}

function matchesPersonalQuery(query: string, origin: string, title?: string, path = ''): boolean {
  const searchable = `${title ?? ''} ${origin} ${path}`.normalize('NFKC').toLowerCase();
  return query.trim().normalize('NFKC').toLowerCase().split(/\s+/u).every(term => searchable.includes(term));
}

export function DAppsScreen({
  resumeCatalogId,
  resumeOrigin,
  onResumeHandled,
  scannedUrl,
  clearScannedUrl,
  shortcutUrl,
  clearShortcut,
  catalog,
  recentHistory,
  networkId,
  onManageConnections,
  showInterfaceSample = __DEV__,
  openExternalUrl,
  readClipboardText,
  openInApp,
  openCatalogInApp,
  inAppUnavailable = false,
  active = true,
  online = true,
  focused = active,
  mainTabFocused = true,
}: Readonly<{
  resumeCatalogId?: string;
  resumeOrigin?: string;
  onResumeHandled?: () => void;
  scannedUrl?: string;
  clearScannedUrl?: () => void;
  shortcutUrl?: string;
  clearShortcut?: () => void;
  catalog: DappCatalogPort;
  recentHistory?: DappRecentHistory;
  networkId?: string;
  onManageConnections?: () => void;
  active?: boolean;
  online?: boolean;
  focused?: boolean;
  mainTabFocused?: boolean;
  showInterfaceSample?: boolean;
  openExternalUrl: (url: string) => Promise<void>;
  readClipboardText?: () => Promise<string>;
  openInApp?: (url: string, fromShortcut?: true, resumed?: true) => boolean | void;
  openCatalogInApp?: (entry: DappCatalogEntry, fresh: boolean, resumed?: true) => boolean | void;
  inAppUnavailable?: boolean;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [section, setSection] = useState<Section>('discover');
  const [category, setCategory] = useState<string>();
  const [searchText, setSearchText] = useState('');
  const [sampleQuery, setSampleQuery] = useState('');
  const [sampleCategory, setSampleCategory] = useState<string>();
  const [retryCount, setRetryCount] = useState(0);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const catalogLoadPending = useRef(false);
  const manualCatalogRefresh = useRef<DappCatalogPort | undefined>(undefined);
  const [loaded, setLoaded] = useState<Readonly<{ owner: DappCatalogPort; value: CatalogState }>>({
    owner: catalog,
    value: { kind: online ? 'loading' : 'offline' },
  });
  const ownsCatalog = loaded.owner === catalog;
  // Never render an earlier network's rows before the new catalog effect runs.
  const state = useMemo<CatalogState>(
    () => ownsCatalog ? loaded.value : { kind: online ? 'loading' : 'offline' },
    [loaded.value, online, ownsCatalog],
  );
  const [resumeNotice, setResumeNotice] = useState<'notListed' | 'unavailable'>();
  const handledResume = useRef<string | undefined>(undefined);
  const [openingResume, setOpeningResume] = useState(false);
  const handledShortcut = useRef<string | undefined>(undefined);
  const [websiteInput, setWebsiteInput] = useState('');
  const [urlSheetOpen, setUrlSheetOpen] = useState(false);
  const [preparedWebsite, setPreparedWebsite] = useState<UntrustedDappUrl>();
  const recent = useDappRecent(recentHistory);
  const recentOrigins = recent.origins;
  const [clearRequest, setClearRequest] = useState<Readonly<{ history: DappRecentHistory }>>();
  const currentClearRequest = useRef<typeof clearRequest>(undefined);
  const [websiteError, setWebsiteError] = useState<'invalid' | 'openFailed' | 'pasteFailed'>();
  const [opening, setOpening] = useState(false);
  const [personalQuery, setPersonalQuery] = useState('');
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [popularQuery, setPopularQuery] = useState('');
  // Favorites live only in this tab session and confer no site permissions.
  const [favoritesByNetwork, setFavoritesByNetwork] = useState<ReadonlyMap<string, readonly SavedDapp[]>>(new Map());
  // Opening a child screen also blurs the list, but must preserve its section.
  useEffect(() => {
    if (mainTabFocused) return;
    setSection('discover');
    setCategory(undefined);
    setSearchText('');
    setSampleQuery('');
    setSampleCategory(undefined);
    setPersonalQuery('');
    setShowAllPopular(false);
    setShowAllCategories(false);
    setPopularQuery('');
  }, [mainTabFocused]);

  const [favoriteMenu, setFavoriteMenu] = useState<FavoriteMenu>();
  const currentFavoriteMenu = useRef<FavoriteMenu | undefined>(undefined);
  const scope = networkId ?? '';
  const favoriteScope = useRef<FavoriteScope>({ scope, section });
  favoriteScope.current = { scope, section };
  const recentScope = useRef({ history: recentHistory, scope, section });
  recentScope.current = { history: recentHistory, scope, section };
  const favorites = favoritesByNetwork.get(scope) ?? EMPTY_FAVORITES;
  const isSaved = (candidate: SavedDapp) => favorites.some(app => app.key === candidate.key);
  const showingRecent = section === 'recent';
  const showingInterfaceSample = state.kind === 'unavailable' && showInterfaceSample;
  const launchedCatalogRow = useRef<DappCatalogEntry | undefined>(undefined);
  const openingRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const websiteEpoch = useRef(0);
  const urlSheetSessionRef = useRef(0);
  const urlSheetActiveRef = useRef(false);
  const handoffEpoch = useRef(0);
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const proposalRef = useRef<Readonly<{ value: UntrustedDappUrl; epoch: number }> | undefined>(undefined);
  const mountedRef = useRef(false);
  const liveCatalogRows = useRef({ catalog, state, section, online });
  liveCatalogRows.current = { catalog, state, section, online };
  const interfaceSamples = useMemo<readonly DappCatalogEntry[]>(
    () => [
      {
        id: 'interface-sample-directory',
        title: t('dapps.catalog.sample.directory.title'),
        description: t('dapps.catalog.sample.directory.body'),
        category: t('dapps.catalog.sample.directory.category'),
        websiteUrl: 'https://example.invalid',
      },
      {
        id: 'interface-sample-tools',
        title: t('dapps.catalog.sample.tools.title'),
        description: t('dapps.catalog.sample.tools.body'),
        category: t('dapps.catalog.sample.tools.category'),
        websiteUrl: 'https://example.invalid',
      },
    ],
    [t],
  );

  useEffect(() => {
    const update = (choose: (previous: CatalogState) => CatalogState) =>
      setLoaded(previous => ({
        owner: catalog,
        value: choose(previous.owner === catalog ? previous.value : { kind: online ? 'loading' : 'offline' }),
      }));
    const manual = manualCatalogRefresh.current === catalog;
    manualCatalogRefresh.current = undefined;
    const resolvesResume = !!resumeCatalogId && handledResume.current !== resumeCatalogId;
    const readCached = (): DappCatalogLoadResult | undefined => {
      try {
        return catalog.readCached?.();
      } catch {
        return undefined;
      }
    };
    const finish = () => {
      catalogLoadPending.current = false;
      setRefreshingCatalog(false);
    };
    if (!active || !online) {
      finish();
      const cached = !online ? readCached() : undefined;
      update(previous => {
        if (previous.kind === 'ready') return { ...previous, stale: true };
        if (cached?.kind === 'ready') return { ...cached, stale: true };
        return online ? previous : { kind: 'offline' };
      });
      return;
    }
    if (!manual && !resolvesResume) {
      let cached: ReturnType<NonNullable<DappCatalogPort['readReusable']>>;
      try {
        cached = catalog.readReusable?.();
      } catch {
        // If the display cache cannot be read, use the ordinary load path.
      }
      if (cached) {
        finish();
        update(() => cached);
        return;
      }
    }
    let current = true;
    catalogLoadPending.current = true;
    const cached = resolvesResume ? undefined : readCached();
    update(previous => {
      if (!resolvesResume && previous.kind === 'ready') return { ...previous, stale: true };
      return cached?.kind === 'ready' ? { ...cached, stale: true } : { kind: 'loading' };
    });
    Promise.resolve()
      .then(() => (current ? catalog.load() : undefined))
      .then(result => {
        if (!current || result === undefined) return;
        finish();
        update(() => result);
      })
      .catch(() => {
        if (!current) return;
        finish();
        update(previous => (previous.kind === 'ready' ? { ...previous, stale: true } : { kind: 'error' }));
      });
    return () => {
      current = false;
    };
  }, [catalog, retryCount, active, online, resumeCatalogId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      websiteEpoch.current += 1;
      handoffEpoch.current += 1;
      urlSheetSessionRef.current += 1;
      urlSheetActiveRef.current = false;
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || !focused) {
      proposalRef.current = undefined;
      urlSheetSessionRef.current += 1;
      urlSheetActiveRef.current = false;
      setPreparedWebsite(undefined);
      setWebsiteError(undefined);
      setUrlSheetOpen(false);
    }
    return () => {
      websiteEpoch.current += 1;
    };
  }, [active, focused]);

  useEffect(
    () => () => {
      launchedCatalogRow.current = undefined;
      handoffEpoch.current += 1;
    },
    [focused],
  );

  useEffect(() => {
    currentClearRequest.current = undefined;
    setClearRequest(undefined);
  }, [active, focused, recentHistory, scope, section]);

  const canEditRecent = (history: DappRecentHistory) =>
    mountedRef.current &&
    activeRef.current &&
    focusedRef.current &&
    recentScope.current.scope === scope &&
    recentScope.current.section === 'recent' &&
    recentScope.current.history === history &&
    !openingRef.current;

  const requestRecentClear = () => {
    if (!recentHistory || !canEditRecent(recentHistory)) return;
    const latest = recentHistory.getSnapshot();
    if (latest.unavailable || !latest.origins.length) return;
    const request = { history: recentHistory };
    currentClearRequest.current = request;
    setClearRequest(request);
  };

  const dismissRecentClear = () => {
    currentClearRequest.current = undefined;
    setClearRequest(undefined);
  };

  const urlSheetSession = urlSheetSessionRef.current;

  const prepareWebsite = useCallback((value: string) => {
    if (!mountedRef.current || !activeRef.current || !focusedRef.current || openingRef.current) return;
    try {
      const verified = normalizeUntrustedDappUrl(value);
      if (urlSheetActiveRef.current) {
        urlSheetSessionRef.current += 1;
        urlSheetActiveRef.current = false;
        setUrlSheetOpen(false);
        Keyboard.dismiss();
      }
      proposalRef.current = { value: verified, epoch: websiteEpoch.current };
      currentClearRequest.current = undefined;
      setClearRequest(undefined);
      setPreparedWebsite(verified);
      setWebsiteError(undefined);
    } catch {
      setPreparedWebsite(undefined);
      setWebsiteError('invalid');
    }
  }, []);

  useEffect(() => {
    if (!shortcutUrl) handledShortcut.current = undefined;
    if (!active || !focused || !mountedRef.current || openingRef.current) return;
    if (scannedUrl) {
      // A QR or another custom website still needs website confirmation.
      prepareWebsite(scannedUrl);
      clearScannedUrl?.();
      if (shortcutUrl) {
        handledShortcut.current = shortcutUrl;
        clearShortcut?.();
      }
      return;
    }
    if (!shortcutUrl || handledShortcut.current === shortcutUrl) return;
    handledShortcut.current = shortcutUrl;
    clearShortcut?.();
    if (openInApp) {
      let normalized: UntrustedDappUrl | undefined;
      try {
        normalized = normalizeUntrustedDappUrl(shortcutUrl);
      } catch {
        // Use the existing invalid URL handling below.
      }
      // App navigation verifies the exact fixed shortcut before minting any read proof.
      if (normalized && openInApp(normalized.url, true) !== false) return;
    }
    prepareWebsite(shortcutUrl);
  }, [scannedUrl, shortcutUrl, active, focused, opening, clearScannedUrl, clearShortcut, openInApp, prepareWebsite]);

  const closeUrlSheet = () => {
    if (!urlSheetActiveRef.current || urlSheetSessionRef.current !== urlSheetSession || openingRef.current) return;
    urlSheetSessionRef.current += 1;
    urlSheetActiveRef.current = false;
    websiteEpoch.current += 1;
    handoffEpoch.current += 1;
    setUrlSheetOpen(false);
    setWebsiteInput('');
    setWebsiteError(undefined);
  };

  const ownsUrlEntry = () => urlSheetOpen && urlSheetActiveRef.current &&
    urlSheetSessionRef.current === urlSheetSession && mountedRef.current && activeRef.current &&
    focusedRef.current && !openingRef.current;
  const changeWebsiteInput = (value: string) => {
    if (!ownsUrlEntry()) return;
    websiteEpoch.current += 1;
    handoffEpoch.current += 1;
    setWebsiteInput(value);
    setPreparedWebsite(undefined);
    setWebsiteError(undefined);
  };
  const pasteWebsite = async () => {
    if (!ownsUrlEntry() || !readClipboardText) return;
    const epoch = ++websiteEpoch.current;
    try {
      const value = await readClipboardText();
      if (!ownsUrlEntry() || epoch !== websiteEpoch.current) return;
      // Never echo unrelated clipboard contents into the wallet.
      normalizeUntrustedDappUrl(value);
      changeWebsiteInput(value.trim());
    } catch {
      if (ownsUrlEntry() && epoch === websiteEpoch.current) setWebsiteError('pasteFailed');
    }
  };
  const submitUrlSheet = () => {
    if (!ownsUrlEntry() || !websiteInput.trim()) return;
    prepareWebsite(websiteInput);
  };

  const dismissFavoriteMenu = () => {
    currentFavoriteMenu.current = undefined;
    setFavoriteMenu(undefined);
  };
  useEffect(() => {
    dismissFavoriteMenu();
  }, [active, focused, scope]);

  const matchesFavoriteScope = (candidate: FavoriteScope) => (
    favoriteScope.current.scope === candidate.scope &&
    favoriteScope.current.section === candidate.section
  );

  const openFavoriteMenu = (app: SavedDapp) => {
    const menu = { scope, section, app };
    if (!mountedRef.current || !activeRef.current || !focusedRef.current ||
      openingRef.current || !matchesFavoriteScope(menu)) return;
    currentFavoriteMenu.current = menu;
    setFavoriteMenu(menu);
  };

  const toggleFavorite = (menu: FavoriteMenu) => {
    if (currentFavoriteMenu.current !== menu || !mountedRef.current || !activeRef.current || !focusedRef.current ||
      openingRef.current || !matchesFavoriteScope(menu)) return;
    dismissFavoriteMenu();
    setFavoritesByNetwork(previous => {
      const all = previous.get(menu.scope) ?? EMPTY_FAVORITES;
      const next = all.some(app => app.key === menu.app.key)
        ? all.filter(app => app.key !== menu.app.key)
        : [menu.app, ...all];
      return new Map(previous).set(menu.scope, next);
    });
  };

  const resetSectionRequests = () => {
    // A browser handoff cannot be reversed, but its late completion must
    // not attach a Recent origin to an unrelated screen after navigation.
    websiteEpoch.current += 1;
    handoffEpoch.current += 1;
    urlSheetSessionRef.current += 1;
    urlSheetActiveRef.current = false;
    setPreparedWebsite(undefined);
    setUrlSheetOpen(false);
    setWebsiteInput('');
    setWebsiteError(undefined);
    dismissRecentClear();
    dismissFavoriteMenu();
  };

  const changeSection = (next: Section) => {
    if (next === section) return;
    resetSectionRequests();
    setPersonalQuery('');
    setShowAllPopular(false);
    setSection(next);
  };

  const closePopular = useCallback(() => {
    setShowAllPopular(false);
    setPopularQuery('');
  }, []);

  useEffect(() => {
    if (!showAllPopular || !active || !focused) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (favoriteMenu || urlSheetOpen || preparedWebsite) return false;
      closePopular();
      return true;
    });
    return () => back.remove();
  }, [showAllPopular, active, focused, favoriteMenu, closePopular, urlSheetOpen, preparedWebsite]);

  const isCurrentWebsiteReview = () =>
    mountedRef.current &&
    activeRef.current &&
    focusedRef.current &&
    preparedWebsite !== undefined &&
    !openingRef.current &&
    proposalRef.current?.value === preparedWebsite &&
    proposalRef.current.epoch === websiteEpoch.current;

  const dismissWebsiteReview = () => {
    if (!isCurrentWebsiteReview()) return;
    proposalRef.current = undefined;
    websiteEpoch.current += 1;
    handoffEpoch.current += 1;
    setPreparedWebsite(undefined);
    setWebsiteInput('');
    setWebsiteError(undefined);
  };

  const confirmWebsite = async () => {
    if (!preparedWebsite || !isCurrentWebsiteReview()) return;
    // This confirmation opens the site in the system browser only.
    // Fresnica never shares wallet identity, permission or signing.
    const proposal = preparedWebsite;
    const epoch = websiteEpoch.current;
    const visitEpoch = handoffEpoch.current;
    openingRef.current = true;
    setOpening(true);
    setWebsiteError(undefined);
    try {
      await openExternalUrl(proposal.url);
      if (!mountedRef.current || !focusedRef.current || handoffEpoch.current !== visitEpoch) return;
      recentHistory?.record(proposal.origin);
      if (activeRef.current && websiteEpoch.current === epoch) {
        setPreparedWebsite(undefined);
        setWebsiteInput('');
      }
    } catch {
      if (mountedRef.current && websiteEpoch.current === epoch) {
        setWebsiteError('openFailed');
      }
    } finally {
      openingRef.current = false;
      if (mountedRef.current) setOpening(false);
    }
  };

  const openCatalogEntry = useCallback(
    (entry: DappCatalogEntry, resumed?: true) => {
      const current = liveCatalogRows.current;
      if (
        !mountedRef.current ||
        !activeRef.current ||
        !focusedRef.current ||
        openingRef.current ||
        current.catalog !== catalog ||
        current.section !== 'discover' ||
        current.state.kind !== 'ready' ||
        !current.state.entries.includes(entry)
      )
        return;
      if (openCatalogInApp) {
        if (launchedCatalogRow.current === entry) return;
        const fresh = !current.state.stale && current.online;
        const opened = resumed ? openCatalogInApp(entry, fresh, true) : openCatalogInApp(entry, fresh);
        if (opened !== false) {
          launchedCatalogRow.current = entry;
          return true;
        }
      }
      // Without a usable embedded wallet session, keep the deliberate public URL handoff.
      prepareWebsite(entry.websiteUrl);
    },
    [catalog, openCatalogInApp, prepareWebsite],
  );

  useEffect(() => {
    if (!focused) setOpeningResume(false);
    const resumeKey = resumeCatalogId ?? resumeOrigin;
    if (!resumeKey) {
      handledResume.current = undefined;
      return;
    }
    if (!active || !focused || (resumeCatalogId && (state.kind === 'loading' || catalogLoadPending.current)) ||
      handledResume.current === resumeKey)
      return;
    handledResume.current = resumeKey;
    onResumeHandled?.();
    if (resumeOrigin) {
      if (openInApp && openInApp(resumeOrigin, undefined, true) !== false) setOpeningResume(true);
      else prepareWebsite(resumeOrigin);
      return;
    }
    // A public cache is browseable, but cannot resolve a network switch.
    if (!online || state.kind !== 'ready' || state.stale) {
      setResumeNotice('unavailable');
      return;
    }
    const entry = state.entries.find(item => item.id === resumeCatalogId);
    if (entry) setOpeningResume(openCatalogEntry(entry, true) === true);
    else setResumeNotice('notListed');
  }, [
    active,
    focused,
    online,
    openCatalogEntry,
    openInApp,
    prepareWebsite,
    resumeCatalogId,
    resumeOrigin,
    onResumeHandled,
    state,
  ]);

  const categories = useMemo(() => (state.kind === 'ready' ? catalogCategories(state.entries) : []), [state]);
  const selectedCategory = category !== undefined && categories.includes(category) ? category : undefined;
  const visibleEntries = useMemo(
    () => (state.kind === 'ready' ? filterCatalogEntries(state.entries, selectedCategory, searchText) : []),
    [state, selectedCategory, searchText],
  );

  const featuredEntries = useMemo(
    () => {
      if (!online || !ownsCatalog || state.kind !== 'ready' || state.stale) return [];
      return listedFeaturedEntries(state.entries, state.featured).filter(
        entry => catalog.isTrustedLiveEntry?.(entry) === true,
      );
    },
    [catalog, online, ownsCatalog, state],
  );
  const popularPreview = searchText.trim() ? [] :
    featuredEntries.filter(entry => visibleEntries.includes(entry)).slice(0, POPULAR_PREVIEW_LIMIT);
  const popularList = useMemo(() => filterCatalogEntries(featuredEntries, undefined, popularQuery), [featuredEntries, popularQuery]);
  const canRefreshCatalog = section === 'discover' && !showAllPopular && active && focused && online;
  const refreshCatalog = () => {
    const current = liveCatalogRows.current;
    if (
      !mountedRef.current ||
      !activeRef.current ||
      !focusedRef.current ||
      current.catalog !== catalog ||
      current.section !== 'discover' ||
      !current.online ||
      catalogLoadPending.current
    )
      return;
    catalogLoadPending.current = true;
    manualCatalogRefresh.current = catalog;
    setRefreshingCatalog(true);
    setRetryCount(value => value + 1);
  };
  const catalogEntriesByOrigin = useMemo(
    () => uniqueCatalogEntriesByOrigin(
      state.kind === 'ready' && ownsCatalog ? state.entries : [],
    ),
    [ownsCatalog, state],
  );
  const catalogEntriesById = useMemo(
    () => new Map((state.kind === 'ready' && ownsCatalog ? state.entries : []).map(entry => [entry.id, entry])),
    [ownsCatalog, state],
  );
  const favoriteListing = (app: SavedDapp) => {
    const entry = catalogEntriesById.get(app.catalogId);
    const current = entry && savedCatalogApp(entry);
    return current?.key === app.key && current.launchUrl === app.launchUrl ? entry : undefined;
  };
  const favoritesWithKnownTitles = favorites.map(app => ({
    ...app,
    title: favoriteListing(app)?.title,
  }));
  // Compare all favorites in scope, not just the search results.
  const pathsByFavoriteIdentity = new Map<string, Set<string>>();
  for (const app of favoritesWithKnownTitles) {
    const key = personalIdentityKey(app);
    const paths = pathsByFavoriteIdentity.get(key) ?? new Set<string>();
    paths.add(savedPublicPath(app));
    pathsByFavoriteIdentity.set(key, paths);
  }
  const favoriteMatches = favoritesWithKnownTitles.filter(
    app => matchesPersonalQuery(personalQuery, app.origin, app.title, savedPublicPath(app)),
  );
  const recentMatches = recentOrigins
    .map(origin => ({ origin, title: catalogEntriesByOrigin.get(origin)?.title }))
    .filter(app => matchesPersonalQuery(personalQuery, app.origin, app.title));
  const personalMatches = showingRecent ? recentMatches : favoriteMatches;
  const iconViewport = useCatalogViewport(
    catalog,
    JSON.stringify(showAllPopular ? ['popular', popularList.map(entry => entry.id)] :
      section === 'discover' ? [section, popularPreview.map(entry => entry.id), visibleEntries.map(entry => entry.id)] :
        [section, personalMatches.map(app => 'key' in app ? app.key : app.origin)]),
  );
  const catalogIconsActive =
    active && focused && ownsCatalog && !urlSheetOpen && !preparedWebsite;

  const renderPersonalRows = (apps: readonly (PersonalApp | SavedDapp)[]) => apps.map((app, index) => {
    const originLabel = app.title ? `${app.title} · ${app.origin}` : app.origin;
    const saved = 'key' in app ? app : undefined;
    const disambiguatingPath = saved && (pathsByFavoriteIdentity.get(personalIdentityKey(saved))?.size ?? 0) > 1
      ? savedPublicPath(saved) : undefined;
    const identity = disambiguatingPath ? `${originLabel} · ${disambiguatingPath}` : originLabel;
    const rowKey = saved?.key ?? app.origin;
    const listing = saved ? favoriteListing(saved) : catalogEntriesByOrigin.get(app.origin);
    return (
      <DappListRow
        key={iconViewport.rowKey(rowKey)}
        entry={listing ?? personalAppEntry(app)}
        media={listing ? catalog.publicMedia : undefined}
        loadIcon={!!listing && catalogIconsActive && iconViewport.visible(rowKey)}
        // Reading a private list must not send requests to third-party icon hosts.
        online={false}
        onLayout={iconViewport.onRowLayout(rowKey)}
        host={app.title && disambiguatingPath ? app.origin : undefined}
        subtitle={disambiguatingPath ?? (app.title ? app.origin : '')}
        first={index === 0}
        last={index === apps.length - 1}
        styles={styles}
        onSelect={() => {
          if (!matchesFavoriteScope({ scope, section })) return;
          if (showingRecent) {
            const current = liveCatalogRows.current;
            if (!recentHistory || !canEditRecent(recentHistory) || current.catalog !== catalog ||
              !recentHistory.getSnapshot().origins.includes(app.origin)) return;
          }
          prepareWebsite(saved?.launchUrl ?? app.origin);
        }}
        openLabel={t('dapps.website.openInApp')}
        accessibleIdentity={identity}
        disabled={opening}
        trailingAction={showingRecent ? recentHistory && !recent.unavailable ? {
          icon: 'trash',
          label: t('dapps.website.recentRemoveLabel', { origin: app.origin }),
          onPress: () => {
            if (canEditRecent(recentHistory) && recentHistory.getSnapshot().origins.includes(app.origin)) {
              recentHistory.remove(app.origin);
            }
          },
        } : undefined : saved ? {
          icon: 'ellipsis',
          label: t('dapps.catalog.appOptions', { name: disambiguatingPath ? identity : app.title ?? app.origin }),
          onPress: () => openFavoriteMenu(saved),
        } : undefined}
        saved={!!saved}
      />
    );
  });

  const repeatedTitles = useMemo(() => {
    const known = new Set<string>();
    const repeats = new Set<string>();
    if (state.kind === 'ready') {
      for (const { title } of state.entries) {
        const key = title.trim().toLowerCase();
        if (known.has(key)) repeats.add(key);
        known.add(key);
      }
    }
    return repeats;
  }, [state]);

  const renderCatalogRows = (entries: readonly DappCatalogEntry[], group: string) => entries.map((entry, index) => {
    const app = savedCatalogApp(entry);
    const host = repeatedTitles.has(entry.title.trim().toLowerCase()) ? app?.origin.slice('https://'.length) : undefined;
    const identity = host ? entry.title + ' · ' + host : entry.title;
    const key = group + ':' + entry.id;
    return (
      <DappListRow
        key={iconViewport.rowKey(key)}
        first={index === 0}
        last={index === entries.length - 1}
        entry={entry}
        styles={styles}
        media={ownsCatalog ? catalog.publicMedia : undefined}
        loadIcon={catalogIconsActive && iconViewport.visible(key)}
        online={online}
        onLayout={iconViewport.onRowLayout(key)}
        onSelect={() => openCatalogEntry(entry)}
        accessibleIdentity={identity}
        host={host}
        openLabel={t('dapps.website.openInApp')}
        trailingAction={app ? {
          icon: 'ellipsis',
          label: t('dapps.catalog.appOptions', { name: identity }),
          onPress: () => openFavoriteMenu(app),
        } : undefined}
        saved={app !== undefined && isSaved(app)}
      />
    );
  });
  const detailListing = favoriteMenu ? favoriteListing(favoriteMenu.app) : undefined;
  const detailEntry = favoriteMenu
    ? detailListing ?? personalAppEntry({ ...favoriteMenu.app, title: undefined })
    : undefined;
  // The public path shown here is the one stored for launch. The separately
  // labelled origin is the wallet boundary.
  const listedPath = favoriteMenu?.app.launchUrl;
  const detailLaunchUrl = listedPath && listedPath !== favoriteMenu?.app.origin &&
    listedPath !== favoriteMenu?.app.origin + '/' ? listedPath : undefined;
  if ((focused && (resumeCatalogId ?? resumeOrigin) && !handledResume.current) || (openingResume && focused)) {
    return (
      <Screen {...primaryTabScreenProps}>
        <PrimaryTabHeader title={t('nav.dapps')} />
        <ActivityIndicator accessibilityLabel={t('dapps.catalog.loading')} />
      </Screen>
    );
  }
  return (
    <Screen {...primaryTabScreenProps} nativeID={lockFrostSurface.dapps}>
      <PrimaryTabHeader
        title={t(showAllPopular ? 'dapps.catalog.popular' : 'nav.dapps')}
        mark={showAllPopular ? <HeaderActionButton action={{
          label: t('dapps.catalog.backToDiscover'),
          icon: <AppIcon name="arrowLeft" size={20} />,
          onPress: closePopular,
        }} /> : undefined}
      >
        {canRefreshCatalog ? (
          <HeaderActionButton action={headerRefreshAction({
            label: t('dapps.catalog.refresh'),
            onPress: refreshCatalog,
            busy: refreshingCatalog,
            disabled: state.kind === 'loading',
          })} />
        ) : null}
        {!showAllPopular ? <HeaderActionButton action={{
          label: t('dapps.website.customTitle'),
          disabled: opening,
          icon: <AppIcon name="plus" size={20} />,
          onPress: () => {
            websiteEpoch.current += 1;
            handoffEpoch.current += 1;
            urlSheetSessionRef.current += 1;
            urlSheetActiveRef.current = true;
            setWebsiteInput('');
            setWebsiteError(undefined);
            setPreparedWebsite(undefined);
            setUrlSheetOpen(true);
          },
        }} /> : null}
        {showingRecent && recentHistory && !recent.unavailable && recentOrigins.length > 0 ? (
          <HeaderActionButton action={{
            label: t('dapps.website.recentClear'),
            icon: <AppIcon name="listX" size={20} color={styles.dangerGlyph.color} />,
            onPress: requestRecentClear,
            disabled: opening || !active || !focused,
          }} />
        ) : null}
        {section === 'myApps' && onManageConnections ? (
          <HeaderActionButton action={{
            label: t('dapps.catalog.manageConnections'),
            icon: <AppIcon name="settings" size={20} />,
            onPress: onManageConnections,
          }} />
        ) : null}
      </PrimaryTabHeader>
      {!showAllPopular ? (
        <View style={styles.sectionControl}>
          <SegmentedControl<Section>
            options={[
              { value: 'discover', label: t('dapps.catalog.discover') },
              { value: 'myApps', label: t('dapps.catalog.myApps') },
              { value: 'recent', label: t('dapps.catalog.recent') },
            ]}
            value={section}
            onValueChange={changeSection}
            optionRole="tab"
          />
        </View>
      ) : null}
      <ScrollView
        key={showAllPopular ? 'popular' : section}
        onLayout={iconViewport.onViewportLayout}
        onScroll={iconViewport.onScroll}
        scrollEventThrottle={32}
        style={styles.safeArea}
        contentContainerStyle={styles.scrollContent}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        refreshControl={
          canRefreshCatalog ? <RefreshControl refreshing={refreshingCatalog} onRefresh={refreshCatalog} /> : undefined
        }
      >
        <View style={styles.content} onLayout={iconViewport.onContentLayout}>
          <ListQueryHeader style={styles.sectionSearch}>
            <ListSearchField
              label={t(showAllPopular ? 'dapps.catalog.searchPopular' : section === 'discover' ? 'dapps.catalog.search' :
                showingRecent ? 'dapps.catalog.searchRecent' : 'dapps.catalog.searchFavorites')}
              value={showAllPopular ? popularQuery : section === 'discover'
                ? showingInterfaceSample ? sampleQuery : searchText : personalQuery}
              onChangeText={showAllPopular ? setPopularQuery : section === 'discover'
                ? showingInterfaceSample ? setSampleQuery : setSearchText : setPersonalQuery}
              disabled={!showAllPopular && section === 'discover' && (
                state.kind === 'offline' || state.kind === 'error' || (state.kind === 'unavailable' && !showInterfaceSample)
              )}
            />
          </ListQueryHeader>
          {resumeNotice ? (
            <Text accessibilityRole="alert" style={styles.websiteDetail}>
              {t(resumeNotice === 'notListed' ? 'dapps.browser.resumeNotListed' : 'dapps.browser.resumeUnavailable')}
            </Text>
          ) : null}
          {recent.unavailable && recentHistory && section !== 'recent' ? (
            <Text accessibilityLiveRegion="polite" style={styles.websiteDetail}>
              {t('dapps.website.recentUnavailable')}
            </Text>
          ) : null}
          {showAllPopular ? (
            popularList.length > 0 ? renderCatalogRows(popularList, 'popular') : (
              <EmptyCatalog icon="search" title={t(popularQuery.trim() ? 'dapps.catalog.noMatch' : 'dapps.catalog.empty')} styles={styles} />
            )
          ) : section === 'myApps' ? (
            favoriteMatches.length > 0 ? renderPersonalRows(favoriteMatches) : (
              <EmptyCatalog icon={personalQuery.trim() ? 'search' : 'star'}
                title={t(personalQuery.trim() ? 'dapps.catalog.noMatch' : 'dapps.catalog.favoritesEmpty')} styles={styles} />
            )
          ) : showingRecent ? (
            <>
              {recent.unavailable ? (
                <View style={styles.recentRecovery}>
                  <Text accessibilityLiveRegion="polite" style={styles.websiteDetail}>
                    {t('dapps.website.recentUnavailable')}
                  </Text>
                  <NativeButton label={t('dapps.catalog.retry')} onPress={recentHistory?.retry} variant="secondary" />
                </View>
              ) : null}
              {recentMatches.length > 0 ? renderPersonalRows(recentMatches) : !recent.unavailable ? (
                <EmptyCatalog icon={recentOrigins.length ? 'search' : 'history'}
                  title={t(recentOrigins.length ? 'dapps.catalog.noMatch' : 'dapps.website.recentEmpty')} styles={styles} />
              ) : null}
            </>
          ) : (
            <>
              {state.kind === 'ready' ? (
                <>
                  <CatalogCategoryControls
                    allLabel={t('dapps.catalog.all')}
                    categories={categories}
                    categoryExpansion={{
                      expanded: showAllCategories,
                      label: t(showAllCategories ? 'dapps.catalog.fewerCategories' : 'dapps.catalog.moreCategories'),
                      toggle: () => setShowAllCategories(value => !value),
                    }}
                    selectedCategory={selectedCategory}
                    onCategory={setCategory}
                    styles={styles}
                  />
                  {popularPreview.length > 0 ? (
                    <>
                      <View style={styles.sectionHeadingRow}>
                        <Text accessibilityRole="header" style={styles.sectionTitle}>
                          {t('dapps.catalog.popular')}
                        </Text>
                        {featuredEntries.length > POPULAR_PREVIEW_LIMIT ? (
                          <Pressable accessibilityRole="button" accessibilityLabel={t('dapps.catalog.viewAll')}
                            style={styles.viewAllAction} onPress={() => setShowAllPopular(true)}>
                            <Text style={styles.viewAllText}>{t('dapps.catalog.viewAll')}</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <View style={styles.popularGrid} onLayout={iconViewport.onGroupLayout('popular')}>
                        {popularPreview.map(entry => {
                          const host = savedCatalogApp(entry)?.origin.slice('https://'.length);
                          if (!host) return null;
                          return (
                            <Pressable
                              key={iconViewport.rowKey('featured:' + entry.id)}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('dapps.website.openInApp')}: ${entry.title} · ${host}`}
                              style={styles.popularCard}
                              onLayout={iconViewport.onRowLayout('featured:' + entry.id, 'popular')}
                              onPress={() => openCatalogEntry(entry)}
                            >
                              <DappCatalogIcon entry={entry} media={catalog.publicMedia} styles={styles.listIcon}
                                loadWhenVisible={catalogIconsActive && iconViewport.visible('featured:' + entry.id)}
                                online={online} />
                              <View style={styles.appIdentity}>
                                <Text style={styles.appTitle} numberOfLines={2}>{entry.title}</Text>
                                <Text style={styles.appSubtitle}>{host}</Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                      <Text accessibilityRole="header" style={styles.sectionTitle}>
                        {t('dapps.catalog.allApps')}
                      </Text>
                    </>
                  ) : null}
                  {visibleEntries.length > 0 ? (
                    renderCatalogRows(visibleEntries, 'all')
                  ) : (
                    <EmptyCatalog
                      icon="search"
                      title={
                        searchText.trim() || selectedCategory !== undefined
                          ? t('dapps.catalog.noMatch')
                          : t('dapps.catalog.empty')
                      }
                      styles={styles}
                    />
                  )}
                </>
              ) : state.kind === 'offline' ? (
                <EmptyCatalog icon="globe" title={t('dapps.catalog.offline')} styles={styles} />
              ) : state.kind === 'loading' ? (
                <ListLoadingPlaceholder title={t('dapps.catalog.loading')} />
              ) : state.kind === 'unavailable' ? (
                <>
                  <EmptyCatalog icon="globe" title={t('dapps.catalog.unavailable')} styles={styles} />
                  {showInterfaceSample ? (
                    <InterfaceSample
                      category={sampleCategory}
                      entries={interfaceSamples}
                      onCategory={setSampleCategory}
                      onClear={() => setSampleQuery('')}
                      query={sampleQuery}
                      styles={styles}
                      t={t}
                    />
                  ) : null}
                </>
              ) : (
                <EmptyCatalog icon="globe" title={t('dapps.catalog.loadFailed')} styles={styles} />
              )}
            </>
          )}
          <BottomSheet
            variant="content"
            title={t(preparedWebsite ? 'dapps.website.unreviewed' : 'dapps.website.entryTitle')}
            closeDisabled={opening}
            avoidAndroidKeyboard
            keyboardBackFirst={!preparedWebsite}
            closeLabel={t('dapps.website.cancel')}
            onClose={preparedWebsite ? dismissWebsiteReview : closeUrlSheet}
            visible={active && focused && (urlSheetOpen || preparedWebsite !== undefined)}
          >
            <ScrollView
              style={styles.urlEntryScroll}
              contentContainerStyle={preparedWebsite ? styles.urlApprovalContent : styles.urlEntryContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >
              {preparedWebsite ? (
                <>
                  <DappApprovalIntro
                    origin={preparedWebsite.origin}
                    url={preparedWebsite.url}
                    notice={t(openInApp ? 'dapps.website.trustBoundaryInApp' : 'dapps.website.trustBoundary')}
                  />
                  {websiteError === 'openFailed' ? (
                    <Text accessibilityLiveRegion="assertive" style={styles.websiteError}>
                      {t('dapps.website.failed')}
                    </Text>
                  ) : null}
                  {inAppUnavailable ? (
                    <Text style={styles.websiteDetail}>{t('dapps.browser.androidUnavailable')}</Text>
                  ) : null}
                  {openInApp ? (
                    <NativeButton
                      label={t('dapps.website.openInApp')}
                      disabled={opening}
                      onPress={() => {
                        if (!isCurrentWebsiteReview()) return;
                        if (openInApp(preparedWebsite.url) === false) {
                          setWebsiteError('openFailed');
                          return;
                        }
                        dismissWebsiteReview();
                      }}
                      variant="primary"
                    />
                  ) : null}
                  <NativeButton
                    label={opening ? t('dapps.website.opening') : t('dapps.website.confirm')}
                    disabled={opening}
                    onPress={() => {
                      confirmWebsite();
                    }}
                    variant={openInApp ? 'secondary' : 'primary'}
                  />
                  <NativeButton
                    label={t('dapps.website.cancel')}
                    disabled={opening}
                    onPress={dismissWebsiteReview}
                    variant="secondary"
                  />
                </>
              ) : (
                <>
                  <View style={[styles.searchField, styles.urlEntryField]}>
                    <AppIcon name="globe" size={18} color={styles.searchGlyph.color} />
                    <TextInput
                      accessibilityLabel={t('dapps.website.input')}
                      autoFocus keyboardType="url" autoCapitalize="none" autoCorrect={false} spellCheck={false}
                      value={websiteInput} onChangeText={changeWebsiteInput}
                      onSubmitEditing={submitUrlSheet} returnKeyType="go"
                      placeholder={t('dapps.website.placeholder')} placeholderTextColor={styles.searchGlyph.color}
                      style={styles.searchInput}
                    />
                    {readClipboardText ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={t('dapps.website.paste')}
                        onPress={pasteWebsite} style={styles.headerIcon}>
                        <AppIcon name="clipboard" size={20} color={styles.searchGlyph.color} />
                      </Pressable>
                    ) : null}
                  </View>
                  {websiteError === 'invalid' || websiteError === 'pasteFailed' ? (
                    <Text accessibilityLiveRegion="assertive" style={styles.websiteError}>
                      {t(websiteError === 'invalid' ? 'dapps.website.invalid' : 'dapps.website.pasteFailed')}
                    </Text>
                  ) : null}
                  <NativeButton
                    appearance="interface-flow"
                    size="lg"
                    label={t('dapps.website.preview')}
                    disabled={opening || !websiteInput.trim()}
                    onPress={submitUrlSheet}
                    variant="primary"
                  />
                </>
              )}
            </ScrollView>
          </BottomSheet>
          {favoriteMenu && detailEntry && matchesFavoriteScope(favoriteMenu) && active && focused ? (
            <BottomSheet animateUserClose visible variant="content" presentationKey={favoriteMenu.app.origin} title={detailEntry.title}
              closeLabel={t('dapps.website.cancel')} onClose={dismissFavoriteMenu}>
              <ScrollView style={styles.urlEntryScroll} contentContainerStyle={styles.urlSheet}>
                <View style={styles.urlSheetHeader}>
                  <DappCatalogIcon entry={detailEntry} media={detailListing ? catalog.publicMedia : undefined} styles={styles.listIcon} />
                  <View style={styles.sheetHeaderTitle}>
                    <Text style={styles.websiteDetail}>{t('dapps.details.siteOrigin')}</Text>
                    <Text selectable style={styles.websiteOrigin}>{favoriteMenu.app.origin}</Text>
                  </View>
                </View>
                {detailEntry.category ? (
                  <View>
                    <Text style={styles.websiteDetail}>{t('dapps.details.category')}</Text>
                    <Text style={styles.websiteOrigin}>{detailEntry.category}</Text>
                  </View>
                ) : null}
                {detailEntry.description ? <Text style={styles.websiteDetail}>{detailEntry.description}</Text> : null}
                {detailLaunchUrl ? (
                  <View>
                    <Text style={styles.websiteDetail}>{t('dapps.details.launchDestination')}</Text>
                    <Text selectable style={styles.websiteOrigin}>{detailLaunchUrl}</Text>
                  </View>
                ) : null}
                <NativeButton
                  label={t(isSaved(favoriteMenu.app) ? 'dapps.catalog.removeFavorite' : 'dapps.catalog.addFavorite')}
                  onPress={() => toggleFavorite(favoriteMenu)}
                  variant="secondary"
                />
              </ScrollView>
            </BottomSheet>
          ) : null}
          {clearRequest && clearRequest.history === recentHistory && showingRecent && active && focused ? (
            <BottomSheet visible variant="content" title={t('dapps.website.recentClearTitle')}
              closeLabel={t('dapps.website.recentClearCancel')} onClose={dismissRecentClear}
              renderBody={dismiss => (
              <ScrollView style={styles.urlEntryScroll} contentContainerStyle={styles.urlSheet}>
                <Text style={styles.websiteDetail}>{t('dapps.website.recentClearNotice')}</Text>
                <NativeButton
                  label={t('dapps.website.recentClearCancel')}
                  onPress={dismiss}
                  variant="secondary"
                />
                <NativeButton
                  label={t('dapps.website.recentClearConfirm')}
                  onPress={() => {
                    if (currentClearRequest.current !== clearRequest || !canEditRecent(clearRequest.history)) return;
                    const latest = clearRequest.history.getSnapshot();
                    dismissRecentClear();
                    if (!latest.unavailable && latest.origins.length > 0) clearRequest.history.clear();
                  }}
                  variant="danger"
                />
              </ScrollView>
              )} />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

type Styles = ReturnType<typeof createStyles>;

function CatalogCategoryControls({
  allLabel, categories, selectedCategory, onCategory, categoryExpansion, styles,
}: Readonly<{
  allLabel: string;
  categories: readonly string[];
  selectedCategory: string | undefined;
  onCategory: (value: string | undefined) => void;
  categoryExpansion?: Readonly<{ expanded: boolean; label: string; toggle: () => void }>;
  styles: Styles;
}>) {
  const canExpand = categoryExpansion !== undefined && categories.length > CATEGORY_PREVIEW_LIMIT;
  const firstCategories = categories.slice(0, CATEGORY_PREVIEW_LIMIT);
  const compactCategories = selectedCategory && !firstCategories.includes(selectedCategory)
    ? [...firstCategories.slice(0, -1), selectedCategory]
    : firstCategories;
  const shownCategories = canExpand && !categoryExpansion.expanded ? compactCategories : categories;
  return categories.length > 0 ? (
    <View style={styles.categories}>
      {[undefined, ...shownCategories].map(item => (
        <SelectableChip
          key={item === undefined ? 'all' : `category:${item}`}
          label={item ?? allLabel}
          selected={selectedCategory === item}
          appearance="filter"
          onPress={() => onCategory(item)}
        />
      ))}
      {canExpand ? (
        <SelectableChip label={categoryExpansion.label} selected={categoryExpansion.expanded}
          appearance="filter" onPress={categoryExpansion.toggle} />
      ) : null}
    </View>
  ) : null;
}

function EmptyCatalog({
  icon,
  title,
  styles,
}: Readonly<{ icon: 'globe' | 'history' | 'search' | 'star'; title: string; styles: Styles }>) {
  return (
    <View style={styles.emptyCatalog}>
      <AppIcon name={icon} size={32} color={styles.emptyGlyph.color} />
      <Text style={styles.emptyText}>{title}</Text>
    </View>
  );
}

function InterfaceSample({
  entries,
  query,
  category,
  onCategory,
  onClear,
  styles,
  t,
}: Readonly<{
  entries: readonly DappCatalogEntry[];
  query: string;
  category: string | undefined;
  onCategory: (value: string | undefined) => void;
  onClear: () => void;
  styles: Styles;
  t: (key: string) => string;
}>) {
  const categories = catalogCategories(entries);
  const selectedCategory = category !== undefined && categories.includes(category) ? category : undefined;
  const visibleEntries = filterCatalogEntries(entries, selectedCategory, query);

  return (
    <>
      <Text style={styles.previewNotice}>{t('dapps.catalog.previewNotice')}</Text>
      <CatalogCategoryControls
        allLabel={t('dapps.catalog.all')}
        categories={categories}
        selectedCategory={selectedCategory}
        onCategory={onCategory}
        styles={styles}
      />
      {visibleEntries.length > 0 ? (
        visibleEntries.map(entry => <DappListRow key={entry.id} entry={entry} styles={styles} />)
      ) : (
        <EmptyCatalog icon="search" title={t('dapps.catalog.noMatch')} styles={styles} />
      )}
      <NativeButton label={t('dapps.catalog.previewClear')} onPress={onClear} variant="primary" />
    </>
  );
}
