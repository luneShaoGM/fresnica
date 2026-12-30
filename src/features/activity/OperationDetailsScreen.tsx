import { TransactionDetailSkeleton } from './TransactionDetailSkeleton';
import type { ActivityLocalSwap } from './activityLocalSwap';
import { isLocalSubmissionId, localActivityStatus } from './activityLocalSubmission';
import { claimPredicateSummary } from './claimPredicateSummary';
import { historyDetailContext } from './historyDetailContext';
import { AppIcon } from '@ui/components/AppIcon';
import { findReviewValueCollisions, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { formatPublicAddress, formatPublicIdentifier } from '@ui/formatPublicAddress';
import { transactionResultStatusKey } from '@ui/components/TransactionResult';
import { orderedPostActionDetails, TransactionDetailsRows, TransactionDetailsSection } from '@ui/components/TransactionResult/TransactionDetailsSection';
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
import { NodeReadError } from '@capabilities/network/NodeReadError';
import { isPathSwap } from '@capabilities/history/pathPaymentHistory';
import type { StellarPaymentMemo } from '@capabilities/stellar/types';
import { AccountIdentityCard, Screen, StateView } from '@ui/components';
import { CenteredPageHeader, headerExplorerAction, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';

import { CopyAddressButton } from '../accounts/CopyAddressButton';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { AccountAvatar } from '../contacts/AccountAvatar';

import { amount, stroops } from '@capabilities/stellar/classicAmounts';
import { swapQuoteRate } from '../swap/swapDisplay';
import { offerDisplayPrice } from '../markets/offerDisplayPrice';
import { ParticipantCard } from '../contacts/ParticipantCard';
import type { ContactBook, ContactScanner } from '../contacts/contactBook';
import { useLocalization } from '../../locale';
import { projectFeatureError } from '../featureError';
import { activityEntryPresentation, offerStatus, offerStatusText } from './activityList';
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

export type ActivityDetailListSeed = Readonly<{
  accountId: string;
  accountAddress: string;
  networkId: string;
  entry: HistoryEntry;
}>;

type Props = Readonly<{
  account: AccountRecord;
  accounts: readonly AccountRecord[];
  contacts?: ContactBook;
  scanner?: ContactScanner;
  operationId: string;
  dependencies?: HistoryProductDependencies;
  localSwap?: ActivityLocalSwap;
  initialListEntry?: ActivityDetailListSeed;
  onRetryNode?: () => boolean;
  onRefreshDiagnostic?: (reason: string) => void;
  onRefreshLocal?: () => Promise<unknown>;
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
  initialListEntry,
  onRetryNode,
  onRefreshDiagnostic,
  onRefreshLocal,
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
  const manualReadPending = useRef(false);
  const [localRefreshFailed, setLocalRefreshFailed] = useState(false);
  const [manualPending, setManualPending] = useState(false);
  const partition = JSON.stringify([dependencies?.networkId, account.networkId, account.id, account.address, operationId]);
  const displayedPartition = useRef(partition);

  const load = useCallback(() => {
    if (!dependencies || localSwap) return;
    const version = requestVersion.current + 1;
    requestVersion.current = version;
    const changed = displayedPartition.current !== partition;
    displayedPartition.current = partition;

    const cacheScopeMatches = dependencies.networkId === account.networkId && account.identityKind === 'classic' && !isLocalSubmissionId(operationId);
    const snapshot = cacheScopeMatches ? readHistoryCacheSnapshotBestEffort(dependencies, account) : undefined;
    // An accepted list DTO is useful immediately, but never becomes a verified
    // detail cache entry until the authoritative operation read succeeds.
    const listEntry = cacheScopeMatches && initialListEntry?.accountId === account.id &&
      initialListEntry.networkId === account.networkId && initialListEntry.accountAddress === account.address &&
      initialListEntry.entry.id === operationId ? initialListEntry.entry : undefined;
    const cachedEntry = readCachedHistoryDetail(snapshot, operationId) ?? listEntry ?? snapshot?.entries.find(entry => entry.id === operationId);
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

    void loadHistoryOperationDetails(dependencies, account, operationId, manualReadPending.current)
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

        onRefreshDiagnostic?.(error instanceof NodeReadError ? `node-read-${error.kind}` : 'detail-read-failed');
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
          manualReadPending.current = false;
          setManualPending(false);
        }
      });
  }, [account, dependencies, initialListEntry, localSwap, operationId, partition, t, onRefreshDiagnostic]);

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
    if (!active || manualReadPending.current) return;
    manualReadPending.current = true;
    setManualPending(true);
    if (localSwap && onRefreshLocal) {
      setLocalRefreshFailed(false);
      void onRefreshLocal().catch(() => setLocalRefreshFailed(true)).finally(() => {
        manualReadPending.current = false;
        setManualPending(false);
      });
      return;
    }
    if (onRetryNode && !onRetryNode()) {
      manualReadPending.current = false;
      setManualPending(false);
      return;
    }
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
        displayedPartition.current === partition && state.kind === 'loaded' && state.result.status === 'ready'
          ? projectExplorerUrl(state.result.entry.transactionHash)
          : undefined,
    [localSwap, partition, projectExplorerUrl, state],
  );

  useEffect(() => {
    setExplorerOpenState('idle');
  }, [explorerUrl]);

  const openExplorer = useCallback(async () => {
    if (!active || explorerUrl === undefined || explorerOpenState === 'opening') {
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
  }, [active, explorerOpenState, explorerUrl, openExternalUrl, t]);

  const localPending = localSwap?.state === 'submitting' || localSwap?.state === 'uncertain';
  const localCheckFailed = localPending && !manualPending && localRefreshFailed;
  const localControls = localPending ? afterDetails : undefined;
  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        contentAligned
        iconStyle="lucide"
        title={t('review.details')}
        backLabel={t('common.back')}
        onBack={onBack}
        actions={[
          ...(localSwap ? onRefreshLocal ? [headerRefreshAction({
            label: t(localPending ? (manualPending ? 'swap.history.checking' : 'activity.detail.checkStatus') : 'activity.detail.refresh'),
            onPress: manualRefresh, busy: manualPending, disabled: !active || manualPending,
          })] : [] : [headerRefreshAction({
            label: t('activity.detail.refresh'), onPress: manualRefresh, busy: manualPending,
            disabled: !active || state.kind === 'loading',
          })]),
          ...(explorerUrl === undefined ? [] : [headerExplorerAction({
            label: t(explorerOpenState === 'opening' ? 'activity.detail.explorer.opening' : 'activity.detail.explorer.open'),
            onPress: openExplorer, busy: explorerOpenState === 'opening', disabled: !active || explorerOpenState === 'opening',
          })]),
        ]}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {explorerUrl !== undefined && explorerOpenState === 'failed' ? <Text accessibilityRole="alert" style={styles.explorerError}>{t('activity.detail.explorer.error')}</Text> : null}
        {renderContent(
          localSwap ? { kind: 'loaded', result: { status: 'ready', entry: localSwap.entry }, source: 'cache',
            stale: false, refreshing: false, refreshFailed: false } :
            displayedPartition.current === partition ? state : { kind: 'loading' },
          dateFormatter,
          formatNumber,
          t,
          styles,
          { viewedAddress: account.address, networkId: account.networkId, active, copyPublicText, localSwap, localControls, localCheckFailed, loadingLayout },
          (address, label, displayMemo, primary, forceFullAddress) =>
            contacts && contacts.network.id === account.networkId && contacts.isClassicAccountAddress(address) ? (
              <ParticipantCard key={`${account.networkId}:${address}:${label}`} book={contacts} scanner={scanner} accounts={accounts}
                address={address} label={label} displayMemo={displayMemo} editable={address !== account.address && displayMemo === undefined}
                active={active} inline externalLabel={primary} detailPlacement={primary ? "primary" : "field"} forceFullAddress={forceFullAddress} compact />
            ) : /^[GM]/.test(address) ? (
              <AccountIdentityCard address={address} name={accounts.find(item => item.address === address && item.networkId === account.networkId)?.label ?? ''}
                externalLabel={primary} label={label} presentation={primary ? "compact-card" : "detail-field"} embedded={!primary} fullAddress={forceFullAddress}
                avatar={<AccountAvatar address={address} active={active} size={primary ? 32 : 28} />}
                addressContent={<ReviewPublicValue value={address} forceFull={forceFullAddress} style={primary ? styles.primaryAddress : styles.rowValue} />}
                trailing={<CopyAddressButton address={address} iconOnly copyPublicText={copyPublicText} />} />
            ) : <DetailIdentifierRow label={label} value={address} copyPublicText={copyPublicText} styles={styles} />,
        )}
        {!localPending ? afterDetails : null}
      </ScrollView>
    </Screen>
  );
}

