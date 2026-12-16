import { TransactionDetailSkeleton } from './TransactionDetailSkeleton';
import type { ActivityLocalSwap } from './activityLocalSwap';
import { claimPredicateSummary } from './claimPredicateSummary';
import { AppIcon } from '@ui/components/AppIcon';
import { WalletAvatarFrame } from '@ui/components/WalletAvatarFrame';
import { TransactionDetailAction, TransactionDetailField, TransactionDetailsSection } from '@ui/components/TransactionResult/TransactionDetailsSection';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from 'react-native';

import type { AccountRecord } from '@capabilities/account/types';
import {
  loadHistoryOperationDetails,
  type HistoryOperationDetails,
} from '@capabilities/history/loadHistoryOperationDetails';
import {
  cacheHistoryReadyDetailBestEffort,
  readCachedHistoryDetail,
  readHistoryCacheSnapshotBestEffort,
  removeCachedHistoryDetailBestEffort,
  type HistoryProductDependencies,
} from '@capabilities/history/HistoryCacheHydration';
import type {
  HistoryAsset,
  HistoryDirection,
  HistoryEntry,
  HistoryParticipant,
  HistoryParticipantRole,
} from '@capabilities/history/types';
import { isPathSwap } from '@capabilities/history/pathPaymentHistory';
import type { StellarPaymentMemo } from '@capabilities/stellar/types';
import { Screen, StateView } from '@ui/components';
import { CenteredPageHeader, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';

import { CopyAddressButton } from '../accounts/CopyAddressButton';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';

import { ParticipantCard } from '../contacts/ParticipantCard';
import type { ContactBook, ContactScanner } from '../contacts/contactBook';
import { useLocalization } from '../../locale';
import { projectFeatureError } from '../featureError';
import { activityEntryPresentation } from './activityList';
import { createStyles } from './OperationDetailsScreen.styles';

type LoadState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | Readonly<{
      kind: 'loaded';
      result: HistoryOperationDetails;
      source: 'cache' | 'online';
      stale: boolean;
      refreshing: boolean;
      refreshFailed: boolean;
      lastSuccessfulHorizonUpdateAt?: Date;
    }>;

type Props = Readonly<{
  account: AccountRecord;
  accounts: readonly AccountRecord[];
  contacts?: ContactBook;
  scanner?: ContactScanner;
  operationId: string;
  dependencies?: HistoryProductDependencies;
  localSwap?: ActivityLocalSwap;
  loadingLayout?: 'standard' | 'swap';
  afterDetails?: React.ReactNode;
  active: boolean;
  invalidationRevision: number;
  onBack: () => void;
  openExternalUrl: (url: string) => Promise<void>;
  copyPublicText: (value: string) => Promise<void>;
  projectExplorerUrl: (transactionHash: string) => string | undefined;
}>;

export function OperationDetailsScreen({
  account,
  accounts,
  contacts,
  scanner,
  operationId,
  dependencies,
  localSwap,
  loadingLayout = 'standard',
  afterDetails,
  active,
  invalidationRevision,
  onBack,
  openExternalUrl,
  copyPublicText,
  projectExplorerUrl,
}: Props) {
  const { formatNumber, locale, t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [explorerOpenState, setExplorerOpenState] = useState<'idle' | 'opening' | 'failed'>('idle');
  const requestVersion = useRef(0);
  const readPending = useRef(false);
  const [manualPending, setManualPending] = useState(false);
  const partition = JSON.stringify([dependencies?.networkId, account.networkId, account.address, operationId]);
  const displayedPartition = useRef(partition);

  const load = useCallback(() => {
    if (!dependencies || localSwap) return;
    const version = requestVersion.current + 1;
    requestVersion.current = version;
    readPending.current = true;
    const changed = displayedPartition.current !== partition;
    displayedPartition.current = partition;

    const snapshot = readHistoryCacheSnapshotBestEffort(dependencies, account);
    const cachedEntry = readCachedHistoryDetail(snapshot, operationId);
    setState(current => {
      if (!changed && current.kind === 'loaded') return { ...current, refreshing: true };
      if (!changed && current.kind === 'error') return current;
      if (cachedEntry) {
        return {
          kind: 'loaded',
          result: { status: 'ready', entry: cachedEntry },
          source: 'cache',
          stale: true,
          refreshing: true,
          refreshFailed: false,
          ...(snapshot === undefined
            ? {}
            : {
                lastSuccessfulHorizonUpdateAt: new Date(snapshot.lastSuccessfulHorizonUpdateAt),
              }),
        };
      }
      return { kind: 'loading' };
    });

    void loadHistoryOperationDetails(dependencies, account, operationId)
      .then(result => {
        if (requestVersion.current !== version) {
          return;
        }

        if (result.status === 'ready') {
          cacheHistoryReadyDetailBestEffort(dependencies, account, result.entry);
        } else if (result.status === 'not-found' || result.status === 'not-associated') {
          removeCachedHistoryDetailBestEffort(dependencies, account, operationId);
        }

        setState(current =>
          current.kind === 'loaded' &&
          !current.stale &&
          !current.refreshing &&
          !current.refreshFailed &&
          JSON.stringify(current.result) === JSON.stringify(result)
            ? current
            : {
                kind: 'loaded',
                result,
                source: 'online',
                stale: false,
                refreshing: false,
                refreshFailed: false,
              },
        );
      })
      .catch(error => {
        if (requestVersion.current !== version) {
          return;
        }

        setState(current => {
          if (current.kind === 'loaded' && current.result.status === 'ready') {
            return {
              ...current,
              stale: true,
              refreshing: false,
              refreshFailed: true,
            };
          }
          return {
            kind: 'error',
            message: projectFeatureError(error, {
              fallbackMessage: t('activity.detail.errorMessage'),
              fallbackRetryable: true,
            }).message,
          };
        });
      })
      .finally(() => {
        if (requestVersion.current === version) {
          readPending.current = false;
          setManualPending(false);
        }
      });
  }, [account, dependencies, localSwap, operationId, partition, t]);

  useEffect(() => {
    if (!active) {
      return;
    }
    load();
    return () => {
      requestVersion.current += 1;
    };
  }, [active, invalidationRevision, load]);

  const manualRefresh = () => {
    if (!active || readPending.current) return;
    setManualPending(true);
    load();
  };

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    [locale],
  );

  const explorerUrl = useMemo(
    () =>
      localSwap ? projectExplorerUrl(localSwap.entry.transactionHash) :
        state.kind === 'loaded' && state.result.status === 'ready'
          ? projectExplorerUrl(state.result.entry.transactionHash)
          : undefined,
    [localSwap, projectExplorerUrl, state],
  );

  useEffect(() => {
    setExplorerOpenState('idle');
  }, [explorerUrl]);

  const openExplorer = useCallback(async () => {
    if (explorerUrl === undefined || explorerOpenState === 'opening') {
      return;
    }

    setExplorerOpenState('opening');
    try {
      await openExternalUrl(explorerUrl);
      setExplorerOpenState('idle');
    } catch {
      setExplorerOpenState('failed');
      AccessibilityInfo.announceForAccessibility(t('activity.detail.explorer.error'));
    }
  }, [explorerOpenState, explorerUrl, openExternalUrl, t]);

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        contentAligned
        iconStyle="lucide"
        title={t('review.details')}
        backLabel={t('common.back')}
        onBack={onBack}
        action={localSwap ? undefined : headerRefreshAction({
          label: t('activity.detail.refresh'),
          onPress: manualRefresh,
          busy: manualPending || (state.kind === 'loaded' && state.refreshing),
          disabled: !active || state.kind === 'loading',
        })}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {renderContent(
          localSwap ? { kind: 'loaded', result: { status: 'ready', entry: localSwap.entry }, source: 'cache',
            stale: false, refreshing: false, refreshFailed: false } :
            displayedPartition.current === partition ? state : { kind: 'loading' },
          dateFormatter,
          formatNumber,
          t,
          styles,
          explorerUrl,
          explorerOpenState,
          openExplorer,
          { viewedAddress: account.address, active, copyPublicText, localSwap, loadingLayout },
          (address, label, displayMemo, inline) =>
            address !== account.address && contacts && contacts.network.id === account.networkId && contacts.isClassicAccountAddress(address) ? (
              <View key={`${account.networkId}:${address}:${label}`} style={inline ? undefined : styles.participant}>
                <ParticipantCard
                  book={contacts}
                  scanner={scanner}
                  accounts={accounts}
                  address={address}
                  label={label}
                  displayMemo={displayMemo}
                  editable={displayMemo === undefined}
                  active={active}
                  inline={inline}
                  compact
                />
              </View>
            ) : (
              <DetailRow label={label} value={address} mono styles={styles} />
            ),
        )}
        {afterDetails}
      </ScrollView>
    </Screen>
  );
}

