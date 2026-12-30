import { stripAmountPadding } from '@ui/formatDisplayAmount';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme, useThemedStyles } from '@ui/theme';

import type { AccountRecord } from '../../capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { useBalanceDisplay } from './useBalanceDisplay';
import { matchingNativeBalance, useNativeBalanceBreakdown } from './useNativeBalanceBreakdown';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import type { NativeBalanceBreakdown } from '@capabilities/balance/nativeBalanceBreakdown';
import { BalanceFreshnessNotice } from './components/BalanceFreshnessNotice';
import { BottomSheetHeader } from '@ui/components/BottomSheet';
import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import { AppIcon } from '@ui/components/AppIcon';
import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import {
  projectCreditBalanceAvailability,
  type CreditBalanceAvailability,
} from '../../capabilities/balance/creditBalanceAvailability';
import { useLocalization } from '../../locale';
import {
  canRemoveIssuedBalance,
  canSendBalance,
  resolveAssetDetailsSnapshot,
  type AssetDetailsSnapshotState,
} from './assetDetails';
import { assetDetailsArtworkSize, createAssetDetailsSheetStyles } from './assetDetailsSheetStyles';
import { placeIssuerPopover, type IssuerPopoverPlacement } from './issuerPopoverPlacement';

type Props = Readonly<{
  asset: BalanceAsset;
  favorite?: Readonly<{ selected: boolean; onToggle: () => void; error?: boolean }>;
  account: AccountRecord;
  balanceDependencies: BalanceProductDependencies;
  active: boolean;
  invalidationRevision: number;
  canSign: boolean;
  onClose: () => void;
  copyPublicText: (text: string) => Promise<void>;
  onSend: (asset: BalanceAsset) => void;
  onRemove: (asset: Extract<BalanceAsset, { kind: 'credit' }>) => void;
}>;

type IssuerPopover = Readonly<{
  issuer: string;
  placement: IssuerPopoverPlacement;
  copy: 'idle' | 'confirm' | 'copying' | 'copied' | 'failed';
}>;

type ViewState =
  Readonly<{ kind: 'loading' }> | Readonly<{ kind: 'error'; message: string }> | AssetDetailsSnapshotState;

