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
  discreet?: boolean;
  formatAmount?: (value: string) => string;
  hiddenLiquidityPoolShareCount: number;
  onOpenAsset: (asset: BalanceLine['asset']) => void;
}>;

export function AssetList({
  balances,
  discreet = false,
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

  if (issued.length === 0) {
    return (
      <View style={styles.stateBox}>
        <Text style={styles.stateText}>{t('home.assets.emptyIssued')}</Text>
        {hiddenPoolNotice}
      </View>
    );
  }

  return (
    <View>
      <View style={styles.issuedAssetGroup}>
        {issued.map((line, index) => {
          const assetKey = line.asset.kind === 'native' ? 'XLM' : `${line.asset.code}:${line.asset.issuer}`;

          return (
            <Pressable
              accessibilityLabel={
                discreet
                  ? `${line.asset.code}, ${t('home.privacy.balanceHidden')}`
                  : `${line.asset.code} ${line.asset.kind === 'credit' ? line.asset.issuer : ''} balance ${formatAmount(line.balance)}`
              }
              accessibilityRole="button"
              key={assetKey}
              onPress={() => onOpenAsset(line.asset)}
              style={({ pressed }) => [
                styles.assetRow,
                styles.issuedAssetRow,
                index < issued.length - 1 ? styles.issuedAssetDivider : undefined,
                largeText ? styles.assetRowLargeText : undefined,
                pressed ? styles.pressed : undefined,
              ]}
            >
              <View style={styles.assetBadge}>
                <TokenAssetIcon asset={line.asset} size={40} resizeMode="cover" />
              </View>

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
                    selectable={!discreet}
                    style={styles.assetBalance}
                  >
                    {discreet ? '••••' : formatAmount(line.balance)}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      {hiddenPoolNotice}
    </View>
  );
}

// Separate from the independently scrolling issued-asset list. Native XLM is
// kept in the pinned position even when the issued list is filtered and can show trustworthy reserve metadata.
export function PinnedNativeAssetRow({
  line,
  discreet = false,
  breakdown,
  balanceStatus,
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
  breakdown?: NativeBalanceBreakdown;
  balanceStatus?: 'stale' | 'failed';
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
  const canToggle = !discreet && availableFiat !== undefined && currency !== undefined && quoteFresh;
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
    <View testID="home-xlm-fixed" style={styles.pinnedNative}>
      <View style={[styles.assetRow, styles.nativeAssetRow, largeText ? styles.assetRowLargeText : undefined]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.asset.openNativeDetails')}
          accessibilityHint={balanceStatus ? t(balanceStatus === 'failed' ? 'balance.cache.failed' : 'balance.cache.stale') : undefined}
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
            discreet
              ? t('home.privacy.balanceHidden')
              : fiatVisible
                ? `${t('preferences.estimate')}: ≈ ${formatFiat(availableFiat!)} ${currency}`
                : `${formatAmount(breakdown?.available ?? line.balance)} XLM`
          }
          accessibilityHint={
            discreet ? undefined : t(canToggle ? 'home.asset.toggleFiat' : 'home.asset.fiatUnavailable')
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
              {discreet
                ? '••••'
                : fiatVisible
                  ? `≈ ${formatFiat(availableFiat!)} ${currency}`
                  : formatAmount(breakdown?.available ?? line.balance)}
            </Text>
          </View>
        </Pressable>
      </View>
      {discreet ? null : showReserve ? (
        <View style={styles.nativeBreakdownRow}>
          <View
            accessible
            accessibilityLabel={`${t('home.asset.reserved')} ${breakdown ? formatAmount(breakdown.reserved) : '—'} XLM`}
            style={styles.nativeReserveGroup}
          >
            <View style={styles.nativeReserveLock}>
              <SmallLock color={theme.colors.textSecondary} />
            </View>
            <Text style={styles.nativeBreakdownText}>{t('home.asset.reserved')}</Text>
            <View style={styles.nativeReserveAmount}>
              <Image accessible={false} source={xlmSymbol} resizeMode="contain" style={styles.nativeReserveSymbol} />
              <Text numberOfLines={largeText ? undefined : 1} ellipsizeMode="tail" style={styles.nativeBreakdownValue}>
                {breakdown ? formatAmount(breakdown.reserved) : '—'}
              </Text>
            </View>
          </View>
          {quoteFresh && reserveFiat !== undefined && currency ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('home.asset.reserved')}, ${t('preferences.estimate')}: ≈ ${formatFiat(reserveFiat)} ${currency}`}
              onPress={toggleBalance}
              disabled={!canToggle}
            >
              <Text style={styles.nativeReserveFiat}>
                ≈ {formatFiat(reserveFiat)} {currency}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : quoteFresh && availableFiat !== undefined && currency ? (
        <Text style={styles.nativeReserveFiat}>
          ≈ {formatFiat(availableFiat)} {currency}
        </Text>
      ) : null}
    </View>
  );
}