type Translate = ReturnType<typeof useLocalization>['t'];
type RenderAccount = (address: string, label: string, displayMemo?: StellarPaymentMemo, inline?: boolean) => React.ReactNode;
type FormatNumber = ReturnType<typeof useLocalization>['formatNumber'];
type Styles = ReturnType<typeof createStyles>;
type DetailPresentation = Readonly<{
  viewedAddress: string;
  loadingLayout: 'standard' | 'swap';
  active: boolean;
  localSwap?: ActivityLocalSwap;
  copyPublicText: (value: string) => Promise<void>;
}>;

function renderContent(
  state: LoadState,
  dateFormatter: Intl.DateTimeFormat,
  formatNumber: FormatNumber,
  t: Translate,
  styles: Styles,
  explorerUrl: string | undefined,
  explorerOpenState: 'idle' | 'opening' | 'failed',
  onOpenExplorer: () => void,
  detailPresentation: DetailPresentation,
  renderAccount: RenderAccount,
) {
  if (state.kind === 'loading') {
    return (
      <TransactionDetailSkeleton layout={detailPresentation.loadingLayout} label={t('activity.detail.loadingMessage')} />
    );
  }
  if (state.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={t('activity.detail.errorTitle')}
        message={state.message}
      />
    );
  }

  switch (state.result.status) {
    case 'not-found':
      return (
        <StateView
          kind="empty"
          title={t('activity.detail.notFoundTitle')}
          message={t('activity.detail.notFoundMessage')}
        />
      );
    case 'not-associated':
      return (
        <StateView
          kind="error"
          title={t('activity.detail.notAssociatedTitle')}
          message={t('activity.detail.notAssociatedMessage')}
        />
      );
    case 'unsupported-account':
      return (
        <StateView
          kind="empty"
          title={t('activity.detail.unsupportedAccountTitle')}
          message={t('activity.detail.unsupportedAccountMessage')}
        />
      );
    case 'ready':
      return (
        <>
          {state.stale ? (
            <DetailCacheStatus
              refreshFailed={state.refreshFailed}
              refreshing={state.refreshing}
              styles={styles}
              t={t}
            />
          ) : null}
          {renderEntry(
            state.result.entry,
            dateFormatter,
            formatNumber,
            t,
            styles,
            explorerUrl,
            explorerOpenState,
            onOpenExplorer,
            detailPresentation,
            renderAccount,
          )}
        </>
      );
  }
}

