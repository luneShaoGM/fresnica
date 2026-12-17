import React, { useState } from 'react';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { assetIssuerSublabel } from '../../assets/assetSelection';
import { useTokenIconContext } from '../../assets/tokenIconContext';
import { Image, Pressable, Text, useWindowDimensions, View } from 'react-native';

import type { BalanceLine } from '../../../capabilities/balance/types';
import type { NativeBalanceBreakdown } from '../../../capabilities/balance/nativeBalanceBreakdown';
import { useAppTheme, useThemedStyles } from '@ui/theme';
import { SmallLock } from '@ui/components/SmallIcons';
import { useLocalization } from '../../../locale';
import { createStyles } from '../styles';
import { formatHomeAmount } from '../formatHomeAmount';

const xlmSymbol = require('../../../ui/assets/token/xlmSymbol.png');

type Props = Readonly<{
  balances: readonly BalanceLine[];
  children?: React.ReactNode;
  emptyState?: React.ReactNode;
  discreet?: boolean;
  hideBalances?: boolean;
  formatAmount?: (value: string) => string;
  hiddenLiquidityPoolShareCount: number;
  onOpenAsset: (asset: BalanceLine['asset']) => void;
}>;

export function AssetList({
  balances,
  children,
  emptyState,
  discreet = false,
  hideBalances = discreet,
  hiddenLiquidityPoolShareCount,
  onOpenAsset,
  formatAmount = formatHomeAmount,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const largeText = useWindowDimensions().fontScale > 1.5;
  const { service, snapshot } = useTokenIconContext();
  const issued = balances.filter(line => line.asset.kind === 'credit');
  const hiddenPoolNotice =
    hiddenLiquidityPoolShareCount > 0 ? (
      <Text style={styles.hiddenAssetsText}>
        {t('home.assets.poolPositionsNotListed', { count: hiddenLiquidityPoolShareCount })}
      </Text>
    ) : null;

  return (
    <View>
      <View style={styles.assetGroup}>
        {children}
        {issued.map((line, index) => {
          const assetKey = line.asset.kind === 'native' ? 'XLM' : `${line.asset.code}:${line.asset.issuer}`;
          const identity = !discreet && line.asset.kind === 'credit'
            ? `${line.asset.code} ${line.asset.issuer}`
            : line.asset.code;
          const rowStyle = [
            styles.assetRow,
            styles.issuedAssetRow,
            children || index > 0 ? styles.assetDivider : undefined,
            largeText ? styles.assetRowLargeText : undefined,
          ];
          const badge = (
            <View style={styles.assetBadge}>
              <TokenAssetIcon asset={line.asset} size={40} resizeMode="cover" />
            </View>
          );

          return (
            <Pressable
              accessibilityLabel={
                hideBalances
                  ? `${identity}, ${t('home.privacy.balanceHidden')}`
                  : `${identity} balance ${formatAmount(line.balance)}`
              }
              accessibilityRole="button"
              key={assetKey}
              onPress={() => onOpenAsset(line.asset)}
              style={({ pressed }) => [
                ...rowStyle,
                pressed ? styles.pressed : undefined,
              ]}
            >
              {badge}

              <View style={[styles.assetIdentity, largeText ? styles.assetIdentityLargeText : undefined]}>
                <Text numberOfLines={largeText ? undefined : 1} ellipsizeMode="middle" style={styles.assetCode}>
                  {line.asset.code}
                </Text>
                {discreet ? null : (
                  <Text numberOfLines={1} style={styles.assetIssuer}>
                    {line.asset.kind === 'credit'
                      ? assetIssuerSublabel(
                          line.asset.issuer,
                          snapshot.enabled ? service?.readDomain(line.asset) : undefined,
                        )
                      : 'Stellar native asset'}
                  </Text>
                )}
              </View>

              <View style={[styles.assetBalanceBlock, largeText ? styles.assetBalanceLargeText : undefined]}>
                <View style={styles.assetAmountRow}>
                  <TokenAssetIcon asset={line.asset} small size={12} />
                  <Text
                    numberOfLines={largeText ? undefined : 1}
                    ellipsizeMode="tail"
                    selectable={!hideBalances}
                    style={styles.assetBalance}
                  >
                    {hideBalances ? '••••' : formatAmount(line.balance)}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      {issued.length === 0 ? (emptyState ?? (
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>{t('home.assets.emptyIssued')}</Text>
        </View>
      )) : null}
      {!emptyState || issued.length > 0 ? hiddenPoolNotice : null}
    </View>
  );
}

// The first row of the shared asset group has additional verified reserve metadata.
export function NativeAssetRow({
  line,
  discreet = false,
  hideBalances = discreet,
  breakdown,
  balanceStatus,
  onRetry,
  showReserve = true,
  formatAmount = formatHomeAmount,
  onOpenAsset,
  t,
  currency,
  availableFiat,
  reserveFiat,
  quoteExpiresAt,
  formatFiat = value => value,
}: Readonly<{
  line: BalanceLine;
  discreet?: boolean;
  hideBalances?: boolean;
  breakdown?: NativeBalanceBreakdown;
  balanceStatus?: 'stale' | 'failed';
  onRetry?: () => void;
  showReserve?: boolean;
  formatAmount?: (value: string) => string;
  onOpenAsset: (asset: BalanceLine['asset']) => void;
  t: (key: string) => string;
  currency?: string;
  availableFiat?: string;
  reserveFiat?: string;
  quoteExpiresAt?: number;
  formatFiat?: (value: string) => string;
}>) {
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const largeText = useWindowDimensions().fontScale > 1.5;
  const [showFiat, setShowFiat] = useState(false);
  const quoteFresh = quoteExpiresAt === undefined || Date.now() < quoteExpiresAt;
  const canToggle = !hideBalances && availableFiat !== undefined && currency !== undefined && quoteFresh;
  const fiatVisible = showFiat && canToggle;
  const toggleBalance = () => {
    if (quoteExpiresAt !== undefined && Date.now() >= quoteExpiresAt) {
      setShowFiat(false);
      return;
    }
    if (canToggle) setShowFiat(value => !value);
  };
  if (line.asset.kind !== 'native') return null;
  return (
    <View style={styles.nativeAssetContent}>
      <View style={[styles.assetRow, styles.nativeAssetRow, largeText ? styles.assetRowLargeText : undefined]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.asset.openNativeDetails')}
          accessibilityHint={balanceStatus ? t(balanceStatus === 'failed' ? 'balance.cache.failed' : 'balance.cache.stale') : undefined}
          accessibilityActions={onRetry ? [{ name: 'retry', label: t('balance.cache.retry') }] : undefined}
          onAccessibilityAction={onRetry ? event => {
            if (event.nativeEvent.actionName === 'retry') onRetry();
          } : undefined}
          onPress={() => onOpenAsset(line.asset)}
          style={styles.nativeIdentityButton}
        >
          <View style={styles.assetBadge}>
            <TokenAssetIcon asset={line.asset} size={40} resizeMode="cover" />
          </View>
          <View style={styles.assetIdentity}>
            <Text numberOfLines={1} style={styles.nativeAssetCode}>
              XLM
            </Text>
            <Text
              numberOfLines={largeText ? undefined : 1}
              accessibilityLiveRegion={balanceStatus ? 'polite' : 'none'}
              accessibilityLabel={balanceStatus ? t(balanceStatus === 'failed' ? 'balance.cache.failed' : 'balance.cache.stale') : undefined}
              style={[styles.assetIssuer, balanceStatus === 'failed' && styles.balanceStaleLabel]}
            >
              {t(balanceStatus === 'failed' ? 'balance.cache.staleLabelFailed' :
                balanceStatus === 'stale' ? 'balance.cache.balanceLabel' :
                  breakdown ? 'home.asset.available' : 'home.asset.accountBalance')}
            </Text>
          </View>
        </Pressable>
        <Pressable
          testID="home-xlm-amount-toggle"
          accessibilityRole="button"
          accessibilityLabel={
            hideBalances
              ? t('home.privacy.balanceHidden')
              : fiatVisible
                ? `${t('preferences.estimate')}: ≈ ${formatFiat(availableFiat!)} ${currency}`
                : `${formatAmount(breakdown?.available ?? line.balance)} XLM`
          }
          accessibilityHint={
            hideBalances
              ? undefined
              : t(canToggle ? 'home.asset.toggleFiat' : 'home.asset.fiatUnavailable')
          }
          accessibilityState={{ disabled: !canToggle }}
          disabled={!canToggle}
          onPress={toggleBalance}
          style={[
            styles.assetBalanceBlock,
            styles.nativeAmountButton,
            largeText ? styles.assetBalanceLargeText : undefined,
          ]}
        >
          <View style={styles.assetAmountRow}>
            {fiatVisible ? null : (
              <Image accessible={false} source={xlmSymbol} resizeMode="contain" style={styles.nativeAmountSymbol} />
            )}
            <Text numberOfLines={largeText ? undefined : 1} ellipsizeMode="tail" style={styles.nativeAssetBalance}>
              {hideBalances
                ? '••••'
                : fiatVisible
                  ? `≈ ${formatFiat(availableFiat!)} ${currency}`
                  : formatAmount(breakdown?.available ?? line.balance)}
            </Text>
          </View>
        </Pressable>
      </View>
      {showReserve ? (
        <View style={styles.nativeBreakdownRow}>
          <View
            accessible
            accessibilityLabel={hideBalances ? `${t('home.asset.reserved')}, ${t('home.privacy.balanceHidden')}` : `${t('home.asset.reserved')} ${hideBalances ? '••••' : breakdown ? formatAmount(breakdown.reserved) : '—'} XLM`}
            style={styles.nativeReserveGroup}
          >
            <View style={styles.nativeReserveLock}>
              <SmallLock color={theme.colors.textSecondary} />
            </View>
            <Text style={styles.nativeBreakdownText}>{t('home.asset.reserved')}</Text>
            <View style={styles.nativeReserveAmount}>
              <Image accessible={false} source={xlmSymbol} resizeMode="contain" style={styles.nativeReserveSymbol} />
              <Text numberOfLines={largeText ? undefined : 1} ellipsizeMode="tail" style={styles.nativeBreakdownValue}>
                {hideBalances ? '••••' : breakdown ? formatAmount(breakdown.reserved) : '—'}
              </Text>
            </View>
          </View>
          {quoteFresh && reserveFiat !== undefined && currency ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={hideBalances ? t('home.privacy.balanceHidden') : `${t('home.asset.reserved')}, ${t('preferences.estimate')}: ≈ ${formatFiat(reserveFiat)} ${currency}`}
              onPress={toggleBalance}
              disabled={!canToggle}
            >
              <Text style={styles.nativeReserveFiat}>
                {hideBalances ? '••••' : `≈ ${formatFiat(reserveFiat)} ${currency}`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : quoteFresh && availableFiat !== undefined && currency ? (
        <Text style={styles.nativeReserveFiat} accessibilityLabel={hideBalances ? t('home.privacy.balanceHidden') : undefined}>
          {hideBalances ? '••••' : `≈ ${formatFiat(availableFiat)} ${currency}`}
        </Text>
      ) : null}
    </View>
  );
}
