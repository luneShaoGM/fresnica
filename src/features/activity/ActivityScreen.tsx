import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import {
  loadHistoryHead,
  backfillHistory,
  mergeHistoryEntries,
  type HistoryWindow,
} from '@capabilities/history/loadHistoryWindow';
import { isPathSwap } from '@capabilities/history/pathPaymentHistory';
import { isDustHistory, isNormallyHiddenHistory } from '@capabilities/history/historyDisplayVisibility';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, FlatList, Text, View } from 'react-native';

import { AccountIdentityCard, Screen } from '@ui/components';
import { PrimaryTabHeader, primaryTabScreenProps } from '@ui/components/Header';
import { AppIcon } from '@ui/components/AppIcon';
import { WalletAvatarFrame } from '@ui/components/WalletAvatarFrame';
import { ActivityFiltersSheet } from './ActivityFiltersSheet';
import { matchesActivityQuantity, type ActivityQuantityFilter } from './activityQuantityFilter';
import { activityDateLabel, localActivityDay } from './activityDate';
import type { ActivityLocalSwap } from './activityLocalSwap';
import { renderActivityAmount, renderActivityIdentity, renderActivityListItem } from './activityListItem';
import { ActivityAccountAvatar, ActivitySymbol } from './ActivityAvatar';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { TokenAssetPair } from '../assets/TokenAssetPair';
import { NativeButton } from '@ui/components/NativeButton';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { HeaderActionButton, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type { ClaimableProduct } from '@capabilities/claimable/createClaimableProduct';
import { displayedClaimable, type ClaimRisk } from '@capabilities/claimable/records';
import type { AccountRecord } from '@capabilities/account/types';
import {
  cacheHistoryOnlineEntriesBestEffort,
  clearHistoryCacheBestEffort,
  readHistoryCacheSnapshotBestEffort,
  type HistoryProductDependencies,
} from '@capabilities/history/HistoryCacheHydration';
import { loadHistoryPage } from '@capabilities/history/loadHistoryPage';
import type { HistoryEntry } from '@capabilities/history/types';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../locale';
import { matchesActivityFilter, matchesActivitySearch, type ActivityFilter } from './activityList';
import { entryAssetIdentities, visibleByAssetPreference } from './activityAssetVisibility';
import {
  appendActivityHistoryPage,
  createActivityReadyState,
  createCachedActivityReadyState,
  failActivityLoadMore,
  failActivityRefresh,
  startActivityLoadMore,
  startActivityRefresh,
  type ActivityReadyState,
} from './activityReadModel';
import { activityAvatarSize, createStyles } from './styles';
import { activityRowPresentation, type ActivityIdentityNames } from './activityRowPresentation';

type ActivityLoadMode = 'hydrate' | 'refresh' | 'revalidate';

type ActivityState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'inactive' }>
  | Readonly<{ kind: 'unsupported-account' }>
  | Readonly<{ kind: 'offline-empty' }>
  | Readonly<{ kind: 'ready' } & ActivityReadyState>;

type Props = Readonly<{
  account: AccountRecord;
  dependencies: HistoryProductDependencies;
  claimables?: ClaimableProduct;
  active: boolean;
  onOpenOperation: (operationId: string) => void;
  onManualRefresh: () => Promise<unknown>;
  invalidationRevision: number;
  identityNames?: ActivityIdentityNames;
}>;