type Translate = ReturnType<typeof useLocalization>['t'];
type RenderAccount = (address: string, label: string, displayMemo?: StellarPaymentMemo, primary?: boolean, forceFullAddress?: boolean) => React.ReactNode;
type FormatNumber = ReturnType<typeof useLocalization>['formatNumber'];
type Styles = ReturnType<typeof createStyles>;
type DetailPresentation = Readonly<{
  viewedAddress: string;
  networkId: string;
  loadingLayout: 'standard' | 'swap';
  active: boolean;
  localSwap?: ActivityLocalSwap;
  localControls?: React.ReactNode;
  localCheckFailed?: boolean;
  copyPublicText: (value: string) => Promise<void>;
}>;

function renderContent(
  state: LoadState,
  dateFormatter: Intl.DateTimeFormat,
  formatNumber: FormatNumber,
  t: Translate,
  styles: Styles,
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
  if (local) return localActivityStatus(local);
  if (entry.successful === true) return 'successful';
  if (entry.successful === false) return 'failed';
  return 'unknown';
}

// W45: only an actual amount belongs in the common hero. An operation's
// technical subject (contract, offer, pool, flags, etc.) belongs in its rows.
export function activityDetailHero(entry: HistoryEntry): Readonly<{ asset: HistoryAsset; amount: string; direction: HistoryDirection }> | undefined {
  switch (entry.kind) {
    case 'payment': return { asset: entry.asset, amount: entry.amount, direction: entry.direction };
    case 'create-account': return { asset: { kind: 'native', code: 'XLM' }, amount: entry.startingBalance, direction: entry.direction };
    case 'claimable-create': return { asset: entry.asset, amount: entry.amount, direction: entry.role === 'funder' ? 'outgoing' : 'neutral' };
    case 'claimable-reference': return entry.asset && entry.amount !== undefined ? {
      asset: entry.asset, amount: entry.amount,
      direction: entry.operationType === 'claim_claimable_balance' ? 'incoming' : 'neutral',
    } : undefined;
    case 'clawback': return { asset: entry.asset, amount: entry.amount, direction: entry.role === 'holder' && !/^0+(?:\.0+)?$/.test(entry.amount) ? 'outgoing' : 'neutral' };
    default: return undefined;
  }
}

