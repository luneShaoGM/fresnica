import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import type { XlmQuotePort } from '@capabilities/valuation/xlmQuote';
import { useXlmQuote } from '@features/valuation/useXlmQuote';
import { estimateFiat } from '@capabilities/valuation/xlmQuote';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { Screen } from '@ui/components';
import { PrimaryTabHeader, primaryTabScreenProps } from '@ui/components/Header';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { NativeStateView } from '@ui/components/NativeStateView';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import type { AccountRecord } from '../../capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { useBalanceDisplay } from './useBalanceDisplay';
import { BalanceFreshnessNotice } from './components/BalanceFreshnessNotice';
import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import {
  fundTestnetAccountWithFriendbot,
  isFriendbotFundingAvailable,
  type FriendbotDependencies,
} from '../../capabilities/network/fundTestnetAccountWithFriendbot';
import { useLocalization } from '../../locale';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import { discreetAccountLabel } from '@features/accounts/discreetAccountLabel';
import { AccountSummary } from './components/AccountSummary';
import { AssetList, NativeAssetRow } from './components/AssetList';
import { HomeAssetFiltersSheet } from './components/HomeAssetFiltersSheet';
import { defaultHomeAssetFilters, filterHomeAssetBalances, type HomeAssetFilters } from './homeAssetFilters';
import { matchingNativeBalance, useNativeBalanceBreakdown } from './useNativeBalanceBreakdown';
import { SmallChevron, SmallClock, WalletActionIcon } from '../../ui/components/SmallIcons';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { RefreshAction } from '@ui/components/RefreshAction';
import { InactiveAccountPanel, type FriendbotFundingState } from './components/InactiveAccountPanel';
import { NetworkStatus } from './components/NetworkStatus';
import { createHomeViewModel, type HomeBalanceState } from './homeViewModel';
import { createStyles, HOME_BRAND_SIZE } from './styles';

type Props = Readonly<{
  xlmQuotes?: XlmQuotePort;
  favoriteAssetKeys?: readonly string[];
  account: AccountRecord;
  selectableAccounts: readonly AccountRecord[];
  pendingBackupAccount?: AccountRecord;
  deferredBackupAccountIds?: readonly string[];
  isWatchOnlyAccount: (accountId: string) => boolean;
  balanceDependencies: BalanceProductDependencies;
  friendbotDependencies: FriendbotDependencies;
  canSign: boolean;
  onSelectAccount: (accountId: string) => void | Promise<void>;
  onAddAccount: () => void;
  onSend: () => void;
  onManageAssets: () => void;
  assetCategory?: 'tokens' | 'claimable' | 'pools' | 'contracts';
  poolsContent?: React.ReactNode;
  contractsContent?: React.ReactNode;
  onOpenAssetCategory?: () => void;
  onShowClaimable?: () => void;
  claimableContent?: React.ReactNode;
  onClaimablePullRefresh?: () => void;
  claimableNowCount?: number;
  onOpenAsset: (asset: BalanceAsset) => void;
  onManualRefresh: () => Promise<unknown>;
  onBalanceReload?: () => void;
  invalidationRevision: number;
  onSwitchNetwork?: () => void;
  onSwap?: () => void;
  onReceive?: () => void;
  active: boolean;
  discreet?: boolean;
  hideBalances?: boolean;
  onToggleBalances?: () => void;
  onToggleAddresses?: () => void;
}>;