export function ActivityScreen({
  account,
  dependencies,
  claimables,
  active,
  onOpenOperation,
  onManualRefresh,
  invalidationRevision,
  identityNames,
}: Props) {
  const { formatNumber, locale, t } = useLocalization();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [state, setState] = useState<ActivityState>({ kind: 'loading' });
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [headReadPending, setHeadReadPending] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [hiddenAssets, setHiddenAssets] = useState<ReadonlySet<string>>(new Set());
  const [showFailed, setShowFailed] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [quantityFilter, setQuantityFilter] = useState<ActivityQuantityFilter>({});
  const [calendarNow, setCalendarNow] = useState(new Date());
  const [hideDust, setHideDust] = useState(true);
  const requestVersion = useRef(0);
  const hasHydrated = useRef(false);
  const headReadMode = useRef<ActivityLoadMode | undefined>(undefined);
  const currentState = useRef<ActivityState>(state);
  const backfill = useRef<{ version: number; stop: boolean } | undefined>(undefined);
  const continuation = useRef<HistoryWindow | undefined>(undefined);
  const unverifiedTail = useRef<readonly HistoryEntry[] | undefined>(undefined);
  const queuedRevalidation = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const didScroll = useRef(false);
  const endReachedCursor = useRef<string | undefined>(undefined);
  currentState.current = state;

  useEffect(() => {
    hasHydrated.current = false;
    setState({ kind: 'loading' });
    didScroll.current = false;
    endReachedCursor.current = undefined;
    continuation.current = undefined;
    unverifiedTail.current = undefined;
    setFilter('all');
    setSearchText('');
    setShowHidden(false);
    setHideDust(true);
    setHiddenAssets(new Set());
    setShowFailed(false);
    setFiltersOpen(false);
    setQuantityFilter({});
  }, [account.address, account.networkId]);

  useEffect(() => {
    if (!active) {
      setFiltersOpen(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const updateDay = () => {
      const now = new Date();
      setCalendarNow(now);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(updateDay, Math.min(60_000, midnight.getTime() - now.getTime() + 20));
    };
    updateDay();
    return () => clearTimeout(timer);
  }, [active]);

  const loadInitial = useCallback(
    (mode: ActivityLoadMode, beforeLoad?: () => Promise<unknown>) => {
      if (mode === 'revalidate' && headReadMode.current) {
        queuedRevalidation.current = true;
        return;
      }
      if (backfill.current) backfill.current.stop = true;
      const version = requestVersion.current + 1;
      requestVersion.current = version;
      headReadMode.current = mode;
      setHeadReadPending(mode !== 'revalidate');

      const snapshot = mode === 'hydrate' ? readHistoryCacheSnapshotBestEffort(dependencies, account) : undefined;
      const previousState = currentState.current;
      const cached =
        mode === 'hydrate'
          ? (snapshot?.entries ?? [])
          : (unverifiedTail.current ?? (previousState.kind === 'ready' ? previousState.entries : []));
      if (mode === 'hydrate') {
        setState(snapshot ? { kind: 'ready', ...createCachedActivityReadyState(snapshot) } : { kind: 'loading' });
      } else if (mode === 'revalidate') {
        setState(current =>
          current.kind === 'ready' && (current.loadingMore || current.refreshing)
            ? { ...current, loadingMore: false, refreshing: false }
            : current,
        );
      } else {
        setState(current => (current.kind === 'ready' ? { kind: 'ready', ...startActivityRefresh(current) } : current));
      }

      const before = beforeLoad
        ? Promise.resolve()
            .then(beforeLoad)
            .catch(() => undefined)
        : Promise.resolve();

      void before
        .then(() => {
          if (requestVersion.current !== version) return;
          return loadHistoryHead(dependencies, account, cached, () => requestVersion.current === version);
        })
        .then(window => {
          if (!window || requestVersion.current !== version) return;
          const page = window.page;

          switch (page.status) {
            case 'inactive':
              unverifiedTail.current = undefined;
              clearHistoryCacheBestEffort(dependencies, account);
              setState(current => (current.kind === 'inactive' ? current : { kind: 'inactive' }));
              return;
            case 'unsupported-account':
              unverifiedTail.current = undefined;
              setState(current => (current.kind === 'unsupported-account' ? current : { kind: 'unsupported-account' }));
              return;
            case 'active': {
              const previous = currentState.current;
              const hadUnverifiedTail = unverifiedTail.current !== undefined;
              if (window.missingCacheOverlap || (hadUnverifiedTail && page.entries.length === 0)) {
                // Keep the last verified anchor for retries, even when the new rows now lead the displayed list.
                unverifiedTail.current = cached;
                continuation.current = undefined;
                const entries = mergeHistoryEntries(
                  page.entries,
                  !hadUnverifiedTail || previous.kind !== 'ready' ? cached : previous.entries,
                );
                setState({
                  kind: 'ready',
                  ...createActivityReadyState(
                    { entries },
                    snapshot?.lastSuccessfulHorizonUpdateAt ??
                      (previous.kind === 'ready' ? previous.lastSuccessfulHorizonUpdateAt : undefined),
                  ),
                  source: mode === 'hydrate' ? 'cache' : previous.kind === 'ready' ? previous.source : 'online',
                  stale: true,
                  refreshFailed: true,
                });
                return;
              }
              unverifiedTail.current = undefined;
              const updatedAt = dependencies.now();
              cacheHistoryOnlineEntriesBestEffort(dependencies, account, page.entries, updatedAt);
              const connectedOnlineTail =
                !hadUnverifiedTail &&
                mode !== 'hydrate' &&
                previous.kind === 'ready' &&
                previous.source === 'online' &&
                page.entries.some(entry => entry.id === previous.entries[0]?.id);
              const unchanged =
                connectedOnlineTail &&
                window.headCursor === previous.acceptedCursors[0] &&
                (window.headCursor !== undefined || window.headEntries.length === previous.entries.length) &&
                JSON.stringify(window.headEntries) ===
                  JSON.stringify(previous.entries.slice(0, window.headEntries.length));
              let fill: HistoryWindow | undefined = window;
              if (connectedOnlineTail) {
                const saved = continuation.current;
                fill =
                  saved && saved.page.status === 'active' && saved.page.nextCursor === previous.nextCursor
                    ? {
                        ...saved,
                        page: {
                          status: 'active',
                          entries: page.entries,
                          ...(previous.nextCursor ? { nextCursor: previous.nextCursor } : {}),
                        },
                      }
                    : undefined;
              }
              if (mode === 'revalidate' && unchanged && !previous.stale && !previous.refreshFailed) {
                // No state write: keep loaded pages, cursor, scroll and button appearance.
              } else if (connectedOnlineTail) {
                setState({
                  ...previous,
                  kind: 'ready',
                  entries: mergeHistoryEntries(page.entries, previous.entries),
                  acceptedCursors: window.headCursor
                    ? [window.headCursor, ...previous.acceptedCursors]
                    : previous.acceptedCursors,
                  stale: false,
                  refreshFailed: false,
                  refreshing: false,
                  lastSuccessfulHorizonUpdateAt: updatedAt,
                });
              } else {
                const ready = createActivityReadyState(page, updatedAt);
                setState({ kind: 'ready', ...ready, acceptedCursors: window.headCursor ? [window.headCursor] : [] });
              }
              if (fill && fill.freshCount < 500 && fill.page.status === 'active' && fill.page.nextCursor) {
                const progress = fill;
                continuation.current = progress;
                const owner = { version, stop: false };
                backfill.current = owner;
                let accumulated = page.entries;
                let freshCount = progress.freshCount;
                void backfillHistory(
                  dependencies,
                  account,
                  progress,
                  () => !owner.stop && requestVersion.current === version,
                  (cursor, nextPage) => {
                    if (owner.stop || requestVersion.current !== version) return;
                    const updated = dependencies.now();
                    accumulated = mergeHistoryEntries(nextPage.entries, accumulated);
                    freshCount += nextPage.entries.length;
                    continuation.current = { ...progress, page: { ...nextPage, entries: accumulated }, freshCount };
                    cacheHistoryOnlineEntriesBestEffort(dependencies, account, accumulated, updated);
                    setState(current => {
                      if (
                        requestVersion.current !== version ||
                        current.kind !== 'ready' ||
                        current.nextCursor !== cursor
                      )
                        return current;
                      return { kind: 'ready', ...appendActivityHistoryPage(current, cursor, nextPage, updated) };
                    });
                  },
                )
                  .catch(() => {
                    if (requestVersion.current === version && !owner.stop)
                      setState(current => (current.kind === 'ready' ? { ...current, loadMoreFailed: true } : current));
                  })
                  .finally(() => {
                    if (backfill.current === owner) {
                      backfill.current = undefined;
                      if (
                        continuation.current &&
                        (continuation.current.freshCount >= 500 ||
                          (continuation.current.page.status === 'active' && !continuation.current.page.nextCursor))
                      )
                        continuation.current = undefined;
                    }
                  });
              }
              return;
            }
          }
        })
        .catch(() => {
          if (requestVersion.current !== version) {
            return;
          }
          setState(current =>
            current.kind === 'ready'
              ? { kind: 'ready', ...failActivityRefresh(current), stale: mode === 'revalidate' || current.stale }
              : { kind: 'offline-empty' },
          );
        })
        .finally(() => {
          if (requestVersion.current === version) {
            headReadMode.current = undefined;
            setHeadReadPending(false);
            if (queuedRevalidation.current && activeRef.current) {
              queuedRevalidation.current = false;
              loadInitial('revalidate');
            }
          }
        });
    },
    [account, dependencies],
  );

  useEffect(() => {
    if (!active) return;
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      if (backfill.current) backfill.current.stop = true;
      requestVersion.current += 1;
      headReadMode.current = undefined;
      queuedRevalidation.current = false;
    };
  }, [active, loadInitial]);

  useEffect(() => {
    if (!active) return;
    const mode: ActivityLoadMode = hasHydrated.current ? 'revalidate' : 'hydrate';
    hasHydrated.current = true;
    loadInitial(mode);
  }, [active, invalidationRevision, loadInitial]);

  const loadMore = useCallback(() => {
    if (backfill.current) return;
    if (
      headReadMode.current ||
      state.kind !== 'ready' ||
      state.source !== 'online' ||
      state.stale ||
      state.loadingMore ||
      state.refreshing ||
      state.nextCursor === undefined
    ) {
      return;
    }

    const version = requestVersion.current;
    const cursor = state.nextCursor;
    setState({ kind: 'ready', ...startActivityLoadMore(state) });

    void loadHistoryPage(dependencies, account, { cursor })
      .then(page => {
        if (requestVersion.current !== version) {
          return;
        }

        if (page.status !== 'active') {
          setState(current =>
            current.kind === 'ready' ? { kind: 'ready', ...failActivityLoadMore(current) } : current,
          );
          return;
        }

        const updatedAt = dependencies.now();
        const next = appendActivityHistoryPage(state, cursor, page, updatedAt);
        if (!next.loadMoreFailed) {
          cacheHistoryOnlineEntriesBestEffort(dependencies, account, next.entries, updatedAt);
        }
        setState({ kind: 'ready', ...next });
      })
      .catch(() => {
        if (requestVersion.current === version) {
          setState(current =>
            current.kind === 'ready' ? { kind: 'ready', ...failActivityLoadMore(current) } : current,
          );
        }
      });
  }, [account, dependencies, state]);

  const [claimableRisk, setClaimableRisk] = useState<Readonly<{
    product: ClaimableProduct;
    accountId: string;
    networkId: string;
    address: string;
    risk: ReadonlyMap<string, ClaimRisk>;
  }>>();
  const retryClaimableRisk = useRef<(() => void) | undefined>(undefined);
  const hasRelevantClaimableRows = state.kind === 'ready' && state.entries.some(
    entry => (entry.kind === 'claimable-create' || entry.kind === 'claimable-reference') && !!entry.balanceId,
  );
  useEffect(() => {
    if (!active || !claimables || !hasRelevantClaimableRows || account.hidden ||
        account.identityKind !== 'classic' || account.networkId !== claimables.networkId) return;
    let current = true;
    const apply = ({ snapshot }: Awaited<ReturnType<ClaimableProduct['refresh']>>) => {
      if (!current || snapshot.networkId !== account.networkId || snapshot.address !== account.address) return;
      const risk = new Map(snapshot.records.map(record => [
        record.id.toLowerCase(),
        displayedClaimable(record, Math.floor(snapshot.savedAt / 1000), {
          userSpam: claimables.userSpam(account, record.id),
        }).risk,
      ]));
      setClaimableRisk({ product: claimables, accountId: account.id, networkId: account.networkId, address: account.address, risk });
    };
    try {
      const cached = claimables.readCached(account);
      if (cached) apply(cached);
    } catch {
      // No risk snapshot: apply relationship/history rules only.
    }
    let generation = 0;
    const refreshRisk = (force: boolean) => {
      const request = ++generation;
      void Promise.resolve()
        .then(() => current && request === generation ? claimables.refresh(account, force) : undefined)
        .then(result => { if (result && request === generation) apply(result); })
        .catch(() => undefined);
    };
    retryClaimableRisk.current = () => refreshRisk(true);
    refreshRisk(false);
    return () => {
      current = false;
      retryClaimableRisk.current = undefined;
    };
  }, [account, active, claimables, hasRelevantClaimableRows, invalidationRevision]);

  const visibleEntries = useMemo(() => {
    if (state.kind !== 'ready') {
      return [];
    }

    const risk = claimableRisk?.product === claimables && claimableRisk?.accountId === account.id &&
      claimableRisk.networkId === account.networkId && claimableRisk.address === account.address
      ? claimableRisk.risk : undefined;
    return state.entries.filter(
      entry =>
        visibleByAssetPreference(entry, hiddenAssets, showHidden) &&
        (showHidden || !isNormallyHiddenHistory(entry, account.address, risk)) &&
        (!hideDust || !isDustHistory(entry)) &&
        (entry.kind !== 'failed' || showFailed || filter === 'failed') &&
        matchesActivityFilter(entry, filter) &&
        (filter !== 'other' || (entry.kind !== 'offer' && entry.kind !== 'liquidity-pool')) &&
        (filter !== 'payments' || entry.kind !== 'path-payment' || !isPathSwap(entry)) &&
        matchesActivityQuantity(entry, quantityFilter) &&
        matchesActivitySearch(entry, searchText, t, formatNumber, identityNames),
    );
  }, [
    account.address,
    account.id,
    account.networkId,
    claimables,
    claimableRisk,
    filter,
    formatNumber,
    hiddenAssets,
    hideDust,
    identityNames,
    quantityFilter,
    searchText,
    showFailed,
    showHidden,
    state,
    t,
  ]);

  const selectableAssets = useMemo(() => {
    if (state.kind !== 'ready') return [];
    const identities = new Set([...state.entries.flatMap(entryAssetIdentities), ...hiddenAssets]);
    return [...identities].sort();
  }, [hiddenAssets, state]);

  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone,
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [locale, timeZone],
  );
  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    [locale, timeZone],
  );

  const refreshing = headReadMode.current === 'refresh';
  const manualRefresh = () => {
    if (!activeRef.current || state.kind === 'loading') return;
    if (headReadMode.current && headReadMode.current !== 'revalidate') return;
    retryClaimableRisk.current?.();
    loadInitial('refresh', onManualRefresh);
  };

  const contentProps = {
    now: calendarNow,
    dateFormatter,
    entries: visibleEntries,
    identityNames,
    avatarActive: active,
    formatNumber,
    onLoadMore: loadMore,
    headReadPending,
    onOpenOperation,
    state,
    styles,
    t,
    timeFormatter,
    indicatorColor: theme.colors.actionPrimaryPressed,
  };
  return (
    <Screen nativeID={lockFrostSurface.activity} {...primaryTabScreenProps}>
      <PrimaryTabHeader title={t('activity.title')}>
        <HeaderActionButton action={headerRefreshAction({
          label: t('activity.refresh'),
          onPress: manualRefresh,
          busy: headReadPending || refreshing,
          disabled: !active || state.kind === 'loading',
        })} />
        <Pressable
          accessibilityLabel={t('activity.filters.title')}
          accessibilityRole="button"
          accessibilityState={{ expanded: filtersOpen }}
          onPress={() => setFiltersOpen(true)}
          style={({ pressed }) => [styles.headerControl, (pressed || filtersOpen) && styles.headerControlFeedback]}
        >
          <AppIcon name="listFilter" size={20} />
        </Pressable>
      </PrimaryTabHeader>

      {renderActivityEntries({
        now: calendarNow, locale, dateFormatter, timeFormatter, identityNames, avatarActive: active,
        formatNumber, onOpenOperation, styles, t, entries: state.kind === 'ready' ? visibleEntries : [],
        refreshControl: <RefreshControl refreshing={refreshing} onRefresh={manualRefresh} tintColor={theme.colors.actionPrimaryPressed} />,
        onScrollBeginDrag: () => {
          didScroll.current = true;
          endReachedCursor.current = undefined;
        },
        onScroll: ({ nativeEvent }) => {
          if (!didScroll.current || state.kind !== 'ready' || !state.nextCursor || endReachedCursor.current === state.nextCursor) return;
          const { contentOffset, layoutMeasurement, contentSize } = nativeEvent;
          if (contentOffset.y > 8 && contentOffset.y + layoutMeasurement.height >= contentSize.height - 120) {
            endReachedCursor.current = state.nextCursor;
            loadMore();
          }
        },
        ListHeaderComponent: <>
            <ListQueryHeader style={styles.controls}>
              <ListSearchField
                accessibilityHint={t('activity.searchHint')}
                label={t('activity.searchLabel')}
                onChangeText={setSearchText}
                placeholder={t('activity.searchPlaceholder')}
                value={searchText}
              />
              {hideDust ||
              filter !== 'all' ||
              showHidden ||
              showFailed ||
              hiddenAssets.size > 0 ||
              Object.values(quantityFilter).some(Boolean) ? (
                <View style={styles.activeFilters}>
                  {hideDust ? (
                    <SelectableChip
                      accessibilityLabel={t('activity.filters.revealDust')}
                      appearance="filter"
                      label={t('activity.filters.dustActive') + ' ×'}
                      onPress={() => setHideDust(false)}
                      selected
                    />
                  ) : null}
                  {filter !== 'all' ? (
                    <SelectableChip
                      accessibilityLabel={t('activity.filters.clearType')}
                      appearance="filter"
                      label={t(`activity.filter.${filter}`) + ' ×'}
                      onPress={() => setFilter('all')}
                      selected
                    />
                  ) : null}
                  {showHidden ? (
                    <SelectableChip
                      accessibilityLabel={t('activity.filters.clearHidden')}
                      appearance="filter"
                      label={t('activity.visibility.showMarked') + ' ×'}
                      onPress={() => setShowHidden(false)}
                      selected
                    />
                  ) : null}
                  {showFailed ? (
                    <SelectableChip
                      accessibilityLabel={t('activity.filters.clearFailed')}
                      appearance="filter"
                      label={t('activity.filters.showFailed') + ' ×'}
                      onPress={() => setShowFailed(false)}
                      selected
                    />
                  ) : null}
                  {(['direction', 'asset', 'comparison', 'amount'] as const).map(key => {
                    const value = quantityFilter[key];
                    if (!value) return null;
                    const label =
                      key === 'asset'
                        ? value === 'native:XLM'
                          ? 'XLM'
                          : (JSON.parse(value) as string[]).join(' · ')
                        : key === 'amount'
                          ? value
                          : t(`activity.filters.${value}`);
                    return (
                      <SelectableChip
                        key={key}
                        accessibilityLabel={t('activity.filters.remove', { filter: label })}
                        appearance="filter"
                        label={label + ' ×'}
                        onPress={() => setQuantityFilter(current => ({ ...current, [key]: undefined }))}
                        selected
                      />
                    );
                  })}
                  {hiddenAssets.size > 0 ? (
                    <SelectableChip
                      accessibilityLabel={t('activity.filters.editHidden')}
                      appearance="filter"
                      label={t('activity.filters.hiddenCount', { count: hiddenAssets.size })}
                      onPress={() => setFiltersOpen(true)}
                      selected
                    />
                  ) : null}
                </View>
              ) : null}
            </ListQueryHeader>
            <ActivityContent {...contentProps} listChrome="header" />
          </>,
        ListFooterComponent: <ActivityContent {...contentProps} listChrome="footer" />,
      })}
      {filtersOpen ? (
        <ActivityFiltersSheet
          initial={{ type: filter, showHidden, showFailed, hideDust, hiddenAssets, quantity: quantityFilter }}
          assets={selectableAssets}
          onClose={() => setFiltersOpen(false)}
          onApply={value => {
            setFilter(value.type);
            setShowHidden(value.showHidden);
            setHideDust(value.hideDust);
            setShowFailed(value.showFailed);
            setHiddenAssets(value.hiddenAssets);
            setQuantityFilter(value.quantity);
            setFiltersOpen(false);
          }}
        />
      ) : null}
    </Screen>
  );
}