export function AssetDetailsSheet({
  asset,
  favorite,
  account,
  balanceDependencies,
  active,
  invalidationRevision,
  canSign,
  onClose,
  copyPublicText,
  onSend,
  onRemove,
}: Props): React.JSX.Element {
  const { t } = useLocalization();
  const theme = useAppTheme();
  const styles = useThemedStyles(createAssetDetailsSheetStyles);
  // Android starts nested scrolling only when content exceeds the viewport.
  const [bodyHeight, setBodyHeight] = useState(0);
  const { state: balanceState, refresh } = useBalanceDisplay(
    account,
    balanceDependencies,
    active,
    invalidationRevision,
  );
  const state: ViewState =
    balanceState.kind === 'ready' ? resolveAssetDetailsSnapshot(balanceState.snapshot, asset) : balanceState;
  const line = state.kind === 'ready' ? state.line : undefined;
  const issuer = active && line && asset.kind === 'credit' ? asset.issuer : undefined;
  const host = useRef<React.ComponentRef<typeof SafeAreaView>>(null);
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const measureEpoch = useRef(0);
  const currentIssuer = useRef(issuer);
  currentIssuer.current = issuer;
  const [issuerPopover, setIssuerPopover] = useState<IssuerPopover | null>(null);
  const livePopover = useRef(issuerPopover);
  const displayPopover = issuerPopover?.issuer === issuer ? issuerPopover : null;
  const dismissIssuer = useCallback(() => {
    measureEpoch.current += 1;
    livePopover.current = null;
    setIssuerPopover(null);
  }, []);
  useEffect(() => {
    dismissIssuer();
    return () => {
      measureEpoch.current += 1;
      livePopover.current = null;
    };
  }, [issuer, dismissIssuer]);
  useEffect(() => {
    if (!displayPopover) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissIssuer();
      return true;
    });
    return () => back.remove();
  }, [displayPopover, dismissIssuer]);

  const openIssuer = () => {
    const pane = host.current;
    const item = anchor.current;
    if (!issuer || !pane || !item) return;
    const epoch = ++measureEpoch.current;
    pane.measureInWindow((_x: number, y: number, width: number, height: number) => {
      if (epoch !== measureEpoch.current || currentIssuer.current !== issuer) return;
      item.measureInWindow((_x, rowY, _width, rowHeight) => {
        if (epoch !== measureEpoch.current || currentIssuer.current !== issuer || anchor.current !== item) return;
        const placement = placeIssuerPopover(width, height, rowY - y, rowHeight);
        if (!placement) return;
        const next = { issuer, placement, copy: 'idle' } as const;
        livePopover.current = next;
        setIssuerPopover(next);
      });
    });
  };
  const requestIssuerCopy = () => {
    const current = displayPopover;
    if (!current || livePopover.current !== current || current.issuer !== currentIssuer.current ||
        (current.copy !== 'idle' && current.copy !== 'copied')) return;
    const next = { ...current, copy: 'confirm' } as const;
    livePopover.current = next;
    setIssuerPopover(next);
  };
  const confirmIssuerCopy = async () => {
    const current = displayPopover;
    if (!current || livePopover.current !== current || current.issuer !== currentIssuer.current ||
        (current.copy !== 'confirm' && current.copy !== 'failed')) return;
    const next = { ...current, copy: 'copying' } as const;
    livePopover.current = next;
    setIssuerPopover(next);
    let copy: IssuerPopover['copy'] = 'copied';
    try {
      await copyPublicText(current.issuer);
    } catch {
      copy = 'failed';
    }
    if (livePopover.current !== next || currentIssuer.current !== current.issuer) return;
    const updated = { ...next, copy };
    livePopover.current = updated;
    setIssuerPopover(updated);
  };
  const actionable = active && balanceState.kind === 'ready' && !balanceState.stale && !balanceState.refreshing;
  const nativeReady = actionable && asset.kind === 'native' && !!line;
  const nativeDetails = useNativeBalanceBreakdown(
    account,
    balanceDependencies,
    nativeReady,
    invalidationRevision,
    balanceState.kind === 'ready' ? balanceState.lastSuccessfulUpdateAt?.getTime() : undefined,
  );
  const safeNativeDetails =
    line && asset.kind === 'native' ? matchingNativeBalance(nativeDetails, line.balance, !nativeReady) : undefined;

  const body = (
      <ScrollView
        key="asset-details-scroll"
        nestedScrollEnabled
        pointerEvents={displayPopover ? 'none' : 'auto'}
        accessibilityElementsHidden={!!displayPopover}
        importantForAccessibility={displayPopover ? 'no-hide-descendants' : 'auto'}
        onLayout={Platform.OS === 'android' ? event => setBodyHeight(event.nativeEvent.layout.height) : undefined}
        bounces={Platform.OS === 'ios'}
        overScrollMode="never"
        style={styles.body}
        contentContainerStyle={[
          styles.bodyContent,
          Platform.OS === 'android' ? { minHeight: bodyHeight + 1 } : undefined,
        ]}
        stickyHeaderIndices={[0]}
      >
        <View style={styles.headerContainer}>
          {Platform.OS === 'android' ? (
            <View style={styles.dragTarget}>
              <View style={styles.dragHandle} />
            </View>
          ) : null}
          <BottomSheetHeader
            title={asset.kind === 'native' ? t('home.asset.balanceTitle') : asset.code}
            closeLabel={t('common.close')}
            onClose={onClose}
            headerActions={[...(favorite ? [{
              icon: favorite.selected ? 'starFilled' as const : 'star' as const,
              label: t(favorite.selected ? 'home.asset.unfavorite' : 'home.asset.favorite'),
              onPress: favorite.onToggle,
              disabled: !active,
              selected: favorite.selected,
              color: theme.colors.actionPrimary,
            }] : []), {
              icon: 'refresh',
              label: t('preferences.refresh'),
              onPress: () => refresh(undefined, true),
              busy: balanceState.kind === 'ready' && balanceState.refreshing,
              disabled: !active || balanceState.kind === 'loading',
            }]}
          />
        </View>
        <View style={styles.insetBody}>
          {favorite?.error ? (
            <Text accessibilityRole="alert" style={styles.warning}>{t('home.asset.favoriteError')}</Text>
          ) : null}
          <BalanceFreshnessNotice state={balanceState} onRefresh={refresh} showRefreshStatus={false} />
          {state.kind === 'loading' ? (
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={t('home.asset.loading')}
              accessibilityState={{ busy: true }}
              style={styles.details}
            >
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={styles.loadingTitle}>{t('home.asset.loading')}</Text>
                <View style={styles.balanceBlock}>
                  <SkeletonBlock style={styles.loadingArtwork} />
                  {asset.kind !== 'native' ? <SkeletonBlock style={styles.loadingTotal} /> : null}
                </View>
                <View style={styles.card}>
                  {[0, 1].map(row => (
                    <View key={row} style={styles.cardRow}>
                      <SkeletonBlock style={styles.loadingField} />
                      <SkeletonBlock style={styles.loadingValue} />
                    </View>
                  ))}
                </View>
              </View>
            </View>
          ) : state.kind === 'error' ? (
            <View style={styles.status}>
              <Text style={styles.statusText}>{t('home.asset.error')}</Text>
            </View>
          ) : state.kind === 'inactive' ? (
            <View style={styles.status}>
              <Text style={styles.statusText}>{t('home.asset.inactive')}</Text>
            </View>
          ) : state.kind === 'unsupported-account' || state.kind === 'missing' || !line ? (
            <View style={styles.status}>
              <Text style={styles.statusText}>{t('home.asset.missing')}</Text>
            </View>
          ) : asset.kind === 'native' ? (
            <NativeBalance canSign={canSign} line={line} breakdown={safeNativeDetails} styles={styles} t={t} />
          ) : (
            <IssuedAsset
              asset={asset}
              canSend={canSign && actionable && canSendBalance(line)}
              canRemove={canSign && actionable && canRemoveIssuedBalance(line)}
              availability={projectCreditBalanceAvailability(line)}
              actionUnavailableReason={
                !canSign
                  ? t('home.asset.readOnlySpendable')
                  : !actionable
                    ? t('assets.availability.refreshRequired')
                    : undefined
              }
              issuerAnchor={anchor}
              issuerExpanded={!!displayPopover}
              onOpenIssuer={openIssuer}
              line={line}
              onRemove={() => onRemove(asset)}
              onSend={() => onSend(asset)}
              styles={styles}
              t={t}
            />
          )}
        </View>
      </ScrollView>
  );
  return (
    <SafeAreaView ref={host} edges={['bottom']} style={styles.sheet} accessibilityViewIsModal
      onAccessibilityEscape={displayPopover ? dismissIssuer : onClose} onLayout={dismissIssuer}
    >
      {displayPopover ? [
        body,
        <View key="issuer-popover" style={styles.issuerOverlay}
          accessibilityViewIsModal onAccessibilityEscape={dismissIssuer}>
          <Pressable style={styles.issuerOverlay} accessibilityRole="button"
            accessibilityLabel={t('common.close')} onPress={dismissIssuer} />
          <View style={[styles.issuerPopover, displayPopover.placement]}>
            <ScrollView style={styles.issuerPopoverScroll} bounces={false}>
              <View style={styles.issuerValue}>
                <Text selectable style={styles.issuerAddress}>{displayPopover.issuer}</Text>
                {displayPopover.copy !== 'idle' && displayPopover.copy !== 'copied' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('home.asset.confirmCopyIssuer')}
                    accessibilityHint={t('home.asset.copyIssuerWarning')}
                    accessibilityState={{ disabled: displayPopover.copy === 'copying' }}
                    disabled={displayPopover.copy === 'copying'}
                    onPress={() => void confirmIssuerCopy()}
                    style={styles.issuerConfirm}
                  >
                    <Text accessibilityLiveRegion="polite" style={styles.issuerConfirmText}>
                      {t('home.asset.confirmCopyIssuer')}
                    </Text>
                  </Pressable>
                ) : (
                  <HeaderActionButton action={{
                    label: t(displayPopover.copy === 'copied' ? 'common.copied' : 'home.asset.copyIssuer'),
                    icon: <AppIcon name={displayPopover.copy === 'copied' ? 'check' : 'copy'} size={18} />,
                    onPress: requestIssuerCopy,
                  }} />
                )}
              </View>
              {displayPopover.copy === 'failed' ? (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.warning}>
                  {t('accounts.copy.error')}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>,
      ] : body}
    </SafeAreaView>
  );
}