export function DetailCacheStatus({
  refreshing,
  refreshFailed,
  t,
  styles,
}: Readonly<{
  refreshing: boolean;
  refreshFailed: boolean;
  t: Translate;
  styles: Styles;
}>) {
  if (refreshing) return null;
  return (
    <View style={styles.cacheStatus}>
      <Text accessibilityRole="alert" style={styles.cacheStatusMessage}>
        {t(refreshFailed ? 'activity.refreshNotice.failed' : 'activity.refreshNotice.stale')}
      </Text>
    </View>
  );
}

function transactionStatus(entry: HistoryEntry, local?: ActivityLocalSwap) {
  if (local) {
    switch (local.state) {
      case 'confirmed': return 'successful';
      case 'rejected': return 'rejected';
      case 'submitting': return 'pending';
      case 'uncertain': return 'unconfirmed';
    }
  }
  if (entry.successful === true) return 'successful';
  if (entry.successful === false) return 'failed';
  return 'unknown';
}

function renderEntry(
  entry: HistoryEntry,
  dateFormatter: Intl.DateTimeFormat,
  formatNumber: FormatNumber,
  t: Translate,
  styles: Styles,
  explorerUrl: string | undefined,
  explorerOpenState: 'idle' | 'opening' | 'failed',
  onOpenExplorer: () => void,
  detailPresentation: DetailPresentation,
  renderAccount: RenderAccount,
) {
  const local = detailPresentation.localSwap;
  const presentation = local ? {
    title: t('activity.entry.swap'), primary: '',
  } : activityEntryPresentation(entry, t, formatNumber);
  const transfer = entry.kind === 'payment' || entry.kind === 'path-payment' || entry.kind === 'create-account';
  const primary = transfer ? `${amountPrefix(entry.direction)}${presentation.primary}` : presentation.primary;
  const swap = entry.kind === 'path-payment' && isPathSwap(entry);
  const pathLegs = entry.kind === 'path-payment' ? [
    { label: t('activity.detail.actualSent'), asset: entry.sourceAsset, value: `−${formatNumber(entry.sourceAmount, 7)} ${entry.sourceAsset.code}` },
    { label: t('activity.detail.actualReceived'), asset: entry.destinationAsset, value: `+${formatNumber(entry.destinationAmount, 7)} ${entry.destinationAsset.code}` },
  ] : [];
  const status = transactionStatus(entry, local);
  const friendlyType = entry.kind === 'payment' ? t('activity.entry.payment')
    : entry.kind === 'path-payment' ? t('activity.entry.pathPayment') : undefined;
  const pathAssets = pathLegs.map(leg => leg.asset);
  const pathAmounts = pathLegs.map((leg, index) => (
    <React.Fragment key={leg.label + ':' + JSON.stringify(leg.asset)}>
      {swap && index === 1 ? (
        <View style={styles.swapDivider}>
          <View style={styles.swapLine} />
          <AppIcon name="arrowRightLeft" size={16} color={styles.heroGlyph.color} />
          <View style={styles.swapLine} />
        </View>
      ) : null}
      <AssetAmount {...leg} pair={pathAssets} swapHero={swap} active={detailPresentation.active} t={t} styles={styles} />
    </React.Fragment>
  ));
  return (
    <View key={entry.id} style={styles.ready}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{presentation.title}</Text>
        {swap ? null : entry.kind === 'payment' ? (
          <View style={styles.heroAssetIcon}>
            <TokenAssetIcon asset={entry.asset} active={detailPresentation.active} size={46} />
          </View>
        ) : (
          <View style={styles.heroAssetIcon}>
            <WalletAvatarFrame size={46}>
              <AppIcon
                name={local ? 'arrowRightLeft' : entry.kind === 'create-account' ? 'plus' : transfer
                  ? (entry.direction === 'incoming' ? 'arrowDownLeft'
                    : entry.direction === 'outgoing' ? 'arrowUpRight' : 'arrowRightLeft')
                  : 'fileText'}
                color={styles.heroGlyph.color}
                size={25}
              />
            </WalletAvatarFrame>
          </View>
        )}
        {entry.kind === 'payment' ? (
          <AssetAmount
            key={JSON.stringify(entry.asset)}
            asset={entry.asset}
            direction={entry.direction}
            value={primary}
            active={detailPresentation.active}
            t={t}
            styles={styles}
          />
        ) : swap ? (
          <View style={styles.swapAmounts}>{pathAmounts}</View>
        ) : local ? null : (
          <Text style={styles.heroPrimary}>{primary}</Text>
        )}
        <StatusBadge label={t('activity.detail.status')} value={t(`activity.detail.status.${status}`)} status={status} styles={styles} />
      </View>

      {!local && entry.kind === 'unsupported' ? (
        <Text style={styles.warning}>
          {t(
            entry.reason === 'operation-shape'
              ? 'activity.detail.warning.unsupportedShape'
              : 'activity.detail.warning.unsupportedType',
          )}
        </Text>
      ) : null}

      <View style={styles.detailsInset}>
        <TransactionDetailsSection rows={<>
        {entry.recipientMemo ? (
          <DetailRow
            label={t('contacts.memo')}
            value={`${t(`send.memo.type.${entry.recipientMemo.memo.type}`)}: ${entry.recipientMemo.memo.value}`}
            styles={styles}
          />
        ) : null}
        {!transfer && entry.kind !== 'change-trust'
          ? renderAccount(entry.sourceAccount, t('activity.detail.sourceAccount'))
          : null}
        {entry.kind === 'trust-authorization' || entry.kind === 'trust-flags' ? (
          <>
            <DetailRow label={t('activity.detail.asset')} value={entry.asset.code} fullValue styles={styles} />
            {renderAccount(entry.asset.issuer, t('activity.detail.issuer'))}
            {renderAccount(entry.trustor, t('activity.trustControl.trustor'))}
            {entry.kind === 'trust-authorization' ? (
              <DetailRow
                label={t('activity.trustControl.authorization')}
                value={t(`activity.trustControl.authorization.${entry.authorization}`)}
                fullValue
                styles={styles}
              />
            ) : (
              <>
                <DetailRow
                  label={t('activity.trustControl.setFlags')}
                  value={
                    entry.setFlags.length
                      ? entry.setFlags.map(flag => t(`activity.trustControl.flag.${flag}`)).join(' / ')
                      : t('activity.trustControl.none')
                  }
                  fullValue
                  styles={styles}
                />
                <DetailRow
                  label={t('activity.trustControl.clearFlags')}
                  value={
                    entry.clearFlags.length
                      ? entry.clearFlags.map(flag => t(`activity.trustControl.flag.${flag}`)).join(' / ')
                      : t('activity.trustControl.none')
                  }
                  fullValue
                  styles={styles}
                />
              </>
            )}
            <Text style={styles.warning}>{t('activity.trustControl.explanation')}</Text>
          </>
        ) : null}
        {entry.kind === 'sponsorship' ? (
          <>
            {renderAccount(entry.sponsor, t('activity.sponsorship.sponsor'))}
            {renderAccount(entry.beneficiary, t('activity.sponsorship.beneficiary'))}
            <Text style={styles.warning}>{t('activity.sponsorship.explanation')}</Text>
          </>
        ) : null}
        {entry.kind === 'failed' ? <Text style={styles.warning}>{t('activity.detail.failed')}</Text> : null}
        {entry.kind === 'account-control' ? (
          <>
            {Object.entries(entry.parameters).map(([key, value]) => <DetailRow key={key} label={t(`activity.control.field.${key}`)} value={Array.isArray(value) ? value.join(', ') || t('activity.trustControl.none') : String(value)} fullValue styles={styles} />)}
            <Text style={styles.warning}>{t(`activity.control.explanation.${entry.operationType}`)}</Text>
          </>
        ) : null}
        {entry.kind === 'maintenance' ? (
          <>
            {entry.dataName === undefined ? null : (
              <DetailRow label={t('activity.maintenance.dataName')} value={entry.dataName} fullValue styles={styles} />
            )}
            {entry.extendTo === undefined ? null : (
              <DetailRow
                label={t('activity.maintenance.extendTo')}
                value={String(entry.extendTo)}
                fullValue
                styles={styles}
              />
            )}
            {entry.bumpTo === undefined ? null : (
              <DetailRow label={t('activity.maintenance.bumpTo')} value={entry.bumpTo} fullValue styles={styles} />
            )}
            <Text style={styles.warning}>{t(`activity.maintenance.explanation.${entry.operationType}`)}</Text>
          </>
        ) : null}
        {entry.kind === 'contract' ? (
          <>
            <DetailRow
              label={t('activity.contract.host')}
              value={t(
                `activity.entry.contract${entry.hostFunction === 'invoke' ? 'Invoke' : entry.hostFunction === 'create' ? 'Create' : entry.hostFunction === 'create-v2' ? 'Constructor' : 'Upload'}`,
              )}
              styles={styles}
            />
            {entry.deployer ? <DetailRow label={t('activity.contract.deployer')} value={entry.deployer} fullValue styles={styles} /> : null}
            {entry.creationAsset ? <DetailRow label={t('activity.contract.originAsset')} value={entry.creationAsset.kind === 'native' ? 'XLM' : `${entry.creationAsset.code}:${entry.creationAsset.issuer}`} fullValue styles={styles} /> : null}
            {entry.creationOrigin ? <Text style={styles.warning}>{t('activity.contract.createdIdUnavailable')}</Text> : null}
            {entry.contractId ? (
              <DetailRow
                label={t('activity.contract.identity')}
                value={entry.contractId}
                mono
                fullValue
                styles={styles}
              />
            ) : null}
            {entry.functionName ? (
              <DetailRow label={t('activity.contract.function')} value={entry.functionName} fullValue styles={styles} />
            ) : null}
            <Text style={styles.warning}>{t('activity.contract.limitation')}</Text>
            {entry.hostFunction !== 'invoke' && entry.hostFunction !== 'create-v2' ? (
              <Text style={styles.warning}>{t('activity.contract.noSummary')}</Text>
            ) : entry.events === undefined ? (
              <Text style={styles.warning}>{t('activity.contract.unavailable')}</Text>
            ) : entry.events.length === 0 ? (
              <Text style={styles.warning}>{t('activity.contract.empty')}</Text>
            ) : null}
            {(entry.events ?? []).map((event, index) => (
              <React.Fragment key={index}>
                <DetailRow
                  label={t('activity.contract.eventType')}
                  value={t(`activity.contract.event.${event.type}`)}
                  styles={styles}
                />
                <DetailRow
                  label={t('activity.contract.quantity')}
                  value={`${amountPrefix(event.direction)}${formatNumber(event.amount, 7)} ${event.asset.code}`}
                  fullValue
                  styles={styles}
                />
                {event.asset.kind === 'credit' ? (
                  <DetailRow
                    label={t('activity.detail.issuer')}
                    value={event.asset.issuer}
                    mono
                    fullValue
                    styles={styles}
                  />
                ) : null}
                {event.from ? (
                  event.from.startsWith('G') ? (
                    renderAccount(event.from, t('activity.contract.from'))
                  ) : (
                    <DetailRow label={t('activity.contract.from')} value={event.from} mono fullValue styles={styles} />
                  )
                ) : null}
                {event.to ? (
                  event.destinationMuxedId === undefined && event.to.startsWith('G') ? (
                    renderAccount(event.to, t('activity.contract.to'))
                  ) : (
                    <DetailRow label={t('activity.contract.to')} value={event.to} mono fullValue styles={styles} />
                  )
                ) : null}
                {event.destinationMuxedId === undefined ? null : (
                  <DetailRow
                    label={t('activity.contract.routingId')}
                    value={event.destinationMuxedId}
                    mono
                    styles={styles}
                  />
                )}
              </React.Fragment>
            ))}
          </>
        ) : null}
        {entry.kind === 'claimable-create' || entry.kind === 'clawback' ? (
          <>
            <DetailRow
              label={t(
                entry.kind === 'claimable-create'
                  ? 'activity.detail.claimableQuantity'
                  : 'activity.detail.removedQuantity',
              )}
              value={`${formatNumber(entry.amount, 7)} ${entry.asset.code}`}
              styles={styles}
            />
            <DetailRow label={t('activity.detail.asset')} value={entry.asset.code} styles={styles} />
            {entry.asset.kind === 'credit' ? renderAccount(entry.asset.issuer, t('activity.detail.issuer')) : null}
            {entry.kind === 'claimable-create' ? (
              <>
                {renderAccount(entry.sourceAccount, t('activity.detail.creator'))}
                <Text style={styles.warning}>{t('activity.detail.claimableExplanation')}</Text>
                {entry.claimants.map((claimant, index) => (
                  <React.Fragment key={index}>
                    {renderAccount(claimant.destination, t('activity.detail.claimant'))}
                    <DetailRow
                      label={t('activity.detail.condition')}
                      value={claimPredicateSummary(claimant.predicate, t)}
                      fullValue
                      styles={styles}
                    />
                  </React.Fragment>
                ))}
              </>
            ) : (
              <>
                {renderAccount(entry.holder, t('activity.detail.holder'))}
                {entry.holder !== entry.holderBase ? (
                  <DetailRow label={t('activity.detail.holderBase')} value={entry.holderBase} mono styles={styles} />
                ) : null}
                <Text style={styles.warning}>{t('activity.detail.clawbackWarning')}</Text>
              </>
            )}
          </>
        ) : null}
        {entry.kind === 'claimable-reference' ? (
          <>
            {renderAccount(
              entry.sourceAccount,
              t(
                entry.operationType === 'claim_claimable_balance'
                  ? 'activity.detail.claimant'
                  : 'activity.detail.issuer',
              ),
            )}
            <DetailRow label={t('activity.detail.balanceId')} value={entry.balanceId} mono styles={styles} />
            {entry.asset && entry.amount !== undefined ? (
              <>
                <DetailRow label={t(entry.operationType === 'claim_claimable_balance' ? 'activity.detail.claimedQuantity' : 'activity.detail.removedQuantity')} value={`${formatNumber(entry.amount, 7)} ${entry.asset.code}`} fullValue styles={styles} />
                <DetailRow label={t('activity.detail.asset')} value={entry.asset.code} styles={styles} />
                {entry.asset.kind === 'credit' ? renderAccount(entry.asset.issuer, t('activity.detail.issuer')) : null}
                <Text style={styles.warning}>{t('activity.detail.effectsEvidence')}</Text>
              </>
            ) : <Text style={styles.warning}>{t('activity.detail.amountUnavailableExplanation')}</Text>}
            {entry.operationType === 'clawback_claimable_balance' ? (
              <Text style={styles.warning}>{t('activity.detail.clawbackWarning')}</Text>
            ) : null}
          </>
        ) : null}
        {entry.kind === 'offer' ? (
          <>
            <Text style={styles.warning}>{t('activity.detail.offerExplanation')}</Text>
            <DetailRow
              label={t('activity.detail.orderQuantity')}
              value={`${formatNumber(entry.amount, 7)} ${entry.operationType === 'manage_buy_offer' ? entry.buyingAsset.code : entry.sellingAsset.code}`}
              styles={styles}
            />
            <DetailRow label={t('activity.detail.buyingAsset')} value={entry.buyingAsset.code} styles={styles} />
            {entry.buyingAsset.kind === 'credit'
              ? renderAccount(entry.buyingAsset.issuer, t('activity.detail.buyingIssuer'))
              : null}
            <DetailRow label={t('activity.detail.sellingAsset')} value={entry.sellingAsset.code} styles={styles} />
            {entry.sellingAsset.kind === 'credit'
              ? renderAccount(entry.sellingAsset.issuer, t('activity.detail.sellingIssuer'))
              : null}
            <DetailRow
              label={t('activity.detail.orderPrice')}
              value={`${entry.price.n}/${entry.price.d}`}
              styles={styles}
            />
            {entry.offerId === undefined ? null : (
              <DetailRow label={t('activity.detail.offerId')} value={entry.offerId} mono styles={styles} />
            )}
          </>
        ) : null}
        {entry.kind === 'liquidity-pool' ? (
          <>
            <DetailRow label={t('activity.detail.poolId')} value={entry.poolId} mono styles={styles} />
            {entry.reserves.map((leg, index) => (
              <React.Fragment key={index}>
                <DetailRow
                  label={t(
                    entry.operationType === 'liquidity_pool_deposit'
                      ? 'activity.detail.reserveDeposited'
                      : 'activity.detail.reserveReceived',
                  )}
                  value={`${formatNumber(leg.amount, 7)} ${leg.asset.code}`}
                  styles={styles}
                />
                {leg.asset.kind === 'credit' ? renderAccount(leg.asset.issuer, t('activity.detail.issuer')) : null}
              </React.Fragment>
            ))}
            <DetailRow
              label={t(
                entry.operationType === 'liquidity_pool_deposit'
                  ? 'activity.detail.sharesReceived'
                  : 'activity.detail.sharesRedeemed',
              )}
              value={formatNumber(entry.shares, 7)}
              styles={styles}
            />
          </>
        ) : null}
        {entry.kind === 'path-payment' ? (
          <>
            {!swap ? pathAmounts : null}
            <ParticipantRows participants={entry.participants} recipientMemo={entry.recipientMemo} viewedAddress={detailPresentation.viewedAddress} t={t} renderAccount={renderAccount} styles={styles} />
          </>
        ) : null}
        {entry.kind === 'payment' || entry.kind === 'create-account' ? (
          <ParticipantRows participants={entry.participants} recipientMemo={entry.recipientMemo} viewedAddress={detailPresentation.viewedAddress} t={t} renderAccount={renderAccount} styles={styles} />
        ) : null}
        {entry.kind === 'change-trust' ? (
          <>
            <DetailRow label={t('activity.detail.asset')} value={entry.asset.code} styles={styles} />
            <DetailRow label={t('activity.detail.limit')} value={formatNumber(entry.limit)} styles={styles} />
            <ParticipantRows participants={entry.participants} t={t} renderAccount={renderAccount} styles={styles} />
          </>
        ) : null}
        {!local && (!friendlyType || friendlyType !== presentation.title) ? (
          <DetailRow label={t('activity.detail.operationType')} value={friendlyType ?? entry.operationType} styles={styles} />
        ) : null}
        {local?.ledger !== undefined ? <DetailRow label={t('swap.history.ledger')} value={String(local.ledger)} styles={styles} /> : null}
        {local?.resultCode ? <DetailRow label={t('swap.result.code')} value={local.resultCode} styles={styles} /> : null}
        <DetailRow
          label={t('activity.detail.occurredAt')}
          value={dateFormatter.format(new Date(entry.occurredAt))}
          styles={styles}
        />
        </>} />
        <TransactionDetailsSection label={t('activity.detail.technicalDetails')} rows={<>
          {!local && friendlyType ? <DetailRow label={t('activity.detail.operationCode')} value={entry.operationType} styles={styles} /> : null}
          <TransactionDetailField label={t('activity.detail.transactionHash')} value={entry.transactionHash} stacked />
        </>}>
          <CopyAddressButton key={entry.transactionHash} address={entry.transactionHash} kind="transaction-hash"
            buttonOnly copyPublicText={detailPresentation.copyPublicText} />
        </TransactionDetailsSection>
        <OperationExplorerAction
          failed={explorerOpenState === 'failed'}
          opening={explorerOpenState === 'opening'}
          onOpen={onOpenExplorer}
          styles={styles}
          t={t}
          visible={explorerUrl !== undefined}
        />
      </View>
    </View>
  );
}