type Styles = ReturnType<typeof createStyles>;
type Translate = ReturnType<typeof useLocalization>['t'];
type FormatNumber = ReturnType<typeof useLocalization>['formatNumber'];

type ActivityEntriesProps = Readonly<{
  entries: readonly HistoryEntry[];
  localSwaps?: ReadonlyMap<string, ActivityLocalSwap>;
  avatarActive?: boolean;
  now: Date;
  locale: string;
  dateFormatter?: Intl.DateTimeFormat;
  timeFormatter?: Intl.DateTimeFormat;
  identityNames?: ActivityIdentityNames;
  formatNumber: FormatNumber;
  onOpenOperation: (operationId: string) => void;
  t: Translate;
  styles: Styles;
}> & Pick<React.ComponentProps<typeof FlatList<HistoryEntry>>,
  'ListHeaderComponent' | 'ListFooterComponent' | 'refreshControl' | 'onScroll' | 'onScrollBeginDrag'
>;

export function renderActivityEntries({
  entries, localSwaps, avatarActive = false, now, locale, dateFormatter, timeFormatter, identityNames,
  formatNumber, onOpenOperation, t, styles, ...scrollProps
}: ActivityEntriesProps) {
  const dates = dateFormatter ?? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' });
  const times = timeFormatter ?? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <FlatList
      {...scrollProps}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={100}
      data={entries}
      keyExtractor={entry => entry.id}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      initialNumToRender={8}
      maxToRenderPerBatch={4}
      windowSize={3}
      renderItem={({ item, index }) => (
        <>
          {renderEntries(
            [item], t, formatNumber, dates, times, onOpenOperation, styles, identityNames, now, avatarActive,
            index > 0 ? localActivityDay(new Date(entries[index - 1].occurredAt)) : '',
            entries[index + 1] ? localActivityDay(new Date(entries[index + 1].occurredAt)) : '',
            localSwaps,
          )}
        </>
      )}
    />
  );
}