function NativeBalance({
  line,
  breakdown,
  canSign,
  styles,
  t,
}: Readonly<{
  line: BalanceLine;
  breakdown?: NativeBalanceBreakdown;
  canSign: boolean;
  styles: ReturnType<typeof createAssetDetailsSheetStyles>;
  t: (key: string, params?: Record<string, string>) => string;
}>): React.JSX.Element {
  return (
    <View style={styles.details}>
      <View style={styles.balanceBlock}>
        <TokenAssetIcon asset={{ kind: 'native', code: 'XLM' }} size={assetDetailsArtworkSize} />
      </View>
      <BalanceCard label={t('home.asset.accountBalance')} styles={styles} value={line.balance} />
      <BalanceCard
        label={t('home.asset.available')}
        styles={styles}
        value={breakdown?.available ?? t('home.asset.availableUnavailable')}
      />
      {!canSign ? <Text style={styles.warning}>{t('home.asset.readOnlySpendable')}</Text> : null}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.asset.reserved')}</Text>
        {breakdown ? (
          <>
            <BalanceDetailRow label={t('home.asset.reserved')} value={breakdown.reserved} styles={styles} />
            <BalanceDetailRow label={t('home.asset.baseReserve')} value={breakdown.accountMinimum} styles={styles} />
            <BalanceDetailRow
              label={t('home.asset.grossEntryReserve')}
              value={breakdown.grossEntryReserve}
              styles={styles}
            />
            <BalanceDetailRow
              label={t('home.asset.sponsorshipOffset')}
              value={breakdown.sponsorshipOffset}
              styles={styles}
            />
            <BalanceDetailRow
              label={t('home.asset.sellingLiabilities')}
              value={breakdown.sellingLiabilities}
              styles={styles}
            />
            <BalanceDetailRow
              label={t('home.asset.subentries')}
              value={String(breakdown.subentryCount)}
              styles={styles}
            />
            <BalanceDetailRow
              label={t('home.asset.sponsoring')}
              value={String(breakdown.numSponsoring)}
              styles={styles}
            />
            <BalanceDetailRow
              label={t('home.asset.sponsored')}
              value={String(breakdown.numSponsored)}
              styles={styles}
            />
          </>
        ) : (
          <Text style={styles.helper}>{t('home.asset.reservedUnavailable')}</Text>
        )}
      </View>
      {breakdown ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('home.asset.trustlines')}</Text>
          {breakdown.trustlines.length ? (
            breakdown.trustlines.map(lineItem => (
              <View key={lineItem.code + ':' + lineItem.issuer} style={styles.trustline}>
                <Text style={styles.cardLabel}>{lineItem.code}</Text>
                <Text selectable style={styles.trustlineIssuer}>
                  {lineItem.issuer}
                </Text>
                <Text style={styles.helper}>
                  {lineItem.authorized ? t('home.asset.trustlineAuthorized') : t('home.asset.trustlineRestricted')}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.helper}>{t('home.asset.noTrustlines')}</Text>
          )}
          <Text style={styles.helper}>{t('home.asset.trustlineReserveNote')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function BalanceDetailRow({
  label,
  value,
  styles,
}: Readonly<{
  label: string;
  value: string;
  styles: ReturnType<typeof createAssetDetailsSheetStyles>;
}>): React.JSX.Element {
  return (
    <View style={styles.cardRow}>
      <Text style={styles.cardLabel}>{label}</Text>
      <Text selectable style={styles.cardValue}>
        {stripAmountPadding(value)}
      </Text>
    </View>
  );
}

function IssuedAsset({
  asset,
  line,
  canSend,
  canRemove,
  availability,
  actionUnavailableReason,
  issuerAnchor,
  issuerExpanded,
  onOpenIssuer,
  onSend,
  onRemove,
  styles,
  t,
}: Readonly<{
  asset: Extract<BalanceAsset, { kind: 'credit' }>;
  line: BalanceLine;
  canSend: boolean;
  canRemove: boolean;
  availability: CreditBalanceAvailability;
  actionUnavailableReason?: string;
  issuerAnchor: React.RefObject<React.ComponentRef<typeof View> | null>;
  issuerExpanded: boolean;
  onOpenIssuer: () => void;
  onSend: () => void;
  onRemove: () => void;
  styles: ReturnType<typeof createAssetDetailsSheetStyles>;
  t: (key: string, params?: Record<string, string>) => string;
}>): React.JSX.Element {
  const sendReason = canSend
    ? undefined
    : actionUnavailableReason ??
      (availability.sendBlockedReason ? t(`assets.availability.send.${availability.sendBlockedReason}`) : undefined);
  const removeReason = canRemove
    ? undefined
    : actionUnavailableReason ??
      (availability.removeBlockedReason
        ? t(`assets.availability.remove.${availability.removeBlockedReason}`)
        : undefined);
  return (
    <View style={styles.details}>
      <View style={styles.balanceBlock}>
        <TokenAssetIcon asset={asset} size={assetDetailsArtworkSize} />
        <Text style={styles.amount}>{stripAmountPadding(line.balance)}</Text>
        <Text style={styles.code}>{asset.code}</Text>
      </View>
      <View style={styles.card}>
        <View ref={issuerAnchor} collapsable={false}>
          <Pressable style={styles.cardRow} accessibilityRole="button"
            accessibilityState={{ expanded: issuerExpanded }}
            accessibilityLabel={t('home.asset.issuer') + ': ' + formatPublicAddress(asset.issuer)}
            onPress={onOpenIssuer}>
            <Text style={styles.cardLabel}>{t('home.asset.issuer')}</Text>
            <Text style={styles.cardValue}>{formatPublicAddress(asset.issuer)}</Text>
            <AppIcon name="chevronUp" size={14} color={styles.cardLabel.color} />
          </Pressable>
        </View>
        <BalanceDetailRow
          label={t('assets.availability.available')}
          value={availability.available ?? t('assets.availability.unknown')}
          styles={styles}
        />
        <BalanceDetailRow
          label={t('assets.availability.sellingLiabilities')}
          value={availability.sellingLiabilities ?? t('assets.availability.unknown')}
          styles={styles}
        />
        <BalanceDetailRow
          label={t('assets.availability.buyingLiabilities')}
          value={availability.buyingLiabilities ?? t('assets.availability.unknown')}
          styles={styles}
        />
        {line.limit ? <BalanceDetailRow label={t('home.asset.limit')} value={line.limit} styles={styles} /> : null}
        <BalanceDetailRow
          label={t('assets.availability.receivingCapacity')}
          value={availability.receivingCapacity ?? t('assets.availability.unknown')}
          styles={styles}
        />
        <BalanceDetailRow
          label={t('assets.availability.authorization')}
          value={t(`assets.availability.authorization.${availability.authorization}`)}
          styles={styles}
        />
        <BalanceDetailRow
          label={t('assets.availability.clawback')}
          value={t(
            availability.clawbackEnabled === undefined
              ? 'assets.availability.unknown'
              : availability.clawbackEnabled
                ? 'assets.availability.enabled'
                : 'assets.availability.disabled',
          )}
          styles={styles}
        />
        {availability.clawbackEnabled ? (
          <Text style={styles.helper}>{t('assets.availability.clawbackHint')}</Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          accessibilityHint={sendReason}
          disabled={!canSend}
          onPress={() => {
            if (canSend) onSend();
          }}
          style={[styles.action, canSend ? undefined : styles.disabled]}
        >
          <Text style={styles.actionText}>{t('home.asset.send')}</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canRemove }}
        accessibilityHint={removeReason}
        disabled={!canRemove}
        onPress={() => {
          if (canRemove) onRemove();
        }}
        style={[styles.remove, canRemove ? undefined : styles.disabled]}
      >
        <Text style={styles.removeText}>{t('home.asset.remove')}</Text>
      </Pressable>
    </View>
  );
}

function BalanceCard({
  label,
  value,
  styles,
}: Readonly<{
  label: string;
  value: string;
  styles: ReturnType<typeof createAssetDetailsSheetStyles>;
}>): React.JSX.Element {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{label}</Text>
      <View style={styles.cardRow}>
        <Text style={styles.cardLabel}>XLM</Text>
        <Text style={styles.cardValue}>{stripAmountPadding(value)}</Text>
      </View>
    </View>
  );
}