export function OperationExplorerAction({
  visible,
  opening,
  failed,
  onOpen,
  t,
  styles,
}: Readonly<{
  visible: boolean;
  opening: boolean;
  failed: boolean;
  onOpen: () => void;
  t: Translate;
  styles: Styles;
}>) {
  if (!visible) {
    return null;
  }

  const label = opening ? t('activity.detail.explorer.opening') : t('activity.detail.explorer.open');

  return (
    <View style={styles.explorerSection}>
      <TransactionDetailAction label={label} busy={opening} disabled={opening} onPress={onOpen} />
      {failed ? <Text style={styles.explorerError}>{t('activity.detail.explorer.error')}</Text> : null}
    </View>
  );
}

function ParticipantRows({
  participants,
  recipientMemo,
  viewedAddress,
  t,
  renderAccount,
  styles,
}: Readonly<{
  participants: readonly HistoryParticipant[];
  recipientMemo?: HistoryEntry['recipientMemo'];
  viewedAddress?: string;
  t: Translate;
  renderAccount: RenderAccount;
  styles: Styles;
}>) {
  // Only suppress the exact selected identity. A distinct muxed identity must
  // remain visible even if its base account is the viewed account.
  const own = viewedAddress === undefined ? [] : participants.filter(participant => participant.identity === viewedAddress);
  const others = participants.filter(participant => participant.identity !== viewedAddress);
  return (
    <>
      {others.map((participant, index) => (
        <React.Fragment key={`${participant.role}:${index}`}>
          {renderAccount(
            participant.identity,
            participantRoleLabel(participant.role, t),
            participant.role === 'recipient' && recipientMemo?.recipient === participant.identity
              ? recipientMemo.memo
              : undefined,
            viewedAddress !== undefined,
          )}
        </React.Fragment>
      ))}
      {own.length ? <OwnParticipants participants={own} t={t} styles={styles} /> : null}
    </>
  );
}