type ActivityContentProps = Readonly<{
  listChrome?: 'header' | 'footer';
  avatarActive?: boolean;
  now?: Date;
  state: ActivityState;
  entries: readonly HistoryEntry[];
  identityNames?: ActivityIdentityNames;
  onLoadMore: () => void;
  headReadPending?: boolean;
  onOpenOperation: (operationId: string) => void;
  t: Translate;
  formatNumber: FormatNumber;
  dateFormatter: Intl.DateTimeFormat;
  timeFormatter: Intl.DateTimeFormat;
  indicatorColor: string;
  styles: Styles;
}>;

export function ActivityContent({
  listChrome,
  avatarActive = false,
  now = new Date(),
  state,
  entries,
  identityNames,
  onLoadMore,
  headReadPending = false,
  onOpenOperation,
  t,
  formatNumber,
  dateFormatter,
  timeFormatter,
  indicatorColor,
  styles,
}: ActivityContentProps) {
  if (listChrome === 'footer' && state.kind !== 'ready') return null;
  switch (state.kind) {
    case 'loading':
      return (
        <ListLoadingPlaceholder
          title={t('activity.state.loadingTitle')}
          message={t('activity.state.loadingMessage')}
        />
      );
    case 'inactive':
      return (
        <StatePanel
          message={t('activity.state.inactiveMessage')}
          styles={styles}
          title={t('activity.state.inactiveTitle')}
        />
      );
    case 'unsupported-account':
      return (
        <StatePanel
          message={t('activity.state.unsupportedMessage')}
          styles={styles}
          title={t('activity.state.unsupportedTitle')}
        />
      );
    case 'offline-empty':
      return (
        <StatePanel
          message={t('activity.state.offlineEmptyMessage')}
          styles={styles}
          title={t('activity.state.offlineEmptyTitle')}
        />
      );
    case 'ready': {
      const freshnessNotice = state.refreshFailed
        ? t('activity.refreshNotice.failed')
        : state.stale && !state.refreshing
          ? t('activity.refreshNotice.stale')
          : undefined;
      const cacheStatus = freshnessNotice ? <Text style={styles.loadMoreError}>{freshnessNotice}</Text> : null;

      const paginationDisabled = headReadPending || state.loadingMore || state.refreshing || state.stale;
      const loadMoreAction =
        state.nextCursor !== undefined ? (
          <Pressable
            accessibilityLabel={t('activity.loadOlder')}
            accessibilityRole="button"
            accessibilityState={{ disabled: paginationDisabled, busy: headReadPending || state.loadingMore }}
            disabled={paginationDisabled}
            onPress={onLoadMore}
            style={({ pressed }) => [
              styles.loadMoreButton,
              pressed ? styles.pressed : undefined,
              paginationDisabled ? styles.disabled : undefined,
            ]}
          >
            {state.loadingMore ? (
              <ActivityIndicator color={indicatorColor} />
            ) : (
              <Text style={styles.loadMoreText}>{t('activity.loadOlder')}</Text>
            )}
          </Pressable>
        ) : null;

      if (listChrome === 'footer')
        return (
          <>
            {state.loadMoreFailed ? <Text style={styles.loadMoreError}>{t('activity.loadMoreError')}</Text> : null}
            {loadMoreAction}
          </>
        );
      if (state.entries.length === 0) {
        return (
          <>
            {cacheStatus}
            <StatePanel
              message={t('activity.state.emptyMessage')}
              styles={styles}
              title={t('activity.state.emptyTitle')}
            />
          </>
        );
      }

      if (entries.length === 0) {
        return (
          <>
            {cacheStatus}
            <StatePanel
              message={t('activity.state.noMatchMessage')}
              styles={styles}
              title={t('activity.state.noMatchTitle')}
            />
            {listChrome !== 'header' && state.loadMoreFailed ? (
              <Text style={styles.loadMoreError}>{t('activity.loadMoreError')}</Text>
            ) : null}
            {listChrome !== 'header' ? loadMoreAction : null}
          </>
        );
      }

      return (
        <>
          {cacheStatus}
          {listChrome !== 'header'
            ? renderEntries(
                entries,
                t,
                formatNumber,
                dateFormatter,
                timeFormatter,
                onOpenOperation,
                styles,
                identityNames,
                now,
                avatarActive,
              )
            : null}
          {listChrome !== 'header' && state.loadMoreFailed ? (
            <Text style={styles.loadMoreError}>{t('activity.loadMoreError')}</Text>
          ) : null}
          {listChrome !== 'header' ? loadMoreAction : null}
        </>
      );
    }
  }
}