function offerLegs(offer: Extract<HistoryEntry, { kind: 'offer' }>, format: FormatNumber, t: Translate) {
  const buy = offer.operationType === 'manage_buy_offer';
  const quantity = format(offer.amount, 7);
  let estimate = '—';
  try {
    const product = stroops(offer.amount) * BigInt(offer.price.n);
    const divisor = BigInt(offer.price.d);
    const units = product / divisor;
    if (units > 0n) estimate = (product % divisor ? '≈ ' : '') + format(amount(units), 7);
  } catch {
    // An unavailable or out-of-range estimate is never a zero fill.
  }
  return [
    { asset: offer.sellingAsset, label: t(buy ? 'activity.detail.estSell' : 'activity.detail.sell'),
      value: `${buy ? estimate : quantity} ${offer.sellingAsset.code}` },
    { asset: offer.buyingAsset, label: t(buy ? 'activity.detail.buy' : 'activity.detail.estReceive'),
      value: `${buy ? quantity : estimate} ${offer.buyingAsset.code}` },
  ];
}

function renderEntry(
  entry: HistoryEntry,
  dateFormatter: Intl.DateTimeFormat,
  formatNumber: FormatNumber,
  t: Translate,
  styles: Styles,
  detailPresentation: DetailPresentation,
  renderAccount: RenderAccount,
) {
  const local = detailPresentation.localSwap;
  const presentation = activityEntryPresentation(entry, t, formatNumber);
  const title = local ? t(local.kind === 'submission' ? 'activity.localSubmission.title' : 'activity.entry.swap')
    : entry.kind === 'failed' ? entry.operationType === 'payment' ? t('activity.entry.payment')
      : ['path_payment_strict_send', 'path_payment_strict_receive'].includes(entry.operationType) ? t('activity.entry.pathPayment')
      : t('activity.entry.operation', { operationType: entry.operationType })
      : entry.kind === 'unsupported' ? t('activity.detail.unsupportedOperation')
      : entry.kind === 'contract' ? t(`activity.entry.contract${entry.hostFunction === 'invoke' ? 'Invoke' : entry.hostFunction === 'create' ? 'Create' : entry.hostFunction === 'create-v2' ? 'Constructor' : 'Upload'}`) : presentation.title;
  const hero = !local ? activityDetailHero(entry) : undefined;
  const movement = (amount: string, direction: HistoryDirection, asset?: HistoryAsset) => {
    const actual = /^0+(?:\.0+)?$/.test(amount) ? 'neutral' : direction;
    return {
      direction: actual,
      value: amountPrefix(actual) + formatNumber(amount, 7) + (asset ? ' ' + asset.code : ''),
    };
  };
  const swap = !local && entry.kind === 'path-payment' && isPathSwap(entry);
  const status = transactionStatus(entry, local);
  const fields: React.ReactNode[] = [];
  const technicalFields: React.ReactNode[] = [];
  const primaryParties: React.ReactNode[] = [];
  const notices: string[] = [];
  const addressCollisions = findReviewValueCollisions([JSON.stringify(entry)]);
  const row = (label: string, value: string, mono = false) =>
    <DetailRow key={`${label}:${fields.length}`} label={label} value={value} mono={mono} fullValue styles={styles} />;
  const field = (label: string, value: string, mono = false) => { fields.push(row(label, value, mono)); };
  const id = (label: string, value: string, kind: 'identifier' | 'transaction-hash' | 'order-id' = 'identifier', group = fields) => {
    group.push(<DetailIdentifierRow key={`${label}:${group.length}`} label={label} value={value} kind={kind} copyPublicText={detailPresentation.copyPublicText} styles={styles} />);
  };
  const party = (address: string, label: string, memo?: StellarPaymentMemo, primary = false) => {
    const group = primary ? primaryParties : fields;
    group.push(<React.Fragment key={`${label}:${group.length}`}>{renderAccount(address, label, memo, primary, addressCollisions.has(address))}</React.Fragment>);
  };
  const assetRow = (label: string, asset: HistoryAsset, change?: ReturnType<typeof movement>, pair?: readonly HistoryAsset[]) => {
    fields.push(<AssetIdentityRow key={`${label}:${fields.length}`} label={label} asset={asset} {...change} pair={pair} active={detailPresentation.active} t={t} styles={styles} />);
  };
  // Never collapse a routed identity to its base account or compare display text.
  const ownSource = entry.sourceAccount === detailPresentation.viewedAddress &&
    /^G[A-Z2-7]{55}$/.test(entry.sourceAccount);
  const source = () => {
    if (!ownSource) party(entry.sourceAccount, t('activity.detail.sourceAccount'));
  };
  const eventAddress = (value: string, label: string) => /^[GM]/.test(value) ? party(value, label) : id(label, value);
  const transferParties = (participants: readonly HistoryParticipant[], primary: boolean, omitViewed = false) => {
    const group = primary ? primaryParties : fields;
    group.push(<ParticipantRows key="transfer-participants" participants={participants} recipientMemo={entry.recipientMemo}
      primary={primary} styles={styles} viewedAddress={omitViewed ? detailPresentation.viewedAddress : undefined} t={t} renderAccount={renderAccount} />);
  };
  const offer = !local && entry.kind === 'offer' && !entry.cancellation ? entry : undefined;
  const order = !local && entry.kind === 'offer' ? entry : undefined;
  const execution = offer?.order;
  const state = order && offerStatus(order);
  const buy = offer?.operationType === 'manage_buy_offer';
  const dual = !local && (entry.kind === 'path-payment' || !!offer);
  const pathLegs = offer && execution?.sold && execution.received ? [
    { label: t('activity.detail.actualSent'), asset: offer.sellingAsset, ...movement(execution.sold, 'outgoing', offer.sellingAsset) },
    { label: t('activity.detail.actualReceived'), asset: offer.buyingAsset, ...movement(execution.received, 'incoming', offer.buyingAsset) },
  ] : offer ? offerLegs(offer, formatNumber, t) : entry.kind === 'path-payment' ? [
    { label: t('activity.detail.actualSent'), asset: entry.sourceAsset, ...movement(entry.sourceAmount, 'outgoing', entry.sourceAsset) },
    { label: t('activity.detail.actualReceived'), asset: entry.destinationAsset, ...movement(entry.destinationAmount, 'incoming', entry.destinationAsset) },
  ] : [];
  const pathAmounts = pathLegs.map((leg, index) => (
    <React.Fragment key={`${leg.label}:${index}`}>
      {dual && index === 1 ? <View style={styles.swapDivider}><View style={styles.swapLine} />
        <AppIcon name="arrowRightLeft" size={16} color={styles.heroGlyph.color} /><View style={styles.swapLine} /></View> : null}
      {offer && !execution?.sold ? <Text style={styles.offerLegLabel}>{leg.label}</Text> : null}
      <AssetAmount {...leg} pair={pathLegs.map(item => item.asset)} swapHero={dual} active={detailPresentation.active} t={t} styles={styles} />
    </React.Fragment>
  ));
  if (offer || (swap && entry.kind === 'path-payment')) {
    const [first, second] = pathLegs;
    const rate = (reverse: boolean) => {
      if (offer) {
        const { n, d } = offer.price;
        return offerDisplayPrice(reverse ? { n: d, d: n } : offer.price,
          (buy !== reverse ? second : first).asset.code, (buy !== reverse ? first : second).asset.code, formatNumber);
      }
      if (entry.kind !== 'path-payment') return '—';
      const value = reverse ? swapQuoteRate(entry.destinationAmount, entry.sourceAmount) : swapQuoteRate(entry.sourceAmount, entry.destinationAmount);
      return value ? `1 ${(reverse ? second : first).asset.code} ≈ ${formatNumber(value.replace(/,/g, ''), 7)} ${(reverse ? first : second).asset.code}` : '—';
    };
    fields.push(<DetailRow key={entry.id + '-rate'} label={t(execution?.sold ? 'activity.detail.orderPrice' : 'swap.preview.rate')} value={rate(false)}
      inverse={rate(true)} flipLabel={t('activity.detail.flipRate')} styles={styles} />);
  }
  if (local) {
    if (local.payment) {
      party(entry.sourceAccount, t('send.review.from'), undefined, true);
      party(local.payment.destination, t('send.review.to'), local.payment.memo, true);
    } else source();
    if (status === 'pending' || status === 'unconfirmed') notices.push(t(detailPresentation.localCheckFailed ? 'transaction.result.checkFailedNoResubmit' : 'transaction.result.noResubmit'));
  } else {
    switch (entry.kind) {
      case 'payment': transferParties(entry.participants, true); break;
      case 'path-payment':
        if (!swap) {
          transferParties(entry.participants, true);
        } else {
          // A self-swap needs no repeated pair of identical account rows. A
          // distinct routed address is still shown, never replaced by its base.
          // Only render the genuine distinct participant identities; the
          // shared projection may be empty for an ordinary self-swap.
          if (entry.participants.some(participant => participant.identity !== detailPresentation.viewedAddress)) transferParties(entry.participants, true, true);
        }
        break;
      case 'create-account': transferParties(entry.participants, true); break;
      case 'change-trust': {
        assetRow(t('activity.detail.asset'), entry.asset);
        field(t('activity.detail.limit'), formatNumber(entry.limit));
        const participants = entry.participants.filter(participant => participant.role !== 'issuer' &&
          !(ownSource && participant.role === 'trustor' && participant.identity === entry.sourceAccount));
        if (participants.length) transferParties(participants, false);
        break;
      }
      case 'offer': {
        if (entry.cancellation) {
          assetRow(t('activity.detail.sellingAsset'), entry.sellingAsset, undefined, [entry.sellingAsset, entry.buyingAsset]);
          assetRow(t('activity.detail.buyingAsset'), entry.buyingAsset, undefined, [entry.sellingAsset, entry.buyingAsset]);
        }
        if (execution?.sold)
          field(t('activity.detail.orderQuantity'), formatNumber(entry.amount, 7) + ' ' + (buy ? entry.buyingAsset : entry.sellingAsset).code);
        if (execution?.remainingSelling)
          field(t('activity.order.remaining'), formatNumber(execution.remainingSelling, 7) + ' ' + entry.sellingAsset.code);
        field(t('activity.order.transaction'), t(transactionResultStatusKey(status)));
        const offerId = execution?.id ?? entry.offerId;
        if (offerId && offerId !== '0') id(t('activity.detail.offerId'), offerId, 'order-id', technicalFields);
        source();
        break;
      }
      case 'liquidity-pool': {
        const deposit = entry.operationType === 'liquidity_pool_deposit';
        const assets = entry.reserves.map(item => item.asset);
        for (const leg of entry.reserves)
          assetRow(t(deposit ? 'activity.detail.reserveDeposited' : 'activity.detail.reserveReceived'), leg.asset,
            movement(leg.amount, deposit ? 'outgoing' : 'incoming'), assets);
        fields.push(<DetailRow key="pool-shares" label={t(deposit ? 'activity.detail.sharesReceived' : 'activity.detail.sharesRedeemed')}
          {...movement(entry.shares, deposit ? 'incoming' : 'outgoing')} styles={styles} />);
        id(t('activity.detail.poolId'), entry.poolId, 'identifier', technicalFields);
        source();
        break;
      }
      case 'claimable-create':
        for (const claimant of entry.claimants) {
          party(claimant.destination, t('activity.detail.claimant'));
          field(t('activity.detail.condition'), claimPredicateSummary(claimant.predicate, t));
        }
        party(entry.sourceAccount, t('activity.detail.creator'));
        if (entry.balanceId) id(t('activity.detail.balanceId'), entry.balanceId, 'identifier', technicalFields);
        break;
      case 'claimable-reference':
        if (!hero) field(t(entry.operationType === 'claim_claimable_balance' ? 'activity.detail.claimedQuantity' : 'activity.detail.removedQuantity'), t('activity.detail.amountUnavailable'));
        if (entry.operationType === 'claim_claimable_balance') party(entry.sourceAccount, t('activity.detail.claimant'));
        else if (entry.asset?.kind !== 'credit' || entry.asset.issuer !== entry.sourceAccount) party(entry.sourceAccount, t('activity.detail.issuer'));
        id(t('activity.detail.balanceId'), entry.balanceId, 'identifier', technicalFields);
        break;
      case 'clawback':
        party(entry.holder, t('activity.detail.holder'));
        if (entry.holder !== entry.holderBase) party(entry.holderBase, t('activity.detail.holderBase'));
        break;
      case 'trust-authorization':
      case 'trust-flags':
        assetRow(t('activity.detail.asset'), entry.asset);
        if (entry.kind === 'trust-authorization') {
          const authorization = t(`activity.trustControl.authorization.${entry.authorization}`);
          if (authorization !== title) field(t('activity.trustControl.authorization'), authorization);
        } else {
          field(t('activity.trustControl.setFlags'), entry.setFlags.map(flag => t(`activity.trustControl.flag.${flag}`)).join(' / ') || t('activity.trustControl.none'));
          field(t('activity.trustControl.clearFlags'), entry.clearFlags.map(flag => t(`activity.trustControl.flag.${flag}`)).join(' / ') || t('activity.trustControl.none'));
        }
        party(entry.trustor, t('activity.trustControl.trustor'));
        break;
      case 'sponsorship':
        party(entry.sponsor, t('activity.sponsorship.sponsor'));
        party(entry.beneficiary, t('activity.sponsorship.beneficiary'));
        break;
      case 'account-control': {
        const identifiers = ['claimable_balance_id', 'offer_id', 'trustline_liquidity_pool_id'];
        for (const [key, value] of Object.entries(entry.parameters).sort(([a], [b]) => Number(b === 'trustline_asset') - Number(a === 'trustline_asset'))) {
          if (entry.operationType === 'account_merge' && key === 'account' && value === entry.sourceAccount) continue;
          const label = t(`activity.control.field.${key}`);
          const text = Array.isArray(value) ? value.join(', ') || t('activity.trustControl.none') : String(value);
          const match = key === 'trustline_asset' ? /^([a-zA-Z0-9]{1,12}):(G[A-Z2-7]{55})$/.exec(text) : null;
          if (match) assetRow(label, { kind: 'credit', code: match[1], issuer: match[2] });
          else if (key === 'trustline_asset' && text === 'XLM') assetRow(label, { kind: 'native', code: 'XLM' });
          else if (/^[GM][A-Z2-7]{55,68}$/.test(text)) party(text, label);
          else if (identifiers.includes(key)) id(label, text, key === 'offer_id' ? 'order-id' : 'identifier', technicalFields);
          else field(label, text, true);
        }
        if (entry.operationType === 'account_merge' && entry.parameters.account === entry.sourceAccount)
          party(entry.sourceAccount, t('activity.control.field.account'));
        else source();
        break;
      }
      case 'maintenance':
        if (entry.dataName !== undefined) field(t('activity.maintenance.dataName'), entry.dataName);
        if (entry.extendTo !== undefined) field(t('activity.maintenance.extendTo'), String(entry.extendTo));
        if (entry.bumpTo !== undefined) field(t('activity.maintenance.bumpTo'), entry.bumpTo);
        source();
        break;
      case 'contract': {
        const host = t(`activity.entry.contract${entry.hostFunction === 'invoke' ? 'Invoke' : entry.hostFunction === 'create' ? 'Create' : entry.hostFunction === 'create-v2' ? 'Constructor' : 'Upload'}`);
        if (host !== title) field(t('activity.contract.host'), host);
        const assets = [...(entry.creationAsset ? [entry.creationAsset] : []), ...(entry.events ?? []).map(event => event.asset)];
        if (entry.creationAsset) assetRow(t('activity.contract.originAsset'), entry.creationAsset, undefined, assets);
        if (entry.contractId) id(t('activity.contract.identity'), entry.contractId);
        else if (entry.creationOrigin) field(t('activity.contract.identity'), t('activity.detail.notRecorded'));
        if (entry.functionName) field(t('activity.contract.function'), entry.functionName);
        if (entry.hostFunction === 'invoke' || entry.hostFunction === 'create-v2') {
          if (entry.events === undefined) field(t('activity.contract.assetEvents'), t('activity.contract.eventsUnavailable'));
          else if (!entry.events.length) field(t('activity.contract.assetEvents'), t('activity.contract.eventsNoneReported'));
        }
        for (const event of entry.events ?? []) {
          field(t('activity.contract.eventType'), t(`activity.contract.event.${event.type}`));
          assetRow(t('activity.contract.quantity'), event.asset, movement(event.amount, event.direction), assets);
          if (event.from) eventAddress(event.from, t('activity.contract.from'));
          if (event.to) eventAddress(event.to, t('activity.contract.to'));
          if (event.destinationMuxedId !== undefined) id(t('activity.contract.routingId'), event.destinationMuxedId);
        }
        if (entry.deployer) party(entry.deployer, t('activity.contract.deployer'));
        if (entry.sourceAccount !== entry.deployer) source();
        break;
      }
      case 'failed': {
        const payment = ['payment', 'path_payment_strict_send', 'path_payment_strict_receive'].includes(entry.operationType);
        if (payment) party(entry.sourceAccount, t('send.review.from'), undefined, true);
        else source();
        if (payment) for (const peer of entry.relatedAccounts.filter(value => value !== entry.sourceAccount))
          party(peer, t('send.review.to'), undefined, true);
        else for (const peer of entry.relatedAccounts.filter(value => value !== entry.sourceAccount))
          party(peer, t('activity.detail.relatedAccount'));
        break;
      }
      case 'unsupported':
        notices.push(t(entry.reason === 'operation-shape' ? 'activity.detail.warning.unsupportedShape' : 'activity.detail.warning.unsupportedType'));
        source();
        break;
    }
  }
  const metadata = historyDetailContext({ entry, local, networkId: detailPresentation.networkId,
    time: dateFormatter.format(new Date(entry.occurredAt)), t, formatNumber });
  return (
    <View key={entry.id} style={styles.ready}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{title}</Text>
        <StatusBadge label={t('activity.detail.status')} value={order ? offerStatusText(order, t) : t(transactionResultStatusKey(status))}
          status={state ?? status} styles={styles} />
        {dual ? <View style={styles.swapAmounts}>{pathAmounts}</View> : hero ? <>
          <View style={styles.heroAssetIcon}><TokenAssetIcon asset={hero.asset} active={detailPresentation.active} size={46} /></View>
          <AssetAmount asset={hero.asset} {...movement(hero.amount, hero.direction, hero.asset)}
            active={detailPresentation.active} t={t} styles={styles} />
        </> : local && local.kind !== 'submission' ? <View style={styles.swapAmounts}>
          <Text accessibilityLabel={t('activity.detail.actualSent') + ': ' + t('activity.detail.notRecorded')} style={styles.swapAmount}>{t('activity.detail.notRecorded')}</Text>
          <View style={styles.swapDivider}><View style={styles.swapLine} /><AppIcon name="arrowRightLeft" size={16} color={styles.heroGlyph.color} /><View style={styles.swapLine} /></View>
          <Text accessibilityLabel={t('activity.detail.actualReceived') + ': ' + t('activity.detail.notRecorded')} style={styles.swapAmount}>{t('activity.detail.notRecorded')}</Text>
        </View> : local?.payment ? <>
          <View style={styles.heroAssetIcon}><TokenAssetIcon asset={local.payment.asset} active={detailPresentation.active} size={46} /></View>
          <Text style={styles.swapLegLabel}>{t('activity.localSubmission.intendedPayment')}</Text>
          <AssetAmount asset={local.payment.asset} value={`${formatNumber(local.payment.amount, 7)} ${local.payment.asset.code}`} active={detailPresentation.active} t={t} styles={styles} />
        </> : null}
        <Text style={styles.heroTime} accessibilityLabel={t('activity.detail.occurredAt') + ', ' + metadata.time}>{metadata.time}</Text>
      </View>
      <View style={styles.detailsInset}>
        {local ? notices.map((message, index) => <Text key={index} accessibilityRole={detailPresentation.localCheckFailed ? 'alert' : undefined} style={styles.warning}>{message}</Text>) : null}
        {detailPresentation.localControls}
        {primaryParties.length ? <View style={styles.primaryParties}>{primaryParties}</View> : null}
        {/* Explicit semantic modules; the shared context descriptor handles the
            exact same optional evidence across every operation family. */}
        <TransactionDetailsSection divided rows={orderedPostActionDetails<React.ReactNode>({
          business: [...fields, ...technicalFields],
          context: metadata.context.map((field, index) =>
            field.kind === 'account' ? <React.Fragment key={`context-${index}`}>
              {renderAccount(field.address, field.label, undefined, false, addressCollisions.has(field.address))}
            </React.Fragment> : <DetailRow key={`context-${index}`} label={field.label} value={field.value} fullValue styles={styles} />),
          identifiers: [
            ...(!local ? [
              <DetailRow key="operation-code" label={t('activity.detail.operationType')} value={entry.operationType} styles={styles} />,
            ] : []),
            ...(metadata.ledger === undefined ? [] : [<DetailRow key="ledger" label={t('send.result.ledger')} value={String(metadata.ledger)} fullValue styles={styles} />]),
            ...(metadata.operationCount && metadata.operationCount > 1 ? [<DetailRow key="operation-count" label={t('activity.detail.transactionOperationCount')} value={String(metadata.operationCount)} fullValue styles={styles} />] : []),
            <DetailIdentifierRow kind="transaction-hash" key={entry.transactionHash} label={t('activity.detail.transactionHash')} value={entry.transactionHash}
              copyPublicText={detailPresentation.copyPublicText} styles={styles} />,
          ],
        })} />
        {!local ? notices.map((message, index) => <Text key={index} style={styles.warning}>{message}</Text>) : null}
      </View>
    </View>
  );
}