function OwnParticipants({ participants, t, styles }: Readonly<{
  participants: readonly HistoryParticipant[];
  t: Translate;
  styles: Styles;
}>) {
  const [expanded, setExpanded] = useState(false);
  const label = t('activity.detail.ownParticipants');
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.disclosure}>
        <Text style={styles.rowLabel}>{label}</Text>
        <AppIcon name={expanded ? 'chevronUp' : 'chevronDown'} color={styles.rowLabel.color} size={16} />
      </Pressable>
      {expanded ? participants.map((participant, index) => (
        <DetailRow key={`${participant.role}:${index}`} label={participantRoleLabel(participant.role, t)} value={participant.identity} mono styles={styles} />
      )) : null}
    </View>
  );
}

function StatusBadge({ label, value, status, styles }: Readonly<{
  label: string;
  value: string;
  status: ReturnType<typeof transactionStatus>;
  styles: Styles;
}>) {
  const tone = status === 'failed' || status === 'rejected' ? styles.failedBadge
    : status === 'pending' || status === 'unconfirmed' ? styles.pendingBadge : undefined;
  return <Text accessibilityLabel={label + ', ' + value} style={[styles.badge, tone]}>{value}</Text>;
}

export function AssetAmount({ asset, value, label, direction, pair, swapHero = false, active, t, styles }: Readonly<{
  asset: HistoryAsset;
  value: string;
  label?: string;
  swapHero?: boolean;
  direction?: HistoryDirection;
  pair?: readonly HistoryAsset[];
  active: boolean;
  t: Translate;
  styles: Styles;
}>) {
  const [expanded, setExpanded] = useState(false);
  const isHero = label === undefined || swapHero;
  const { service, snapshot } = useTokenIconContext();
  const subtitle = asset.kind === 'native' ? t('activity.detail.nativeAsset')
    : cachedAssetSubtitles(pair ?? [asset], item => snapshot.enabled ? service?.readDomain(item) : undefined)(asset).text;
  const splitCode = label === undefined && value.endsWith(' ' + asset.code);
  const tone = direction === 'incoming' ? styles.incoming : direction === 'outgoing' ? styles.outgoing : undefined;
  return (
    <View style={isHero ? styles.heroAsset : undefined}>
      {swapHero && label ? <Text style={styles.swapLegLabel}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, value, subtitle, t('activity.detail.assetIdentity')].filter(Boolean).join(', ')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(current => !current)}
        style={isHero ? styles.heroAssetTrigger : styles.row}
      >
        {!isHero ? <Text style={styles.rowLabel}>{label}</Text> : null}
        <View style={isHero ? styles.heroAssetAmount : styles.assetValue}>
          {label !== undefined ? <TokenAssetIcon asset={asset} active={active} size={swapHero ? 24 : 22} /> : null}
          <Text style={swapHero ? styles.swapAmount : isHero ? [styles.heroAssetPrimary, tone] : styles.assetAmountText}>
            {splitCode ? <>{value.slice(0, -asset.code.length)}<Text style={styles.amountCode}>{asset.code}</Text></> : value}
          </Text>
        </View>
        <View style={styles.issuerLine}>
          {isHero ? <Text style={styles.issuer}>{subtitle}</Text> : null}
          <AppIcon name={expanded ? 'chevronUp' : 'chevronDown'} color={styles.rowLabel.color} size={14} />
        </View>
      </Pressable>
      {expanded ? (
        <Text selectable style={[styles.expandedAssetIdentity, isHero && styles.heroAssetIdentity]}>{assetIdentityLabel(asset, t)}</Text>
      ) : null}
    </View>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
  fullValue = true,
  styles,
}: Readonly<{ label: string; value: string; mono?: boolean; fullValue?: boolean; styles: Styles }>) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        numberOfLines={fullValue ? undefined : mono ? 3 : 2}
        selectable
        style={[styles.rowValue, mono ? styles.mono : undefined]}
      >
        {value}
      </Text>
    </View>
  );
}

function participantRoleLabel(role: HistoryParticipantRole, t: Translate): string {
  return t(`activity.detail.participant.${role}`);
}

function amountPrefix(direction: HistoryDirection): string {
  return direction === 'incoming' ? '+' : direction === 'outgoing' ? '−' : '';
}

function assetIdentityLabel(asset: HistoryAsset, t: Translate): string {
  return asset.kind === 'native' ? `XLM · ${t('activity.detail.nativeAsset')}` : `${asset.code}:${asset.issuer}`;
}
