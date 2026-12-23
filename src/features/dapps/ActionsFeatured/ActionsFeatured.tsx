import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import {
  listedFeaturedEntries,
  type DappCatalogEntry,
  type DappCatalogLoadResult,
  type DappCatalogPort,
} from '@capabilities/dapp-catalog/catalog';
import { normalizeUntrustedDappUrl } from '@capabilities/dapp-interaction/externalDappUrl';
import { NativeButton } from '@ui/components/NativeButton';
import { RefreshAction } from '@ui/components/RefreshAction';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { DappCatalogIcon, useDappIconState } from '../DappCatalogIcon';
import { createStyles } from './styles';

type Result = DappCatalogLoadResult | Readonly<{ kind: 'loading' }>;
const EMPTY: readonly DappCatalogEntry[] = [];
const LOADING = { kind: 'loading' } as const;
const ICON_VIEWABILITY = { itemVisiblePercentThreshold: 1 };
const MAX_FALLBACK_SUGGESTIONS = 4;

function suggestions(result: Result): readonly DappCatalogEntry[] {
  if (result.kind !== 'ready') return EMPTY;
  if (result.featured?.length) return listedFeaturedEntries(result.entries, result.featured);

  // Entries are already validated and normalized by the current network's dApps catalog.
  // This fallback changes display only; opening still uses the same live launch check.
  const visible: DappCatalogEntry[] = [];
  for (const entry of result.entries) {
    if (visible.some(other => other.id === entry.id || other.websiteUrl === entry.websiteUrl)) continue;
    visible.push(entry);
    if (visible.length === MAX_FALLBACK_SUGGESTIONS) break;
  }
  return visible;
}
function cached(catalog: DappCatalogPort): DappCatalogLoadResult | undefined {
  try {
    const value = catalog.readCached?.();
    return value?.kind === 'ready' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function ActionsFeatured({
  catalog,
  active,
  online,
  inVerticalViewport,
  onLayout,
  onCardsLayout,
  onOpen,
}: Readonly<{
  catalog: DappCatalogPort;
  active: boolean;
  online: boolean;
  inVerticalViewport: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
  onCardsLayout?: (event: LayoutChangeEvent) => void;
  onOpen: (entry: DappCatalogEntry, fresh: boolean) => boolean;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const initial = useMemo(() => cached(catalog), [catalog]);
  const [state, setState] = useState<{
    owner: DappCatalogPort;
    value: Result;
    refresh?: 'failed' | 'retrying';
    fromLoad?: true;
  }>({
    owner: catalog,
    value: initial ?? LOADING,
  });
  const [retry, setRetry] = useState(0);
  const retryRequest = useRef<{ owner: DappCatalogPort } | undefined>(undefined);
  const [listWidth, setListWidth] = useState(0);
  const tileWidth = listWidth > 0 ? Math.max(44, (listWidth - 24) / 4) : 72;
  const shown = state.owner === catalog ? state.value : (initial ?? LOADING);
  const entries = useMemo(() => suggestions(shown), [shown]);
  const itemKeys = JSON.stringify(entries.map(entry => entry.id));
  const listSession = useRef({ owner: catalog, itemKeys, key: 0 });
  if (listSession.current.owner !== catalog || listSession.current.itemKeys !== itemKeys) {
    listSession.current = { owner: catalog, itemKeys, key: listSession.current.key + 1 };
  }
  const session = listSession.current;
  const [visibility, setVisibility] = useState<{ session: typeof session; keys: ReadonlySet<string> }>(() => ({
    session,
    keys: new Set(),
  }));
  const iconVisibility = useMemo(
    () => ({ horizontal: visibility, vertical: inVerticalViewport }),
    [visibility, inVerticalViewport],
  );
  const refresh = state.owner === catalog ? state.refresh : undefined;
  const retrying = active && online && refresh === 'retrying';
  const failed = refresh === 'failed';
  const showRefresh = failed || retrying || (!online && (shown.kind !== 'ready' || entries.length > 0));
  const canRetry = active && online && failed;
  const live = useRef<{
    owner: DappCatalogPort;
    active: boolean;
    canRetry: boolean;
    source: Result;
    fresh: boolean;
    entries: readonly DappCatalogEntry[];
  } | undefined>(undefined);
  live.current = {
    owner: catalog,
    active,
    canRetry,
    entries,
    source: shown,
    fresh: online && state.owner === catalog && !!state.fromLoad && shown.kind === 'ready' && !shown.stale,
  };
  useEffect(
    () => () => {
      live.current = undefined;
    },
    [],
  );
  useEffect(() => {
    let current = true;
    const manual = retryRequest.current?.owner === catalog ? retryRequest.current : undefined;
    const release = () => {
      if (manual && retryRequest.current === manual) retryRequest.current = undefined;
    };
    const stored = cached(catalog);
    setState(previous => ({
      owner: catalog,
      value:
        previous.owner === catalog && previous.value.kind === 'ready'
          ? { ...previous.value, stale: true }
          : (stored ?? (manual ? { kind: 'unavailable' } : LOADING)),
      ...(manual && active && online ? { refresh: 'retrying' as const } : {}),
    }));
    if (!active || !online) {
      release();
      return;
    }
    const fail = (fallback?: Extract<DappCatalogLoadResult, { kind: 'ready' }>) => {
      if (!current) return;
      setState(previous => ({
        owner: catalog,
        refresh: 'failed',
        value:
          previous.owner === catalog && previous.value.kind === 'ready' && suggestions(previous.value).length
            ? { ...previous.value, stale: true }
            : (fallback ?? { kind: 'unavailable' }),
      }));
    };
    Promise.resolve()
      .then(() => (current ? catalog.load() : undefined))
      .then(value => {
        if (!current || !value) return;
        if (value.kind === 'unavailable') fail();
        else if (value.stale) fail(value);
        else setState({ owner: catalog, value, fromLoad: true });
      })
      .catch(() => fail())
      .finally(release);
    return () => {
      current = false;
      release();
    };
  }, [catalog, active, online, retry]);

  // Cached suggestions already go through the untrusted website confirmation.
  const [pending, setPending] = useState<{ entry: DappCatalogEntry; source: Result }>();
  const pendingRef = useRef<typeof pending>(undefined);
  useEffect(() => {
    pendingRef.current = undefined;
    setPending(undefined);
  }, [catalog, shown, active, online]);
  const review = active && online && pending?.source === shown && pending === pendingRef.current ? pending : undefined;
  const finish = () => {
    if (!review || pendingRef.current !== review) return;
    pendingRef.current = undefined;
    setPending(undefined);
  };
  const confirm = () => {
    if (!review || pendingRef.current !== review || !live.current?.active || !live.current.fresh ||
        live.current.owner !== catalog || live.current.source !== review.source || !live.current.entries.includes(review.entry)) return;
    finish();
    if (onOpen(review.entry, true)) live.current = undefined;
  };
  const open = (entry: DappCatalogEntry) => {
    if (!live.current?.active || live.current.owner !== catalog || !live.current.entries.includes(entry)) return;
    if (!live.current.fresh) {
      if (onOpen(entry, false)) live.current = undefined;
      return;
    }
    if (pendingRef.current || live.current.source !== shown) return;
    pendingRef.current = { entry, source: shown };
    setPending(pendingRef.current);
  };
  const retryRefresh = () => {
    if (live.current?.owner !== catalog || !live.current.canRetry || retryRequest.current) return;
    retryRequest.current = { owner: catalog };
    setState(previous => ({ ...previous, refresh: 'retrying' }));
    setRetry(value => value + 1);
  };
  if (entries.length === 0 && !showRefresh) return null;
  return (
    <View style={styles.section} onLayout={onLayout}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('actions.suggestions')}
        </Text>
        {showRefresh ? (
          <RefreshAction
            label={
              !online ? t('dapps.catalog.offline')
                : retrying ? t('dapps.catalog.loading')
                  : canRetry ? `${t('dapps.catalog.retry')}: ${t('dapps.catalog.error')}`
                    : t('dapps.catalog.error')
            }
            disabled={!canRetry}
            busy={retrying}
            subtle
            onPress={retryRefresh}
          />
        ) : null}
      </View>
      {review ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{t('dapps.details.launchDestination')}</Text>
          <Text style={styles.destination} textBreakStrategy="simple">
            {normalizeUntrustedDappUrl(review.entry.websiteUrl).origin}
          </Text>
          <NativeButton label={t('dapps.website.entryTitle')} variant="primary" onPress={confirm} />
          <NativeButton label={t('common.cancel')} variant="quiet" onPress={finish} />
        </View>
      ) : entries.length > 0 ? (
        <FlatList
          horizontal
          key={session.key}
          data={entries}
          extraData={iconVisibility}
          showsHorizontalScrollIndicator={false}
          onLayout={event => {
            setListWidth(event.nativeEvent.layout.width);
            onCardsLayout?.(event);
          }}
          viewabilityConfig={ICON_VIEWABILITY}
          onViewableItemsChanged={({ viewableItems }) => {
            if (!live.current?.active || listSession.current !== session) return;
            setVisibility({
              session,
              keys: new Set(viewableItems.filter(token => token.isViewable).map(token => token.key)),
            });
          }}
          keyExtractor={entry => entry.id}
          initialNumToRender={4}
          windowSize={3}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <FeaturedApp
              entry={item}
              width={tileWidth}
              catalog={catalog}
              active={active}
              online={online}
              visible={inVerticalViewport && visibility.session === session && visibility.keys.has(item.id)}
              onPress={() => open(item)}
            />
          )}
        />
      ) : null}
    </View>
  );
}

function FeaturedApp({
  entry,
  width,
  catalog,
  active,
  online,
  visible,
  onPress,
}: Readonly<{
  entry: DappCatalogEntry;
  width: number;
  catalog: DappCatalogPort;
  active: boolean;
  online: boolean;
  visible: boolean;
  onPress: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  const media = catalog.publicMedia;
  const icons = useDappIconState(media);
  useEffect(() => {
    if (!visible || !active || !online || !icons.enabled || !media?.available) return;
    const controller = new AbortController();
    media.loadIcon(entry, controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [entry, media, active, online, visible, icons.enabled]);
  const target = normalizeUntrustedDappUrl(entry.websiteUrl);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={entry.title + ': ' + target.origin}
      disabled={!active}
      onPress={onPress}
      style={({ pressed }) => [styles.item, { width }, pressed && styles.pressed]}
    >
      <DappCatalogIcon entry={entry} media={media} styles={styles} />
      <Text numberOfLines={1} style={styles.title}>{entry.title}</Text>
    </Pressable>
  );
}