export function DetailIdentifierRow({ label, value, copyPublicText, styles, kind = 'identifier' }: Readonly<{
  label: string;
  value: string;
  copyPublicText: (value: string) => Promise<void>;
  kind?: 'identifier' | 'order-id' | 'transaction-hash';
  styles: Styles;
}>) {
  return <View style={[styles.row, styles.hashRow]}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Text accessibilityLabel={value} style={[styles.rowValue, styles.hashValue]}>{formatPublicIdentifier(value)}</Text>
    <CopyAddressButton address={value} kind={kind} iconOnly copyPublicText={copyPublicText} />
  </View>;
}

function ParticipantRows({ participants, recipientMemo, viewedAddress, primary, styles, t, renderAccount }: Readonly<{
  participants: readonly HistoryParticipant[];
  recipientMemo?: HistoryEntry['recipientMemo'];
  viewedAddress?: string;
  primary: boolean;
  styles: Styles;
  t: Translate;
  renderAccount: RenderAccount;
}>) {
  const collisions = findReviewValueCollisions(participants.map(participant => participant.identity));
  const rows = participants.filter(participant => participant.identity !== viewedAddress).map((participant, index) => (
    <React.Fragment key={`${participant.role}:${index}`}>
      {renderAccount(participant.identity, participant.role === 'sender' ? t('send.review.from') :
        participant.role === 'recipient' ? t('send.review.to') : participantRoleLabel(participant.role, t),
        participant.role === 'recipient' && recipientMemo?.recipient === participant.identity ? recipientMemo.memo : undefined,
        primary, collisions.has(participant.identity))}
    </React.Fragment>
  ));
  return primary ? <View style={styles.primaryParties}>{rows}</View> : <TransactionDetailsRows rows={rows} />;
}