export function HomeScreen({
  xlmQuotes,
  favoriteAssetKeys = [],
  account,
  selectableAccounts,
  pendingBackupAccount,
  deferredBackupAccountIds,
  isWatchOnlyAccount,
  balanceDependencies,
  friendbotDependencies,
  canSign,
  onSelectAccount,
  onAddAccount,
  onSend,
  onManageAssets,
  assetCategory = 'tokens',
  onOpenAssetCategory,
  onShowClaimable,
  claimableContent,
  poolsContent,
  contractsContent,
  onClaimablePullRefresh,
  claimableNowCount = 0,
  onOpenAsset,
  onManualRefresh,
  onBalanceReload,
  invalidationRevision,
  onSwitchNetwork,
  onSwap,
  onReceive,
  active,
  discreet = false,
  hideBalances = discreet,
  onToggleBalances,
  onToggleAddresses,
}: Props) {
  const theme = useAppTheme();
  const { t, formatNumber, displayPreferences } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const largeText = useWindowDimensions().fontScale > 1.5;
  const currency = displayPreferences?.currency ?? 'USD';
  const quote = useXlmQuote(xlmQuotes, currency, active && account.networkId === 'stellar-mainnet');
  const {
    state: balanceState,
    refresh: refreshBalances,
    verifiedInactive,
    hasFreshInactiveSnapshot,
  } = useBalanceDisplay(account, balanceDependencies, active, invalidationRevision);
  const [accountPickerVisible, setAccountPickerVisible] = useState(false);
  const [manualRefreshSource, setManualRefreshSource] = useState<'button' | 'pull'>();
  const manualTokenRefreshPending = useRef(false);
  const [friendbotStateByAccount, setFriendbotStateByAccount] = useState<Record<string, FriendbotFundingState>>({});
  const [assetFilters, setAssetFilters] = useState(defaultHomeAssetFilters);
  const [assetFiltersVisible, setAssetFiltersVisible] = useState(false);
  const currentAccountId = useRef(account.id);
  const friendbotRequestAccountIds = useRef<Set<string>>(new Set());
  currentAccountId.current = account.id;
  const canRefreshCategory =
    assetCategory === 'tokens' ||
    (assetCategory === 'pools' && !!poolsContent && !!onClaimablePullRefresh) ||
    (assetCategory === 'claimable' && !!claimableContent && !!onClaimablePullRefresh);
  const manualRefresh = (source: 'button' | 'pull') => {
    if (!active || !canRefreshCategory) return;
    if (assetCategory !== 'tokens') {
      onClaimablePullRefresh?.();
      return;
    }
    if (manualTokenRefreshPending.current) return;
    manualTokenRefreshPending.current = true;
    setManualRefreshSource(source);
    // Start a same-node retry before the read, but do not queue balances behind recovery of an old transaction.
    Promise.resolve().then(onManualRefresh).catch(() => undefined);
    Promise.resolve(refreshBalances()).finally(() => {
      manualTokenRefreshPending.current = false;
      setManualRefreshSource(undefined);
      onBalanceReload?.();
    });
  };

  const clearFriendbotState = useCallback((accountId: string) => {
    setFriendbotStateByAccount(current => {
      if (current[accountId] === undefined) {
        return current;
      }
      const next = { ...current };
      delete next[accountId];
      return next;
    });
  }, []);

  const fundWithFriendbot = useCallback(async () => {
    if (balanceState.kind !== 'ready' || balanceState.stale || balanceState.snapshot.status !== 'inactive') return;
    const accountId = account.id;
    if (friendbotRequestAccountIds.current.has(accountId)) {
      return;
    }

    friendbotRequestAccountIds.current.add(accountId);
    setFriendbotStateByAccount(current => ({ ...current, [accountId]: 'funding' }));
    try {
      if (!hasFreshInactiveSnapshot()) await refreshBalances();
      if (currentAccountId.current !== accountId || !hasFreshInactiveSnapshot()) {
        clearFriendbotState(accountId);
        return;
      }
      await fundTestnetAccountWithFriendbot(friendbotDependencies, account);
      clearFriendbotState(accountId);
      if (currentAccountId.current === accountId) {
        onBalanceReload?.();
        refreshBalances();
      }
    } catch {
      if (currentAccountId.current === accountId) {
        setFriendbotStateByAccount(current => ({ ...current, [accountId]: 'error' }));
        AccessibilityInfo.announceForAccessibility(t('home.friendbot.error'));
      } else {
        clearFriendbotState(accountId);
      }
    } finally {
      friendbotRequestAccountIds.current.delete(accountId);
    }
  }, [
    account,
    balanceState,
    clearFriendbotState,
    friendbotDependencies,
    hasFreshInactiveSnapshot,
    onBalanceReload,
    refreshBalances,
    t,
  ]);

  const visibleFriendbotState: FriendbotFundingState = friendbotStateByAccount[account.id] ?? 'idle';
  const friendbotAvailable = isFriendbotFundingAvailable(friendbotDependencies, account);

  const viewModel = useMemo(
    () =>
      createHomeViewModel(account, canSign, balanceState, {
        swap: typeof onSwap === 'function',
        request: typeof onReceive === 'function',
        friendbot: friendbotAvailable,
      }),
    [account, balanceState, canSign, friendbotAvailable, onReceive, onSwap],
  );

  const nativeLine =
    balanceState.kind === 'ready' && balanceState.snapshot.status === 'active'
      ? balanceState.snapshot.balances.find(line => line.asset.kind === 'native')
      : undefined;
  const nativeReady = active && !!nativeLine && balanceState.kind === 'ready' && !balanceState.stale;
  const nativeDetails = useNativeBalanceBreakdown(
    account,
    balanceDependencies,
    nativeReady,
    invalidationRevision,
    balanceState.kind === 'ready' ? balanceState.lastSuccessfulUpdateAt?.getTime() : undefined,
    true,
  );
  const safeNativeDetails = nativeLine
    ? matchingNativeBalance(nativeDetails, nativeLine.balance, balanceState.kind !== 'ready' || balanceState.stale)
    : undefined;

  const tokenSection = assetCategory === 'tokens';
  const canFilterAssets = active && tokenSection && balanceState.kind === 'ready' && balanceState.snapshot.status === 'active';
  const canAddAsset = canFilterAssets && viewModel.canManageAssets;
  const canOpenAssetOptions = active && (canFilterAssets || Boolean(onToggleBalances));
  const menuPresentation = useRef<object | undefined>(undefined);
  const openAssetOptions = () => {
    if (!canOpenAssetOptions) return;
    menuPresentation.current = {};
    addingFromFilters.current = false;
    setAssetFiltersVisible(true);
  };
  const closeAssetOptions = () => {
    menuPresentation.current = undefined;
    setAssetFiltersVisible(false);
  };
  const addingFromFilters = useRef(false);
  useEffect(() => {
    if (!canOpenAssetOptions) {
      addingFromFilters.current = false;
      menuPresentation.current = undefined;
      setAssetFiltersVisible(false);
    }
  }, [canOpenAssetOptions]);

  const addFromFilters = () => {
    if (!assetFiltersVisible || !canAddAsset || addingFromFilters.current) return;
    addingFromFilters.current = true;
    closeAssetOptions();
    // iOS presents both sheets from one controller; wait for the first native dismiss.
    if (Platform.OS !== 'ios') onManageAssets();
  };
  const onFiltersDismissed = () => {
    if (Platform.OS !== 'ios' || !addingFromFilters.current) return;
    addingFromFilters.current = false;
    if (canAddAsset) onManageAssets();
  };

  const presentedMenu = menuPresentation.current;
  const toggleBalancesFromMenu = () => {
    if (canOpenAssetOptions && assetFiltersVisible && presentedMenu &&
        presentedMenu === menuPresentation.current && !addingFromFilters.current) onToggleBalances?.();
  };
  const hideZero = !hideBalances && assetFilters.hideZero;
  const filtersApplied = assetFilters.starredOnly || hideZero;
  const visibleBalances = balanceState.kind === 'ready' && balanceState.snapshot.status === 'active'
    ? filterHomeAssetBalances(balanceState.snapshot.balances, { ...assetFilters, hideZero }, favoriteAssetKeys)
    : [];
  const updateFilters = (change: Partial<HomeAssetFilters>) => {
    if (canFilterAssets) setAssetFilters(current => ({ ...current, ...change }));
  };
  const balanceStatus = tokenSection && balanceState.kind === 'ready' && balanceState.stale
    ? balanceState.refreshFailed && !balanceState.refreshing ? 'failed' : 'stale'
    : undefined;
  const nativeRow =
    tokenSection && nativeLine ? (
      <NativeAssetRow
        hideBalances={hideBalances}
        showReserve={displayPreferences?.reserveDisplay}
        formatAmount={formatNumber ? value => formatNumber(value, 7) : undefined}
        line={nativeLine}
        balanceStatus={balanceStatus}
        breakdown={safeNativeDetails}
        onOpenAsset={onOpenAsset}
        t={t}
        currency={account.networkId === 'stellar-mainnet' ? currency : undefined}
        quoteExpiresAt={quote ? quote.updatedAt + 300_000 : undefined}
        availableFiat={quote ? estimateFiat(safeNativeDetails?.available ?? nativeLine.balance, quote.rate) : undefined}
        reserveFiat={safeNativeDetails && quote ? estimateFiat(safeNativeDetails.reserved, quote.rate) : undefined}
        formatFiat={value => (formatNumber ? formatNumber(value, 2) : value)}
      />
    ) : null;
  const freshnessNotice =
    tokenSection && !nativeLine && balanceState.kind === 'ready' && balanceState.snapshot.status === 'active' ? (
      <BalanceFreshnessNotice
        state={balanceState}
        onRefresh={() => manualRefresh('button')}
        showRefreshStatus={false}
        retryOnFailure
      />
    ) : null;

  return (
    <Screen nativeID={lockFrostSurface.home} {...primaryTabScreenProps}>
    <PrimaryTabHeader
      title="Fresnica"
      mark={
        <View style={styles.brandMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppBrandMark variant="actions" size={HOME_BRAND_SIZE} />
        </View>
      }
    >
      <NetworkStatus networkLabel={viewModel.networkLabel} onPress={onSwitchNetwork} />
    </PrimaryTabHeader>
      <View style={styles.homeLayout}>
        <ScrollView
          style={styles.headerScroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <AccountSummary
            address={account.address}
            active={active}
            backupUnverified={deferredBackupAccountIds?.includes(account.id)}
            isReadOnly={viewModel.isReadOnly}
            label={discreet ? discreetAccountLabel(account) ?? t('home.privacy.accountHidden') : viewModel.accountLabel}
            maskedAddress={discreet ? undefined : viewModel.maskedAddress}
            pickerVisible={accountPickerVisible}
            onOpenAccountPicker={() => setAccountPickerVisible(true)}
          />

          <View style={styles.actionsRow}>
            <HomeAction kind="send" enabled={viewModel.canSend} label={t('nav.send')} onPress={onSend} />
            <HomeAction kind="swap" enabled={viewModel.canSwap} label={t('nav.swap')} onPress={onSwap} />
            <HomeAction kind="receive" enabled={viewModel.canRequest} label={t('receive.title')} onPress={onReceive} />
          </View>
          <View style={[styles.sectionHeader, tokenSection && styles.assetSectionSpacing]}>
            <View style={styles.categoryTitleRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('claimable.category.choose')}
                onPress={onOpenAssetCategory}
                disabled={!onOpenAssetCategory}
                style={styles.categoryTitleButton}
              >
                <Text style={styles.sectionTitle}>
                  {assetCategory === 'pools'
                    ? t('market.pools')
                    : assetCategory === 'claimable'
                      ? t('claimable.category.claimable')
                      : assetCategory === 'contracts'
                        ? t('assets.contract.category')
                        : t('claimable.category.assets')}
                </Text>
                <SmallChevron color={theme.colors.textSecondary} />
              </Pressable>
              {assetCategory === 'tokens' && claimableNowCount > 0 && onShowClaimable ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('claimable.hint') + ' ' + claimableNowCount}
                  onPress={onShowClaimable}
                  style={styles.claimableHintBadge}
                >
                  <SmallClock color={theme.colors.actionPrimaryPressed} />
                  <Text style={styles.claimableHintText}>{claimableNowCount}</Text>
                </Pressable>
              ) : null}
            </View>
            {tokenSection || onToggleBalances || canRefreshCategory ? (
              <View style={styles.sectionActions}>
                {canAddAsset ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('trustlines.add.title')}
                    onPress={() => {
                      if (!assetFiltersVisible) onManageAssets();
                    }}
                    style={({ pressed }) => [
                      styles.assetHeaderIcon,
                      styles.assetHeaderTextAction,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon name="plus" size={18} color={theme.colors.actionPrimary} />
                    <Text style={styles.assetHeaderActionLabel}>{t('home.assets.add')}</Text>
                  </Pressable>
                ) : null}
                {tokenSection || onToggleBalances ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('home.assetOptions.title')}
                    accessibilityState={{ disabled: !canOpenAssetOptions, expanded: canOpenAssetOptions && assetFiltersVisible }}
                    disabled={!canOpenAssetOptions}
                    onPress={openAssetOptions}
                    style={({ pressed }) => [
                      styles.assetHeaderIcon,
                      tokenSection && filtersApplied && styles.assetHeaderIconActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon name="listFilter" size={18}
                      color={tokenSection && filtersApplied ? theme.colors.actionPrimary : theme.colors.textSecondary} />
                  </Pressable>
                ) : null}
                {canRefreshCategory ? (
                  <RefreshAction
                    subtle
                    label={t(balanceStatus === 'failed' ? 'balance.cache.retry' : 'preferences.refresh')}
                    onPress={() => manualRefresh('button')}
                    busy={tokenSection && manualRefreshSource === 'button'}
                    disabled={!active || (tokenSection && (
                      balanceState.kind === 'loading' || manualRefreshSource === 'pull'
                    ))}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>
        <ScrollView
          style={styles.tokenScroll}
          contentContainerStyle={styles.tokenContent}
          refreshControl={canRefreshCategory ? (
            <RefreshControl
              onRefresh={() => manualRefresh('pull')}
              refreshing={tokenSection && manualRefreshSource === 'pull'}
              tintColor={theme.colors.actionPrimary}
            />
          ) : undefined}
          showsVerticalScrollIndicator={false}
        >
          {largeText ? freshnessNotice : null}
          {assetCategory === 'pools'
            ? poolsContent
            : assetCategory === 'claimable'
              ? claimableContent
              : assetCategory === 'contracts'
                ? contractsContent
                : renderPortfolio(
                  t,
                  balanceState,
                  discreet ? undefined : viewModel.accountAddress,
                  friendbotAvailable,
                  visibleFriendbotState,
                  verifiedInactive === true,
                  fundWithFriendbot,
                  () => manualRefresh('button'),
                  onOpenAsset,
                  visibleBalances,
                  nativeRow,
                  filtersApplied ? () => setAssetFilters(defaultHomeAssetFilters) : undefined,
                  formatNumber ? value => formatNumber(value, 7) : undefined,
                  discreet,
                  hideBalances,
                )}
        </ScrollView>
        {!largeText ? freshnessNotice : null}
      </View>
      {canOpenAssetOptions ? (
        <HomeAssetFiltersSheet
          visible={assetFiltersVisible}
          onClose={closeAssetOptions}
          onDismiss={onFiltersDismissed}
          filters={canFilterAssets ? assetFilters : undefined}
          hideBalances={hideBalances}
          onToggleBalances={onToggleBalances ? toggleBalancesFromMenu : undefined}
          onChange={updateFilters}
          canAddAsset={canAddAsset}
          onAddAsset={addFromFilters}
        />
      ) : null}
      <AccountPickerSheet
        active={active}
        hideAddresses={discreet}
        onToggleAddresses={onToggleAddresses}
        accounts={selectableAccounts}
        pendingBackupAccount={pendingBackupAccount}
        deferredBackupAccountIds={deferredBackupAccountIds}
        isWatchOnlyAccount={isWatchOnlyAccount}
        onAddAccount={onAddAccount}
        onRequestClose={() => setAccountPickerVisible(false)}
        onSelectAccount={onSelectAccount}
        selectedAccountId={account.id}
        visible={accountPickerVisible}
      />
    </Screen>
  );
}

function HomeAction({
  kind,
  enabled,
  label,
  onPress,
}: Readonly<{
  kind: 'send' | 'swap' | 'receive';
  enabled: boolean;
  label: string;
  onPress?: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const filled = kind === 'swap';
  const ink = filled ? theme.colors.onActionPrimary : enabled ? theme.colors.actionPrimary : theme.colors.textPrimary;
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={enabled ? onPress : undefined}
      style={({ pressed }) => [
        styles.action,
        filled ? styles.actionFilled : undefined,
        !enabled ? styles.actionDisabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <WalletActionIcon kind={kind} color={ink} size={18} />
      <Text style={[styles.actionText, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

function renderPortfolio(
  t: ReturnType<typeof useLocalization>['t'],
  state: HomeBalanceState,
  address: string | undefined,
  friendbotAvailable: boolean,
  friendbotState: FriendbotFundingState,
  verifiedInactive: boolean,
  onFundWithFriendbot: () => void,
  onRefresh: () => void,
  onOpenAsset: (asset: BalanceAsset) => void,
  visibleBalances: readonly BalanceLine[],
  nativeRow: React.ReactNode,
  onClearFilters?: () => void,
  formatAmount?: (value: string) => string,
  discreet?: boolean,
  hideBalances?: boolean,
): React.ReactNode {
  if (state.kind === 'loading') {
    return <ListLoadingPlaceholder title={t('home.loadingAssets')} />;
  }

  if (state.kind === 'error') {
    return (
      <NativeStateView
        description={t('home.balancesLoadError')}
        title={t('home.balancesUnavailable')}
        tone="error"
        action={<NativeButton label={t('balance.cache.retry')} variant="secondary" onPress={onRefresh} />}
      />
    );
  }

  if (state.snapshot.status === 'inactive') {
    return (
      <InactiveAccountPanel
        address={address}
        stale={state.stale}
        refreshFailed={state.refreshFailed}
        verifiedInactive={verifiedInactive}
        friendbotAvailable={friendbotAvailable}
        friendbotState={friendbotState}
        onFundWithFriendbot={onFundWithFriendbot}
        onRefresh={onRefresh}
      />
    );
  }

  if (state.snapshot.status === 'unsupported-account') {
    return (
      <NativeStateView
        description={t('home.contractAssetsUnavailableDescription')}
        title={t('home.assetsUnavailable')}
      />
    );
  }

  return (
    <AssetList
      discreet={discreet}
      hideBalances={hideBalances}
      formatAmount={formatAmount}
      balances={visibleBalances}
      emptyState={onClearFilters ? (
        <NativeStateView
          title={t('home.assetFilters.noMatches')}
          action={<NativeButton label={t('home.assetFilters.clear')} variant="secondary" onPress={onClearFilters} />}
        />
      ) : undefined}
      hiddenLiquidityPoolShareCount={state.snapshot.hiddenLiquidityPoolShareCount}
      onOpenAsset={onOpenAsset}
    >
      {nativeRow}
    </AssetList>
  );
}
