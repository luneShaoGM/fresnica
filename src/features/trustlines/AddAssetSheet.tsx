import { AppIcon } from '@ui/components/AppIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View, type FlatListProps } from 'react-native';

import { BottomSheet } from '@ui/components';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { CatalogIconPreload } from './CatalogIconPreload';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import type { AccountRecord } from '../../capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { useBalanceDisplay } from '../home/useBalanceDisplay';
import { BalanceFreshnessNotice } from '../home/components/BalanceFreshnessNotice';
import { normalizeUntrustedDappUrl } from '../../capabilities/dapp-interaction/externalDappUrl';
import {
  curatedAssetSourcesForNetwork,
  CURATED_ASSET_SOURCES,
  isCuratedAssetCode,
  isCuratedIssuer,
  matchesCuratedAssetQuery,
  normalizeCuratedAssets,
  parseManualAssetDocument,
  type AssetCatalogPort,
  type CuratedAsset,
  type CuratedAssetSourceId,
  type CuratedSourceLoad,
} from '../../capabilities/trustline/curatedAssetCatalog';
import { useLocalization } from '../../locale';
import { createAddAssetSheetStyles } from './addAssetStyles';

export type AddAssetSelection = Readonly<{
  code: string;
  issuer: string;
}>;

type Props = Readonly<{
  visible: boolean;
  account: AccountRecord;
  balanceDependencies: BalanceProductDependencies;
  catalog: AssetCatalogPort;
  active: boolean;
  invalidationRevision: number;
  signing?: boolean;
  submitError?: string;
  onClose: () => void;
  onAddAndSign: (asset: AddAssetSelection) => void;
}>;

type ListedAsset = CuratedAsset & Readonly<{ added: boolean }>;
type CatalogSelection = Readonly<{ catalog: AssetCatalogPort; scope: string; key: string }>;
const ICON_LOOKAHEAD = 32;
const ICON_VIEWABILITY = { itemVisiblePercentThreshold: 1 };
type CatalogList = Readonly<{ catalog: AssetCatalogPort; scope: string; assets: readonly ListedAsset[] }>;