function StatusBadge({ label, value, status, styles }: Readonly<{
  label: string;
  value: string;
  status: ReturnType<typeof transactionStatus> | ReturnType<typeof offerStatus>;
  styles: Styles;
}>) {
  const tone = status === 'successful' || status === 'filled' ? styles.successBadge : status === 'failed' || status === 'rejected' ? styles.failedBadge
    : status === 'open' ? styles.openBadge
    : status === 'partial' || status === 'pending' || status === 'unconfirmed' ? styles.pendingBadge : undefined;
  return <Text accessibilityLabel={label + ', ' + value} style={[styles.badge, tone]}>{value}</Text>;
}

export function AssetAmount({ asset, value, label, direction, pair, swapHero = false, issuerInParticipants = false, active, t, styles }: Readonly<{
  asset: HistoryAsset;
  value: string;
  label?: string;
  swapHero?: boolean;
  issuerInParticipants?: boolean;
  direction?: HistoryDirection;
  pair?: readonly HistoryAsset[];
  active: boolean;
  t: Translate;
  styles: Styles;
}>) {
  const [expanded, setExpanded] = useState(false);
  const isHero = label === undefined || swapHero;
  const subtitle = asset.kind === 'native' ? t('activity.detail.nativeAsset')
    : formatPublicAddress(asset.issuer);
  const collision = asset.kind === 'credit' && (pair ?? []).some(other => other.kind === 'credit' && other.issuer !== asset.issuer && formatPublicAddress(other.issuer) === subtitle);
  const visibleSubtitle = collision && asset.kind === 'credit' ? asset.issuer : subtitle;
  const splitCode = label === undefined && value.endsWith(' ' + asset.code);

  return (
    <View style={isHero ? styles.heroAsset : undefined}>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, value, asset.kind === 'credit' ? asset.issuer : subtitle, t('activity.detail.assetIdentity')].filter(Boolean).join(', ')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(current => !current)}
        style={isHero ? styles.heroAssetTrigger : styles.row}
      >
        {!isHero ? <Text style={styles.rowLabel}>{label}</Text> : null}
        <View style={isHero ? styles.heroAssetAmount : styles.assetValue}>
          {label !== undefined ? <TokenAssetIcon asset={asset} active={active} size={swapHero ? 24 : 22} /> : null}
          <Text style={[swapHero ? styles.swapAmount : isHero ? styles.heroAssetPrimary : styles.assetAmountText, amountTone(direction, styles)]}>
            {splitCode ? <>{value.slice(0, -asset.code.length)}<Text style={styles.amountCode}>{asset.code}</Text></> : value}
          </Text>
        </View>
        <View style={styles.issuerLine}>
          {isHero && !issuerInParticipants ? <Text style={styles.issuer}>{visibleSubtitle}</Text> : null}
          <AppIcon name={expanded ? 'chevronUp' : 'chevronDown'} color={styles.rowLabel.color} size={14} />
        </View>
      </Pressable>
      {expanded ? (
        <Text selectable style={[styles.expandedAssetIdentity, isHero && styles.heroAssetIdentity]}>{assetIdentityLabel(asset, t)}</Text>
      ) : null}
    </View>
  );
}