function renderEntries(
  entries: readonly HistoryEntry[],
  t: Translate,
  formatNumber: FormatNumber,
  dateFormatter: Intl.DateTimeFormat,
  timeFormatter: Intl.DateTimeFormat,
  onOpenOperation: (operationId: string) => void,
  styles: Styles,
  identityNames?: ActivityIdentityNames,
  now = new Date(),
  avatarActive = false,
  previousDate = '',
  followingDate = '',
  localSwaps?: ReadonlyMap<string, ActivityLocalSwap>,
) {
  return entries.map((entry, index) => {
    const date = new Date(entry.occurredAt);
    const day = localActivityDay(date);
    const dateLabel = activityDateLabel(date, now, dateFormatter, t);
    const showDate = day !== previousDate;
    previousDate = day;
    const next = entries[index + 1];
    const lastOfDay = day !== (next ? localActivityDay(new Date(next.occurredAt)) : followingDate);

    return (
      <React.Fragment key={entry.id}>
        {showDate ? (
          <Text accessibilityRole="header" style={styles.dateHeader}>
            {dateLabel}
          </Text>
        ) : null}
        <ActivityRow
          entry={entry}
          localSwap={localSwaps?.get(entry.id)}
          firstOfDay={showDate}
          lastOfDay={lastOfDay}
          avatarActive={avatarActive}
          identityNames={identityNames}
          formatNumber={formatNumber}
          onOpen={() => onOpenOperation(entry.id)}
          styles={styles}
          t={t}
          timeFormatter={timeFormatter}
        />
      </React.Fragment>
    );
  });
}