export function AddAssetSheet({
  visible,
  account,
  balanceDependencies,
  catalog,
  active,
  invalidationRevision,
  signing = false,
  submitError,
  onClose,
  onAddAndSign,
}: Props): React.JSX.Element {
  const { t } = useLocalization();
  const theme = useAppTheme();
  const styles = useThemedStyles(createAddAssetSheetStyles);
  // A queued tap or text event can still hold the previous render's handler.
  const preparing = useRef(signing);
  preparing.current = signing;
  const { networkId } = account;
  const networkSources = curatedAssetSourcesForNetwork(networkId);
  const [manual, setManual] = useState(networkSources.length === 0);
  const { state: balanceState, refresh, revalidating } = useBalanceDisplay(
    account,
    balanceDependencies,
    visible && active,
    invalidationRevision,
  );
  const held = new Set(
    balanceState.kind === 'ready' && balanceState.snapshot.status === 'active'
      ? balanceState.snapshot.balances
          .filter(line => line.asset.kind === 'credit')
          .map(line => `${line.asset.code}:${line.asset.kind === 'credit' ? line.asset.issuer : ''}`)
      : [],
  );
  const balanceReady =
    balanceState.kind === 'ready' &&
    balanceState.snapshot.status === 'active' &&
    !balanceState.stale &&
    !balanceState.refreshing;
  const urlRequest = useRef<AbortController | undefined>(undefined);
  const [pending, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [catalogList, setCatalogList] = useState<CatalogList | undefined>(undefined);
  const lastCatalog = useRef<CatalogList | undefined>(undefined);
  const [sources, setSources] = useState<readonly CuratedAssetSourceId[]>(
    CURATED_ASSET_SOURCES.map(source => source.id),
  );
  const selectedSources = useMemo(
    () => networkSources.filter(source => sources.includes(source.id)),
    [networkSources, sources],
  );
  const scope = JSON.stringify([networkId, selectedSources.map(source => source.id)]);
  const accountScope = JSON.stringify([networkId, account.id, account.address]);
  const selectionScope = JSON.stringify([accountScope, scope]);
  const currentList = catalogList?.catalog === catalog && catalogList.scope === scope ? catalogList : undefined;
  const previous = lastCatalog.current;
  const hasSettledData = previous?.catalog === catalog && previous.scope === scope;
  const assets = currentList?.assets ?? [];
  const loading = visible && active && (pending || !currentList);
  // Mounted buffer rows may read disk; only visible rows can request a cold icon.
  const [visibleIconKeys, setVisibleIconKeys] = useState<ReadonlySet<string>>(new Set());
  const updateVisibleIcons = useCallback<NonNullable<FlatListProps<ListedAsset>['onViewableItemsChanged']>>(
    ({ viewableItems }) => {
      const keys = new Set(viewableItems.filter(item => item.isViewable).map(item => item.key));
      setVisibleIconKeys(current =>
        current.size === keys.size && [...keys].every(key => current.has(key)) ? current : keys,
      );
    },
    [],
  );
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<CatalogSelection>();
  const selectedKey = selection?.catalog === catalog && selection.scope === selectionScope ? selection.key : undefined;
  const [reloadKey, setReloadKey] = useState(0);
  const refreshRequest = useRef<Readonly<{ catalog: AssetCatalogPort; scope: string }> | undefined>(undefined);
  const [manualOwner, setManualOwner] = useState({ catalog, accountScope });
  const [manualCode, setManualCode] = useState('');
  const [manualIssuer, setManualIssuer] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string>();
  const [urlAssets, setUrlAssets] = useState<readonly ListedAsset[]>([]);

  useEffect(() => {
    const request = refreshRequest.current;
    refreshRequest.current = undefined;
    if (!visible || !active || networkSources.length === 0) return undefined;
    const forceRefresh = request?.catalog === catalog && request.scope === scope;
    const controller = new AbortController();
    let current = true;
    const saved = selectedSources.flatMap(source => {
      try {
        const snapshot = catalog.readCachedSource?.(networkId, source.id);
        return snapshot ? [snapshot] : [];
      } catch {
        return [];
      }
    });
    const prior = lastCatalog.current;
    const retained = prior?.catalog === catalog && prior.scope === scope ? prior.assets : undefined;
    const savedAssets = retained ?? mergeSourceAssets(saved);
    setCatalogList({ catalog, scope, assets: savedAssets });
    setRefreshFailed(false);
    setLoading(true);
    setFailed(false);
    loadListedAssets(catalog, networkId, selectedSources, controller.signal, forceRefresh)
      .then(result => {
        if (!current || controller.signal.aborted) return;
        const nextAssets = result.refreshFailed && result.assets.length === 0 ? savedAssets : result.assets;
        if (!result.refreshFailed || nextAssets.length > 0) lastCatalog.current = { catalog, scope, assets: nextAssets };
        setCatalogList({ catalog, scope, assets: nextAssets });
        setRefreshFailed(result.refreshFailed);
        setFailed(result.refreshFailed && nextAssets.length === 0);
        setSelection(currentSelection =>
          currentSelection?.catalog === catalog &&
            nextAssets.some(asset => assetKey(asset) === currentSelection.key)
            ? currentSelection
            : undefined,
        );
        setLoading(false);
      })
      .catch(() => {
        if (!current || controller.signal.aborted) return;
        if (savedAssets.length === 0) setFailed(true);
        else setRefreshFailed(true);
        setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [catalog, networkId, reloadKey, selectedSources, visible, active, networkSources, scope]);

  useEffect(() => {
    setSelection(undefined);
    setManual(networkSources.length === 0);
    setManualOwner({ catalog, accountScope });
    setManualCode('');
    setManualIssuer('');
    setManualUrl('');
    setUrlAssets([]);
    setUrlLoading(false);
    setUrlError(undefined);
  }, [accountScope, catalog, networkSources]);

  useEffect(() => {
    return () => {
      urlRequest.current?.abort();
    };
  }, [active, visible, accountScope, catalog]);

  const listed = assets.map(asset => ({ ...asset, added: held.has(assetKey(asset)) }));
  const visibleAssets = listed.filter(asset => matchesCuratedAssetQuery(asset, query));
  const selected = visibleAssets.find(asset => assetKey(asset) === selectedKey && !asset.added);
  const manualReady =
    manualOwner.catalog === catalog &&
    manualOwner.accountScope === accountScope &&
    isCuratedAssetCode(manualCode.trim()) &&
    isCuratedIssuer(manualIssuer.trim());
  const canSubmit =
    visible &&
    active &&
    balanceReady &&
    !revalidating &&
    !signing &&
    (manual
      ? manualReady && !held.has(`${manualCode.trim()}:${manualIssuer.trim()}`)
      : !loading && !failed && selected !== undefined);

  const submit = () => {
    if (preparing.current || !canSubmit) return;
    if (manual) {
      onAddAndSign({ code: manualCode.trim(), issuer: manualIssuer.trim() });
      return;
    }
    if (selected) onAddAndSign({ code: selected.code, issuer: selected.issuer });
  };

  const displayedAssets = manual
    ? urlAssets.map(asset => ({ ...asset, added: held.has(assetKey(asset)) }))
    : networkSources.length > 0 && sources.length > 0
      ? visibleAssets
      : [];
  const catalogAssets = currentList?.assets;
  const iconsToCache = useMemo(() => {
    if (!visible || !active || manual || !catalogAssets || !visibleIconKeys.size) return [];
    const results = catalogAssets.filter(asset => matchesCuratedAssetQuery(asset, query));
    // Jump with the viewport instead of draining the entire directory or filling skipped rows.
    for (let index = results.length - 1; index >= 0; index -= 1) {
      if (visibleIconKeys.has(assetKey(results[index]))) {
        return results.slice(index + 1, index + 1 + ICON_LOOKAHEAD);
      }
    }
    return [];
  }, [visible, active, manual, catalogAssets, query, visibleIconKeys]);

  const refreshAction = {
    icon: 'refresh' as const,
    label: t('preferences.refresh'),
    onPress: () => {
      if (preparing.current) return;
      refreshRequest.current = { catalog, scope };
      setReloadKey(current => current + 1);
    },
    busy: !manual && loading && Boolean(currentList && (assets.length > 0 || hasSettledData)),
    disabled: manual || loading || !visible || !active || signing || sources.length === 0,
  };

  return (
    <BottomSheet
      avoidAndroidKeyboard
      keyboardBackFirst
      closeLabel={t('trustlines.add.cancel')}
      title={t('trustlines.add.title')}
      onClose={onClose}
      visible={visible}
      headerActions={[
        {
          icon: manual ? 'list' : 'keyboard',
          label: t(manual ? 'trustlines.add.list' : 'trustlines.add.manual'),
          onPress: () => { if (!preparing.current) setManual(current => !current); },
          disabled: !visible || !active || signing,
        },
        ...(networkSources.length > 0 ? [refreshAction] : []),
      ]}
    >
      <View style={styles.sheet}>
        <CatalogIconPreload assets={iconsToCache} />
        <FlatList
          key={manual ? 'manual' : 'catalog'}
          windowSize={3}
          contentContainerStyle={styles.listContent}
          data={displayedAssets}
          keyboardShouldPersistTaps="handled"
          keyExtractor={assetKey}
          extraData={visibleIconKeys}
          viewabilityConfig={ICON_VIEWABILITY}
          onViewableItemsChanged={updateVisibleIcons}
          ListHeaderComponent={
            <View style={manual ? styles.manualHeader : undefined}>
              {!manual && networkSources.length > 0 ? (
                <ListQueryHeader style={styles.catalogControls}>
                  <ListSearchField label={t('trustlines.add.search')} value={query} disabled={signing}
                    onChangeText={value => { if (!preparing.current) setQuery(value); }} />
                  <View style={styles.filters}>
                    {networkSources.map(source => {
                      const sourceSelected = sources.includes(source.id);
                      const required = sourceSelected && selectedSources.length === 1;
                      return (
                        <SelectableChip
                          key={source.id}
                          appearance="filter"
                          accessibilityRole="checkbox"
                          label={source.shortName}
                          selected={sourceSelected}
                          disabled={required || signing}
                          onPress={() => {
                            if (required || preparing.current) return;
                            setSelection(undefined);
                            setSources(current => {
                              if (!current.includes(source.id)) return [...current, source.id];
                              const hasAnother = networkSources.some(candidate =>
                                candidate.id !== source.id && current.includes(candidate.id),
                              );
                              return hasAnother ? current.filter(id => id !== source.id) : current;
                            });
                          }}
                        />
                      );
                    })}
                  </View>
                </ListQueryHeader>
              ) : null}
              <BalanceFreshnessNotice state={balanceState} onRefresh={refresh} />
              {!balanceReady && !revalidating ? (
                <Pressable accessibilityRole="button" onPress={() => refresh()}>
                  <Text style={styles.statusText}>{t('trustlines.add.retry')}</Text>
                </Pressable>
              ) : null}
              {manual ? (
                <View style={styles.manualField}>
                  <Text style={styles.fieldLabel}>{t('trustlines.add.domain')}</Text>
                  <View style={styles.urlRow}>
                    <TextInput
                      autoCapitalize="none"
                      autoCorrect={false}
                      accessibilityLabel={t('trustlines.add.domain')}
                      keyboardType="url"
                      editable={!signing}
                      onChangeText={value => {
                        if (preparing.current) return;
                        urlRequest.current?.abort();
                        setUrlLoading(false);
                        setUrlAssets([]);
                        setManualUrl(value);
                        setUrlError(undefined);
                      }}
                      placeholder="https://example.com"
                      placeholderTextColor={theme.colors.textTertiary}
                      style={[styles.manualInput, styles.urlInput]}
                      value={manualUrl}
                    />
                    <Pressable
                      accessibilityRole="button"
                      disabled={signing || !manualUrl.trim() || urlLoading}
                      onPress={() => {
                        if (!visible || !active || preparing.current) return;
                        urlRequest.current?.abort();
                        const controller = new AbortController();
                        urlRequest.current = controller;
                        setUrlAssets([]);
                        setUrlLoading(true);
                        setUrlError(undefined);
                        loadManualUrl(manualUrl, catalog, controller.signal)
                          .then(found => {
                            if (controller.signal.aborted) return;
                            setUrlAssets(found);
                          })
                          .catch(() => {
                            if (!controller.signal.aborted) setUrlError(t('trustlines.add.manualUrlError'));
                          })
                          .finally(() => {
                            if (!controller.signal.aborted) setUrlLoading(false);
                          });
                      }}
                      style={[styles.choiceButton, styles.loadButton, !manualUrl.trim() || urlLoading ? styles.disabled : undefined]}
                    >
                      <Text style={styles.choiceLabel}>
                        {urlLoading ? t('trustlines.add.loading') : t('trustlines.add.load')}
                      </Text>
                    </Pressable>
                  </View>
                  {urlError ? <Text style={styles.errorText}>{urlError}</Text> : null}
                </View>
              ) : refreshFailed && assets.length > 0 ? (
                <View style={styles.inlineStatus}>
                  <Text style={styles.statusText}>{t('trustlines.add.refreshFailedNotice')}</Text>
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            manual ? undefined : (
              <>
                {networkSources.length === 0 ? (
                  <View style={styles.status}>
                    <Text style={styles.statusText}>{t('trustlines.add.networkListUnavailable')}</Text>
                    <Pressable accessibilityRole="button" disabled={signing} onPress={() => { if (!preparing.current) setManual(true); }} style={styles.choiceButton}>
                      <Text style={styles.choiceLabel}>{t('trustlines.add.manual')}</Text>
                    </Pressable>
                  </View>
                ) : sources.length === 0 ? (
                  <View style={styles.status}>
                    <Text style={styles.statusText}>{t('trustlines.add.emptySources')}</Text>
                  </View>
                ) : loading && assets.length === 0 && !hasSettledData ? (
                  <ListLoadingPlaceholder title={t('trustlines.add.loading')} />
                ) : failed && assets.length === 0 ? (
                  <View style={styles.status}>
                    <Text style={styles.statusText}>{t('trustlines.add.loadError')}</Text>
                  </View>
                ) : (
                  <Text style={styles.statusText}>
                    {query ? t('trustlines.add.noMatch') : t('trustlines.add.empty')}
                  </Text>
                )}
              </>
            )
          }
          ListFooterComponent={
            manual ? (
              <View style={styles.manualFields}>
                <View style={styles.manualField}>
                  <Text style={styles.fieldLabel}>{t('trustlines.add.assetCode')}</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel={t('trustlines.add.assetCode')}
                    editable={!urlLoading && !signing}
                    onChangeText={value => { if (!preparing.current) setManualCode(value); }}
                    placeholder={t('trustlines.add.assetCodePlaceholder')}
                    placeholderTextColor={theme.colors.textTertiary}
                    style={styles.manualInput}
                    value={manualCode}
                  />
                </View>
                <View style={styles.manualField}>
                  <Text style={styles.fieldLabel}>{t('trustlines.add.issuer')}</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel={t('trustlines.add.issuer')}
                    editable={!urlLoading && !signing}
                    onChangeText={value => { if (!preparing.current) setManualIssuer(value); }}
                    placeholder={t('trustlines.add.issuerPlaceholder')}
                    placeholderTextColor={theme.colors.textTertiary}
                    style={styles.manualInput}
                    value={manualIssuer}
                  />
                </View>
              </View>
            ) : undefined
          }
          renderItem={({ item: asset }) => (
            <AssetRow
              addedLabel={t('trustlines.add.added')}
              iconActive={visible && active}
              cachedOnly={!visibleIconKeys.has(assetKey(asset))}
              asset={asset}
              disabled={signing || asset.added}
              onPress={() => {
                if (preparing.current || asset.added) return;
                if (manual) {
                  setManualCode(asset.code);
                  setManualIssuer(asset.issuer);
                  return;
                }
                setSelection({ catalog, scope: selectionScope, key: assetKey(asset) });
              }}
              selected={
                manual ? manualCode === asset.code && manualIssuer === asset.issuer : assetKey(asset) === selectedKey
              }
              styles={styles}
            />
          )}
          style={styles.list}
        />
        <View style={styles.footer}>
          {submitError ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>{submitError}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit, busy: signing || revalidating }}
            disabled={!canSubmit}
            onPress={submit}
            style={({ pressed }) => [
              styles.primary,
              !canSubmit ? styles.disabled : undefined,
              pressed && canSubmit ? styles.pressed : undefined,
            ]}
          >
            <Text style={styles.primaryText}>
              {signing || revalidating ? t('trustlines.add.loading') : t('trustlines.review.title')}
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}

function AssetRow({
  asset,
  disabled,
  selected,
  addedLabel,
  iconActive,
  cachedOnly,
  onPress,
  styles,
}: Readonly<{
  asset: ListedAsset;
  disabled: boolean;
  selected: boolean;
  addedLabel: string;
  iconActive: boolean;
  cachedOnly: boolean;
  onPress: () => void;
  styles: ReturnType<typeof createAddAssetSheetStyles>;
}>): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, selected ? styles.rowSelected : undefined, asset.added ? styles.rowAdded : undefined]}
    >
      <TokenAssetIcon active={iconActive} cachedOnly={cachedOnly} asset={{ kind: 'credit', code: asset.code, issuer: asset.issuer }} size={36} />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={[styles.code, selected ? styles.codeSelected : undefined]}>
          {asset.code}
        </Text>
        <Text numberOfLines={1} style={styles.domain}>
          {asset.domain || asset.name || asset.issuer}
        </Text>
      </View>
      {asset.added ? (
        <Text style={styles.addedMark}>{addedLabel}</Text>
      ) : selected ? (
        <AppIcon name="check" size={18} color={styles.selectionGlyph.color} />
      ) : null}
    </Pressable>
  );
}

function mergeSourceAssets(results: readonly Pick<CuratedSourceLoad, 'assets'>[]): readonly ListedAsset[] {
  const merged = new Map<string, CuratedAsset>();
  for (const result of results) {
    for (const asset of result.assets) merged.set(assetKey(asset), asset);
  }
  return [...merged.values()].map(asset => ({ ...asset, added: false }));
}

async function loadListedAssets(
  catalog: AssetCatalogPort,
  networkId: string,
  selected: readonly (typeof CURATED_ASSET_SOURCES)[number][],
  signal: AbortSignal,
  forceRefresh: boolean,
): Promise<Readonly<Omit<CuratedSourceLoad, 'assets'> & { assets: readonly ListedAsset[] }>> {
  if (selected.length === 0) return { assets: [], fromCache: false, stale: false, refreshFailed: false };
  const results = await Promise.allSettled(
    selected.map(async source => {
      if (catalog.loadSource) return catalog.loadSource(networkId, source.id, signal, forceRefresh);
      return {
        assets: normalizeCuratedAssets(JSON.parse(await catalog.read(source.url, signal)) as unknown),
        fromCache: false,
        stale: false,
        refreshFailed: false,
      };
    }),
  );
  if (signal.aborted) throw new Error('asset-catalog-cancelled');
  const ready = results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []));
  if (ready.length === 0) throw new Error('curated-source-unavailable');
  return {
    assets: mergeSourceAssets(ready),
    fromCache: ready.some(result => result.fromCache),
    stale: ready.some(result => result.stale),
    refreshFailed: ready.some(result => result.refreshFailed) || ready.length !== selected.length,
  };
}

async function loadManualUrl(
  input: string,
  catalog: AssetCatalogPort,
  signal: AbortSignal,
): Promise<readonly ListedAsset[]> {
  const target = normalizeUntrustedDappUrl(input);
  let parsed: readonly CuratedAsset[] = [];
  try {
    parsed = parseManualAssetDocument(await catalog.read(target.url, signal));
  } catch (error) {
    if (signal.aborted) throw error;
  }
  if (signal.aborted) throw new Error('asset-catalog-cancelled');
  const found =
    parsed.length > 0
      ? parsed
      : parseManualAssetDocument(await catalog.read(`${target.origin}/.well-known/stellar.toml`, signal));
  return found.map(asset => ({ ...asset, added: false }));
}

function assetKey(asset: Readonly<{ code: string; issuer: string }>): string {
  return `${asset.code}:${asset.issuer}`;
}