export function AssetIdentityRow({ label, asset, value, direction, pair, active, t, styles }: Readonly<{
  label: string; asset: HistoryAsset; value?: string; direction?: HistoryDirection; pair?: readonly HistoryAsset[]; active: boolean; t: Translate; styles: Styles;
}>) {
  const [expanded, setExpanded] = useState(false);
  const { service, snapshot } = useTokenIconContext();
  const assetName = (item: HistoryAsset) => item.kind === 'credit' && snapshot.enabled ? service?.readName?.(item)?.trim() : undefined;
  const name = assetName(asset);
  const title = name && name !== asset.code ? `${name} · ${asset.code}` : asset.code;
  const short = asset.kind === 'credit' ? formatPublicAddress(asset.issuer) : t('activity.detail.nativeAsset');
  // Keep ordinary asset rows concise; identify both issuers when two names or codes would be ambiguous.
  const peers = asset.kind === 'credit' ? (pair ?? []).filter(other =>
    (other.kind === 'native' || other.issuer !== asset.issuer) &&
    (other.code === asset.code || (name && assetName(other) === name))) : [];
  const visibleIssuer = asset.kind === 'credit' && peers.length
    ? peers.some(other => other.kind === 'credit' && formatPublicAddress(other.issuer) === short) ? asset.issuer : short
    : undefined;
  return <View>
    <Pressable style={styles.row} accessibilityRole={asset.kind === 'credit' ? 'button' : undefined} disabled={asset.kind === 'native'} accessibilityState={asset.kind === 'credit' ? { expanded } : undefined}
      accessibilityLabel={[label, value, title, asset.kind === 'credit' ? asset.issuer : short].filter(Boolean).join(', ')}
      accessibilityHint={asset.kind === 'credit' ? t(expanded ? 'review.hideValue' : 'review.showValue') : undefined} onPress={() => setExpanded(open => !open)}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.assetIdentityValue}>
        {value ? <Text style={[styles.assetIdentityName, styles.assetQuantity, amountTone(direction, styles)]}>{value}</Text> : null}
        <View style={styles.assetTokenGroup}>
          <View style={styles.assetIdentityText}>
            <Text style={styles.assetIdentityName}>{title}</Text>
            {visibleIssuer ? <Text style={[styles.issuer, styles.assetIdentityIssuer]}>{visibleIssuer}</Text> : null}
          </View>
          <TokenAssetIcon asset={asset} active={active} size={value ? 18 : 28} />
          {asset.kind === 'credit' ? <AppIcon name={expanded ? 'chevronUp' : 'chevronDown'} size={14} color={styles.rowLabel.color} /> : null}
        </View>
      </View>
    </Pressable>
    {expanded && asset.kind === 'credit' ? <Text selectable style={styles.expandedAssetIdentity}>{assetIdentityLabel(asset, t)}</Text> : null}
  </View>;
}