export function ActivityRow({
  avatarActive = false,
  entry,
  localSwap,
  firstOfDay = true,
  lastOfDay = true,
  formatNumber,
  onOpen,
  styles,
  t,
  timeFormatter,
  identityNames,
}: Readonly<{
  entry: HistoryEntry;
  localSwap?: ActivityLocalSwap;
  firstOfDay?: boolean;
  lastOfDay?: boolean;
  avatarActive?: boolean;
  formatNumber: FormatNumber;
  onOpen: () => void;
  styles: Styles;
  t: Translate;
  timeFormatter: Intl.DateTimeFormat;
  identityNames?: ActivityIdentityNames;
}>) {
  const presentation = localSwap ? {
    title: t('activity.entry.swap'), operation: t('swap.history.state.' + localSwap.state), subject: { kind: 'unsupported' as const },
  } : activityRowPresentation(entry, t, formatNumber, identityNames);
  const secondary = `${presentation.operation} · ${timeFormatter.format(new Date(entry.occurredAt))}`;
  const amounts = presentation.reserveMoney ?? (presentation.money ? [presentation.money] : []);
  return renderActivityListItem({
    label: [presentation.title, secondary, ...amounts.map(money => `${money.amount} ${money.asset.code}`)]
      .filter(Boolean).join(', '),
    onOpen,
    styles,
    first: firstOfDay,
    last: lastOfDay,
    children: <>
      {presentation.subject.kind === 'account' ? (
        <AccountIdentityCard
          address={presentation.subject.address}
          avatar={<ActivityAccountAvatar address={presentation.subject.address} active={avatarActive} size={activityAvatarSize} />}
          name={presentation.title}
          label={presentation.operation}
          presentation="compact"
          secondary={secondary}
        />
      ) : (
        <View style={styles.activitySubject}>
          {presentation.subject.kind === 'asset-pair' ? (
            <TokenAssetPair
              first={presentation.subject.source}
              second={presentation.subject.destination}
              active={avatarActive}
            />
          ) : presentation.subject.kind === 'contract' ? (
            <ActivitySymbol document />
          ) : presentation.subject.kind === 'reference' ? (
            <ActivitySymbol />
          ) : presentation.subject.kind === 'asset' ? (
            <View style={styles.assetFrame}>
              <TokenAssetIcon asset={presentation.subject.asset} active={avatarActive} size={activityAvatarSize} resizeMode="cover" />
            </View>
          ) : (
            <WalletAvatarFrame size={activityAvatarSize}>
              {localSwap ? (
                <AppIcon name="arrowRightLeft" size={17} color={styles.operationGlyph.color} />
              ) : <Text style={styles.operationGlyph}>•</Text>}
            </WalletAvatarFrame>
          )}
          {renderActivityIdentity(presentation.title, secondary, styles)}
        </View>
      )}
      {amounts.length ? (
        <View style={styles.activityTrailing}>
          {amounts.map((money, index) => (
            <View key={index}>
              {renderActivityAmount(money.amount, money.asset, avatarActive, styles, money.tone)}
            </View>
          ))}
        </View>
      ) : null}
    </>,
  });
}

export function StatePanel({
  title,
  message,
  action,
  onAction,
  styles,
}: Readonly<{
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
  styles: Styles;
}>) {
  return (
    <View style={styles.statePanel}>
      <View style={styles.emptyIcon}>
        <Text style={styles.emptyGlyph}>◎</Text>
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateMessage}>{message}</Text>
      {action && onAction ? <NativeButton label={action} onPress={onAction} size="sm" variant="secondary" /> : null}
    </View>
  );
}
