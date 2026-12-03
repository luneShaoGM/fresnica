import type { XlmQuotePort } from '@capabilities/valuation/xlmQuote';
import { useXlmQuote } from '@features/valuation/useXlmQuote';
import { estimateFiat } from '@capabilities/valuation/xlmQuote';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { Screen } from '@ui/components';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { NativeStateView } from '@ui/components/NativeStateView';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import type { AccountRecord } from '../../capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { useBalanceDisplay } from './useBalanceDisplay';
import { BalanceFreshnessNotice } from './components/BalanceFreshnessNotice';
import type { BalanceAsset } from '../../capabilities/balance/types';
import {
  fundTestnetAccountWithFriendbot,
  isFriendbotFundingAvailable,
  type FriendbotDependencies,
} from '../../capabilities/network/fundTestnetAccountWithFriendbot';
import { useLocalization } from '../../locale';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import { discreetAccountLabel } from '@features/accounts/discreetAccountLabel';
import { AccountSummary } from './components/AccountSummary';
import { AssetList, PinnedNativeAssetRow } from './components/AssetList';
import { matchingNativeBalance, useNativeBalanceBreakdown } from './useNativeBalanceBreakdown';
import { SmallChevron, SmallClock } from '../../ui/components/SmallIcons';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { RefreshAction } from '@ui/components/RefreshAction';
import { InactiveAccountPanel, type FriendbotFundingState } from './components/InactiveAccountPanel';
import { NetworkStatus } from './components/NetworkStatus';
import { createHomeViewModel, type HomeBalanceState } from './homeViewModel';
import { createStyles } from './styles';

type Props = Readonly<{
  xlmQuotes?: XlmQuotePort;
  account: AccountRecord;
  selectableAccounts: readonly AccountRecord[];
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
  onOrders?: () => void;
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
}>;

export function HomeScreen({
  xlmQuotes,
  account,
  selectableAccounts,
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
  onOrders,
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
    void Promise.resolve(refreshBalances(onManualRefresh)).finally(() => {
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

  const nativeRow =
    assetCategory === 'tokens' && nativeLine ? (
      <PinnedNativeAssetRow
        discreet={discreet}
        showReserve={displayPreferences?.reserveDisplay}
        formatAmount={formatNumber ? value => formatNumber(value, 7) : undefined}
        line={nativeLine}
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
    assetCategory === 'tokens' ? (
      <BalanceFreshnessNotice state={balanceState} onRefresh={refreshBalances} showRefreshStatus={false} />
    ) : null;

  return (
    <Screen scrollable={false} contentInset="none" safeAreaEdges={['top', 'right', 'left']}>
      <View style={styles.homeLayout}>
        <ScrollView
          style={styles.headerScroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.brandLockup}>
              <AppBrandMark />
              <Text numberOfLines={1} style={styles.brand}>
                Fresnica
              </Text>
            </View>
            <NetworkStatus networkLabel={viewModel.networkLabel} onPress={onSwitchNetwork} />
          </View>

          <AccountSummary
            address={account.address}
            active={active}
            accountKindLabel={viewModel.accountKindLabel}
            isReadOnly={viewModel.isReadOnly}
            label={discreet ? discreetAccountLabel(account) ?? t('home.privacy.accountHidden') : viewModel.accountLabel}
            maskedAddress={discreet ? undefined : viewModel.maskedAddress}
            pickerVisible={accountPickerVisible}
            onOpenAccountPicker={() => setAccountPickerVisible(true)}
          />

          <View style={styles.actionsRow}>
            <HomeAction enabled={viewModel.canSend} label={t('nav.send')} onPress={onSend} />
            <HomeAction enabled={viewModel.canSwap} label={t('nav.swap')} onPress={onSwap} />
            <HomeAction enabled={viewModel.canRequest} label={t('receive.title')} onPress={onReceive} />
          </View>

          <View style={styles.sectionHeader}>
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
            {onOrders || assetCategory === 'tokens' || canRefreshCategory ? (
              <View style={styles.sectionActions}>
                {onOrders ? (
                  <Pressable accessibilityRole="button" onPress={onOrders} style={styles.sectionLinkButton}>
                    <Text style={styles.sectionLink}>{t('market.orders')}</Text>
                  </Pressable>
                ) : null}
                {assetCategory === 'tokens' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !viewModel.canManageAssets }}
                    disabled={!viewModel.canManageAssets}
                    onPress={viewModel.canManageAssets ? onManageAssets : undefined}
                    style={({ pressed }) => [styles.sectionLinkButton, pressed ? styles.pressed : undefined]}
                  >
                    <Text style={[styles.sectionLink, !viewModel.canManageAssets ? styles.sectionLinkDisabled : undefined]}>
                      Add asset
                    </Text>
                  </Pressable>
                ) : null}
                {canRefreshCategory ? (
                  <RefreshAction
                    subtle
                    label={t('preferences.refresh')}
                    onPress={() => manualRefresh('button')}
                    busy={assetCategory === 'tokens' && manualRefreshSource === 'button'}
                    disabled={!active || (assetCategory === 'tokens' && (
                      balanceState.kind === 'loading' || manualRefreshSource === 'pull'
                    ))}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>
        {!largeText && nativeRow ? <View style={styles.nativeFixedWrap}>{nativeRow}</View> : null}
        <ScrollView
          style={styles.tokenScroll}
          contentContainerStyle={styles.tokenContent}
          refreshControl={canRefreshCategory ? (
            <RefreshControl
              onRefresh={() => manualRefresh('pull')}
              refreshing={assetCategory === 'tokens' && manualRefreshSource === 'pull'}
              tintColor={theme.colors.actionPrimary}
            />
          ) : undefined}
          showsVerticalScrollIndicator={false}
        >
          {largeText ? freshnessNotice : null}
          {largeText ? nativeRow : null}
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
                  refreshBalances,
                  onOpenAsset,
                  formatNumber ? value => formatNumber(value, 7) : undefined,
                  discreet,
                )}
        </ScrollView>
        {!largeText ? freshnessNotice : null}
      </View>
      <AccountPickerSheet
        active={active}
        hideAddresses={discreet}
        accounts={selectableAccounts}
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
  enabled,
  label,
  onPress,
}: Readonly<{
  enabled: boolean;
  label: string;
  onPress?: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={enabled ? onPress : undefined}
      style={({ pressed }) => [
        styles.action,
        !enabled ? styles.actionDisabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Text style={styles.actionText}>{label}</Text>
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
  formatAmount?: (value: string) => string,
  discreet?: boolean,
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
      />
    );
  }

  if (state.snapshot.status === 'inactive') {
    return (
      <InactiveAccountPanel
        address={address}
        stale={state.stale}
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
      formatAmount={formatAmount}
      balances={state.snapshot.balances}
      hiddenLiquidityPoolShareCount={state.snapshot.hiddenLiquidityPoolShareCount}
      onOpenAsset={onOpenAsset}
    />
  );
}