function DetailRow({
  inverse, flipLabel, direction,
  label,
  value,
  mono = false,
  fullValue = true,
  forceFull = false,
  styles,
}: Readonly<{ inverse?: string; flipLabel?: string; direction?: HistoryDirection; label: string; value: string; mono?: boolean; fullValue?: boolean; forceFull?: boolean; styles: Styles }>) {
  const [flipped, setFlipped] = useState(false);
  if (inverse && inverse !== '—' && value !== '—') {
    const shown = flipped ? inverse : value;
    return <Pressable style={styles.row} accessibilityRole="button" accessibilityLabel={`${label}, ${shown}, ${flipLabel}`} onPress={() => setFlipped(previous => !previous)}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{shown}</Text>
      <AppIcon name="arrowRightLeft" size={16} color={styles.heroGlyph.color} />
    </Pressable>;
  }
  const stackedId = mono && /^(?:[0-9a-fA-F]{64}|[0-9a-fA-F]{72})$/.test(value);
  const hasAddress = mono && /\b(?:[GC][A-Z2-7]{55}|M[A-Z2-7]{68})\b/.test(value);
  return (
    <View style={[styles.row, stackedId && styles.rowStacked]}>
      <Text style={[styles.rowLabel, stackedId && styles.rowStackedLabel]}>{label}</Text>
      {hasAddress ? <ReviewPublicValue value={value} inRow forceFull={forceFull} style={[styles.rowValue, styles.mono]} /> : <Text
        numberOfLines={fullValue ? undefined : mono ? 3 : 2}
        selectable
        style={[styles.rowValue, amountTone(direction, styles), mono ? styles.mono : undefined, stackedId && styles.rowStackedValue]}
      >
        {value}
      </Text>}
    </View>
  );
}

function participantRoleLabel(role: HistoryParticipantRole, t: Translate): string {
  return t(`activity.detail.participant.${role}`);
}

function amountTone(direction: HistoryDirection | undefined, styles: Styles) {
  return direction === 'incoming' ? styles.incoming : direction === 'outgoing' ? styles.outgoing : undefined;
}

function amountPrefix(direction: HistoryDirection): string {
  return direction === 'incoming' ? '+' : direction === 'outgoing' ? '−' : '';
}

function assetIdentityLabel(asset: HistoryAsset, t: Translate): string {
  return asset.kind === 'native' ? `XLM · ${t('activity.detail.nativeAsset')}` : `${asset.code}:${asset.issuer}`;
}
