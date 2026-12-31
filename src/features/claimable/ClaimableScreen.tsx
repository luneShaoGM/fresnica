import { renderReviewedAccountCard } from '../contacts/ReviewedAccountCard';
import type { ContactBook } from '../contacts/contactBook';
import { BottomSheet, bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { TransactionResult } from '@ui/components/TransactionResult';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NativeButton } from '@ui/components/NativeButton';
import { findReviewValueCollisions, ReviewDetails, ReviewPublicValue, reviewNetworkLabel } from '@ui/components/ReviewDetails/ReviewDetails';
import { ReviewAssetSummary } from '../assets/ReviewAssetSummary';
import { useAppTheme, useThemedStyles } from '@ui/theme';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { AppIcon } from '@ui/components/AppIcon';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import type { AccountRecord } from '../../capabilities/account/types';
import { CLAIMABLE_TTL_MS, displayedClaimable } from '../../capabilities/claimable/records';
import { claimableTiming } from '../../capabilities/claimable/claimableTiming';
import type { ClaimableProduct, ClaimableState } from '../../capabilities/claimable/createClaimableProduct';
import {
  readClaimableRecoveryOutcome,
  prepareClaimableReview,
  submitClaimableReview,
  type ClaimableReview,
  type ClaimableTransactionDependencies,
} from '../../capabilities/claimable/claimableTransaction';
import type { SubmitReviewedTransactionResult } from '../../capabilities/transaction/submitReviewedTransaction';
import { useLocalization } from '../../locale';
import { createClaimableStyles } from './styles';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';

type Display = ReturnType<typeof displayedClaimable>;
type Result = SubmitReviewedTransactionResult | { status: 'watch-only' | 'unsupported-account-signers' };
type Flow =
  | { kind: 'list' }
  | { kind: 'preparing' }
  | { kind: 'review'; review: ClaimableReview }
  | { kind: 'result'; result: Result; recovered?: 'confirmed' | 'rejected' };

type Props = Readonly<{
  account: AccountRecord;
  contacts?: ContactBook;
  product: ClaimableProduct;
  transaction: ClaimableTransactionDependencies;
  active: boolean;
  discreet?: boolean;
  hideBalances?: boolean;
  canSign: boolean;
  invalidationRevision: number;
  onRecover: () => Promise<unknown>;
  isCurrentAccount: () => boolean;
  refreshSignal?: number;
  onSnapshotUpdated?: (snapshot: ClaimableState) => void;
}>;

function availabilityText(item: Display, t: (key: string) => string): string {
  if (item.availability === 'claimable') return t('claimable.ready');
  if (item.availability === 'locked') return t('claimable.locked');
  if (item.availability === 'unknown') return t('claimable.unknown');
  return t('claimable.unclaimable');
}

function timingText(item: Display, t: ReturnType<typeof useLocalization>['t']): string | undefined {
  const timing = claimableTiming(item.predicate, item.availability === 'locked' ? item.nextAt : undefined);
  if (!timing) return undefined;
  const time = new Date(timing.timestampMs).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
  if (timing.kind === 'estimated-start') return t('claimable.nextEligibleAt', { time });
  return t(timing.kind === 'cutoff' ? 'claimable.claimBefore' : 'claimable.startsAt', { time });
}
const order: Record<Display['availability'], number> = { claimable: 0, locked: 1, unclaimable: 2, unknown: 3 };
function sortRows(rows: readonly Display[]): Display[] {
  return [...rows].sort(
    (a, b) =>
      order[a.availability] - order[b.availability] ||
      (b.ledgerTime ?? '').localeCompare(a.ledgerTime ?? '') ||
      a.id.localeCompare(b.id),
  );
}

export function ClaimableScreen({
  account,
  contacts,
  product,
  transaction,
  active: foreground,
  discreet = false,
  hideBalances = discreet,
  canSign,
  invalidationRevision,
  onRecover,
  isCurrentAccount,
  refreshSignal = 0,
  onSnapshotUpdated,
}: Props) {
  const focused = useIsFocused();
  const activeRef = useRef(false);
  const { t } = useLocalization();
  const { service: tokenIcons, snapshot: tokenSettings } = useTokenIconContext();
  const theme = useAppTheme();
  const styles = useThemedStyles(createClaimableStyles);
  const [data, setData] = useState<ClaimableState | undefined>(() => product.readCached(account));
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState<false | 'manual' | 'passive'>(false);
  const [clock, setClock] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState<string>();
  const [suspectsOpen, setSuspectsOpen] = useState(true);
  const [spamOpen, setSpamOpen] = useState(false);
  const [spamCount, setSpamCount] = useState(20);
  const [riskRevision, setRiskRevision] = useState(0);
  const [flow, setFlow] = useState<Flow>({ kind: 'list' });
  const [operationError, setOperationError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const passphraseInput = useRef<PassphraseInputHandle>(null);
  const { ticket, open: openAuthorization, clear: clearAuthorization, owns: ownsAuthorization } = useReviewAuthorization(passphraseInput, setHasPassphrase);
  const [technicalOpen, setTechnicalOpen] = useState(false);
  const running = useRef(false);
  const generation = useRef(0);
  const operationGeneration = useRef(0);
  const lastLoad = useRef(0);
  const lastRefreshSignal = useRef(refreshSignal);
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const displayedReview = useRef<ClaimableReview | undefined>(undefined);
  displayedReview.current = flow.kind === 'review' ? flow.review : undefined;
  const active = foreground && focused && isCurrentAccount() && appActive;
  activeRef.current = active;

  // A navigation blur must invalidate in-flight authorization even if React
  // has not rerendered this screen yet; returning to the route is a new epoch.
  useFocusEffect(
    useCallback(
      () => () => {
        activeRef.current = false;
        operationGeneration.current += 1;
        clearAuthorization();
      },
      [clearAuthorization],
    ),
  );

  // A native background event retires the review before React commits a
  // foreground prop update; a short inactive/active round trip cannot revive it.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const review = displayedReview.current;
      if (state === 'inactive' && review && transaction.walletAuthentication?.isBiometricSigning(review)) return;
      setAppActive(state === 'active');
      if (state === 'active') return;
      activeRef.current = false;
      generation.current += 1;
      operationGeneration.current += 1;
      lastLoad.current = 0;
      running.current = false;
      clearAuthorization();
      setSubmitting(false);
      setFlow(current => (current.kind === 'review' || current.kind === 'preparing' ? { kind: 'list' } : current));
    });
    return () => subscription.remove();
  }, [clearAuthorization, transaction.walletAuthentication]);

  const refresh = useCallback(
    (force: boolean) => {
      if (!activeRef.current || !isCurrentAccount()) return;
      const id = ++generation.current;
      setLoading(force ? 'manual' : 'passive');
      setLoadError(false);

      void product
        .refresh(account, force)
        .then(result => {
          if (!activeRef.current || generation.current !== id || !isCurrentAccount()) return;
          setData(result);
          setLoadError(result.refreshFailed);
          setClock(Date.now());
          onSnapshotUpdated?.(result);
        })
        .catch(() => {
          if (activeRef.current && generation.current === id && isCurrentAccount()) {
            setLoadError(true);
            setData(current => (current ? { ...current, stale: true } : current));
          }
        })
        .finally(() => {
          if (generation.current === id && activeRef.current) setLoading(false);
        });
    },
    [account, isCurrentAccount, onSnapshotUpdated, product],
  );

  useEffect(() => {
    if (active && lastRefreshSignal.current !== refreshSignal) {
      lastRefreshSignal.current = refreshSignal;
      refresh(true);
    }
  }, [active, refresh, refreshSignal]);

  useEffect(() => {
    if (!active) {
      generation.current += 1;
      operationGeneration.current += 1;
      lastLoad.current = 0;
      clearAuthorization();
      return;
    }
    if (lastLoad.current === 0) {
      // Foreground/focus returned after an expired attempt. Reset the local
      // controls without changing any already-durable transaction recovery.
      running.current = false;
      setSubmitting(false);
      clearAuthorization();
      setSelectedId(undefined);
      setFlow(current => (current.kind === 'review' || current.kind === 'preparing' ? { kind: 'list' } : current));
    }
    if (lastLoad.current !== invalidationRevision + 1) {
      lastLoad.current = invalidationRevision + 1;
      refresh(false);
    }
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => {
      clearInterval(timer);
      generation.current += 1;
      // A cache invalidation or parent rerender is not a route blur:
      // do not cancel active authorization merely because refresh changed.
    };
  }, [active, clearAuthorization, invalidationRevision, refresh]);

  // The selected item is always resolved from the current account snapshot.
  // A stale modal callback never transfers its item across accounts.
  const displayed = (data?.snapshot.records ?? []).map(item => {
    const override = product.userSpam(account, item.id);
    return displayedClaimable(item, Math.floor(clock / 1000), { userSpam: override });
  });
  void riskRevision; // Local user mark triggers a fresh cache read during render.
  const safe = sortRows(displayed.filter(row => row.risk === 'SAFE'));
  const suspect = sortRows(displayed.filter(row => row.risk === 'SUSPECT'));
  const spam = sortRows(displayed.filter(row => row.risk === 'SPAM'));
  const selected = displayed.find(row => row.id === selectedId);
  const assetSubtitle = cachedAssetSubtitles(
    !discreet || selected ? displayed.map(row => row.asset) : [],
    asset => tokenSettings.enabled ? tokenIcons?.readDomain(asset) : undefined,
  );
  const selectedIssuer = selected?.asset.kind === 'credit' ? assetSubtitle(selected.asset) : undefined;
  const dataStale =
    !data || data.stale || clock < data.snapshot.savedAt || clock - data.snapshot.savedAt >= CLAIMABLE_TTL_MS;
  const displayedGeneration = generation.current;
  const eligible = (row: Display) =>
    row.availability === 'claimable' &&
    row.risk !== 'SPAM' &&
    !dataStale &&
    !data?.refreshFailed &&
    !loading &&
    active &&
    canSign;

  const canClaim = !!selected && eligible(selected);
  const markSpam = (row: Display, spamChoice: boolean) => {
    if (!activeRef.current || !isCurrentAccount()) return;
    try {
      product.markSpam(account, row.id, spamChoice);
      setRiskRevision(value => value + 1);
      setSelectedId(undefined);
    } catch {
      setOperationError(t('claimable.error'));
    }
  };
  const prepare = async (row: Display) => {
    if (generation.current !== displayedGeneration || flow.kind !== 'list' || !eligible(row) ||
        (row.risk !== 'SAFE' && selected !== row) || running.current || !activeRef.current || !isCurrentAccount()) return;
    running.current = true;
    const requestVersion = ++operationGeneration.current;
    setOperationError('');
    setSelectedId(undefined);
    setFlow({ kind: 'preparing' });
    try {
      const review = await prepareClaimableReview(transaction, account, row);
      if (!activeRef.current || !isCurrentAccount() || operationGeneration.current !== requestVersion) return;
      clearAuthorization();
      transaction.walletAuthentication?.prepare(review, account.id);
      setFlow({ kind: 'review', review });
    } catch {
      if (activeRef.current && operationGeneration.current === requestVersion) {
        setOperationError(t('claimable.prepareError'));
        setFlow({ kind: 'list' });
      }
    } finally {
      if (operationGeneration.current === requestVersion) running.current = false;
    }
  };

  const reviewExpired = (review: ClaimableReview) =>
    review.expiresAtUnixSeconds !== undefined && Date.now() >= review.expiresAtUnixSeconds * 1000;
  const beginAuthorization = (review: ClaimableReview, reviewedEpoch: number) => {
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current || operationGeneration.current !== reviewedEpoch)
      return;
    if (reviewExpired(review)) {
      setOperationError(t('passphrase.review.expired'));
      return;
    }
    setOperationError('');
    if (transaction.walletAuthentication?.offered(review)) void submit(review, reviewedEpoch, undefined, true);
    else openAuthorization();
  };
  const submit = async (review: ClaimableReview, reviewedEpoch: number, authorization: symbol | undefined, biometric = false) => {
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current ||
        operationGeneration.current !== reviewedEpoch || (!biometric && !ownsAuthorization(authorization))) return;
    const requestVersion = reviewedEpoch;
    const isCurrent = () => activeRef.current && isCurrentAccount() && operationGeneration.current === requestVersion;
    if (!isCurrent()) return;
    if (reviewExpired(review)) {
      clearAuthorization();
      setOperationError(t('passphrase.review.expired'));
      return;
    }
    const passphrase = biometric ? undefined : passphraseInput.current?.consume();
    if (!biometric && !passphrase) return;
    setHasPassphrase(false);
    running.current = true;
    setSubmitting(true);
    setOperationError('');
    try {
      const result = await submitClaimableReview(
        transaction,
        account,
        review,
        t('claimable.systemAuth'),
        isCurrent,
        passphrase,
      );
      if (!isCurrent()) return;
      if (result.status === 'passphrase-required') {
        if (biometric) openAuthorization();
        else setOperationError(t('claimable.submitError'));
      } else {
        operationGeneration.current += 1;
        running.current = false;
        setSubmitting(false);
        clearAuthorization();
        setFlow({ kind: 'result', result });
        if (result.status === 'submitted') refresh(true);
      }
    } catch (caught) {
      if (isCurrent()) {
        if (biometric) {
          clearAuthorization();
          setFlow({ kind: 'list' });
          if (isWalletBiometricCancellation(caught)) return;
        }
        setOperationError(t('claimable.submitError'));
      }
    } finally {
      if (operationGeneration.current === requestVersion) running.current = false;
      if (isCurrent()) setSubmitting(false);
    }
  };

  const leave = () => {
    operationGeneration.current += 1;
    clearAuthorization();
    running.current = false;
    setSubmitting(false);
    setFlow({ kind: 'list' });
    refresh(true);
  };

  const closeReview = () => {
    operationGeneration.current += 1;
    running.current = false;
    clearAuthorization();
    setSubmitting(false);
    setOperationError('');
    setFlow({ kind: 'list' });
  };

  const wrapFlow = (node: React.ReactElement) => (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        leave();
      }}
    >
      {node}
    </Modal>
  );

  const presentedReviewEpoch = operationGeneration.current;
  const renderReview = () => {
    if (flow.kind === 'preparing') return (
      <TransactionReviewSheet busy={false} closeLabel={t('common.close')} onClose={closeReview}>
        <View style={styles.content}>
          <ActivityIndicator color={theme.colors.actionPrimary} />
          <Text style={styles.helper}>{t('claimable.preparing')}</Text>
        </View>
      </TransactionReviewSheet>
    );
    if (flow.kind !== 'review') return null;
    const issuer = flow.review.asset.kind === 'credit' ? flow.review.asset.issuer : undefined;
    const collisions = findReviewValueCollisions([flow.review.source, issuer]);
    const accountCard = renderReviewedAccountCard({
      book: contacts, account, address: flow.review.source, networkId: flow.review.networkId,
      label: t('claimable.source'), active: active && canSign && !submitting,
      forceFullAddress: collisions.has(flow.review.source),
    });
    const cancelPrompt = () => {
      if (!ownsAuthorization(ticket) || running.current) return;
      clearAuthorization();
      setOperationError('');
    };
    const prompt = (
      <PassphrasePrompt
        embedded
        visible={ticket !== undefined}
        active={active && canSign}
        busy={submitting}
        confirmLabel={t('passphrase.prompt.sign')}
        inputRef={passphraseInput}
        hasValue={hasPassphrase}
        error={operationError || undefined}
        expiresAtUnixMs={flow.review.expiresAtUnixSeconds === undefined ? undefined : flow.review.expiresAtUnixSeconds * 1000}
        onPresenceChange={value => {
                if (ownsAuthorization(ticket)) setHasPassphrase(value);
              }}
        onConfirm={() => void submit(flow.review, presentedReviewEpoch, ticket)}
        onCancel={cancelPrompt}
        onExpire={() => {
          if (!ownsAuthorization(ticket) || running.current) return;
          clearAuthorization();
          setOperationError(t('passphrase.review.expired'));
        }}
      />
    );
    const reviewSheet = (
      <TransactionReviewSheet
        busy={submitting}
        authorizing={ticket !== undefined}
        closeLabel={t('common.close')}
        onClose={() => {
          if (running.current || operationGeneration.current !== presentedReviewEpoch) return;
          if (ticket !== undefined) cancelPrompt();
          else closeReview();
        }}
      >
        {ticket !== undefined ? (
          <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {prompt}
          </ScrollView>
        ) : (
          <>
            {prompt}
            <ScrollView contentContainerStyle={styles.reviewBody} style={bottomSheetContentScrollStyle}>
              <ReviewAssetSummary label={t('claimable.claim')} asset={flow.review.asset} amount={stripAmountPadding(flow.review.amount)} active={active && !submitting} forceFullIssuer={issuer !== undefined && collisions.has(issuer)} />
              {flow.review.risk !== 'SAFE' ? <Text style={styles.error}>{t('claimable.caution')}</Text> : null}
              {accountCard}
              <View style={styles.detailCard}>
                {!accountCard ? <ClaimablePair styles={styles} label={t('claimable.source')} value={flow.review.source} publicIdentity forceFull={collisions.has(flow.review.source)} /> : null}
                <ClaimablePair styles={styles} label={t('review.network')} value={reviewNetworkLabel(flow.review.networkId)} />
                <ClaimablePair styles={styles} label={t('claimable.fee')} value={flow.review.fee} />
                <ClaimablePair styles={styles} label={t('claimable.risk')} value={t('claimable.risk.' + flow.review.risk)} />
              </View>
              <ReviewDetails appearance="card">
                <ClaimablePair styles={styles} label={t('claimable.balanceId')} value={flow.review.id} publicIdentity />
              </ReviewDetails>
              {operationError && ticket === undefined ? <Text style={styles.error}>{operationError}</Text> : null}
            </ScrollView>
            <View style={styles.reviewFooter}>
              <NativeButton
                label={t('claimable.claim')}
                disabled={!active || !canSign || submitting || ticket !== undefined}
                loading={submitting}
                loadingLabel={t('passphrase.review.submitting')}
                onPress={() => beginAuthorization(flow.review, presentedReviewEpoch)}
              />
            </View>
          </>
        )}
      </TransactionReviewSheet>
    );
    return reviewSheet;
  };
  if (flow.kind === 'result') {
    const hash =
      'transactionHash' in flow.result
        ? flow.result.transactionHash
        : 'hash' in flow.result
          ? flow.result.hash
          : undefined;
    const status = flow.recovered === 'confirmed' ? 'submitted' : (flow.recovered ?? flow.result.status);
    const lease = operationGeneration.current;
    const checkStatus = async () => {
      const current = () => activeRef.current && operationGeneration.current === lease && isCurrentAccount();
      if (!current() || running.current || status !== 'uncertain' || !hash) return;
      running.current = true;
      setSubmitting(true);
      setOperationError('');
      try {
        await onRecover();
        if (!current()) return;
        const recovered = readClaimableRecoveryOutcome(transaction, account, hash);
        if (recovered) setFlow({ ...flow, recovered });
      } catch {
        if (current()) setOperationError(t('claimable.error'));
      } finally {
        if (current()) {
          running.current = false;
          setSubmitting(false);
        }
      }
    };
    return wrapFlow(
      <Screen scrollable={false} contentInset="none">
        <CenteredPageHeader title={t('send.result.pageTitle')} backLabel={t('common.back')} onBack={leave} />
        <TransactionResult
          layout="inline-status"
          tone={status === 'submitted' ? 'success' : status === 'uncertain' ? 'unverified' : 'failed'}
          title={t('claimable.result.' + status)}
          subtitle={t('claimable.resultAdvice')}
          details={hash ? [{ label: t('claimable.hash'), value: hash }] : []}
          actions={status === 'uncertain' && hash ? [
            { label: t('claimable.checkStatus'), disabled: submitting, onPress: () => void checkStatus() },
          ] : []}
          notice={operationError || undefined}
          primaryAction={{ label: t('claimable.done'), onPress: leave }}
        />
      </Screen>,
    );
  }

  const renderRow = (row: Display) => {
    const availability = availabilityText(row, t);
    const timing = timingText(row, t);
    const issuer = !discreet && row.asset.kind === 'credit' ? assetSubtitle(row.asset) : undefined;
    const direct = row.risk === 'SAFE' && eligible(row) && !hideBalances;
    return (
      <View key={'item-' + row.id} style={styles.rowContainer}>
      <Pressable key={row.id}
        accessibilityRole="button"
        accessibilityLabel={[
          row.asset.code,
          hideBalances ? t('home.privacy.balanceHidden') : stripAmountPadding(row.amount),
          availability,
          timing,
          issuer && row.asset.kind === 'credit' ? row.asset.issuer : undefined,
        ].filter(Boolean).join(' ')}
        onPress={() => {
          if (active) {
            setOperationError('');
            setTechnicalOpen(false);
            if (row.risk === 'SAFE' && eligible(row) && !hideBalances) void prepare(row);
            else setSelectedId(row.id);
          }
        }}
        style={({ pressed }) => [
          styles.claimableRow, styles.rowBody,
          row.risk === 'SUSPECT' ? styles.suspectRow : undefined,
          pressed ? styles.disabled : undefined,
        ]}
      >
        <View style={styles.avatar}>
          <TokenAssetIcon asset={row.asset} active={active} size={36} />
        </View>
        <View style={styles.rowBody}>
          <Text numberOfLines={1} style={styles.assetCode}>
            {row.asset.code}
          </Text>
          {row.asset.kind === 'credit' && discreet ? null : (
            <Text numberOfLines={issuer ? issuer.numberOfLines : 1} style={styles.issuer}>
              {issuer?.text ?? t('claimable.nativeIssuer')}
            </Text>
          )}
        </View>
        <View style={styles.amountColumn}>
          <Text numberOfLines={1} style={styles.amount}>
            {hideBalances ? '••••' : stripAmountPadding(row.amount)}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.state,
              row.availability === 'claimable'
                ? styles.safe
                : row.availability === 'locked'
                  ? styles.locked
                  : styles.warning,
            ]}
          >
            {availability}
          </Text>
          {timing ? <Text style={styles.timing}>{timing}</Text> : null}
        </View>
      </Pressable>
      {direct ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('claimable.details')} style={styles.button}
          onPress={() => { if (active && flow.kind === 'list') { setTechnicalOpen(false); setSelectedId(row.id); } }}>
          <AppIcon name="chevronRight" size={18} />
        </Pressable>
      ) : null}
      </View>
    );
  };
  const listContent = (
    <>
      {flow.kind === 'list' && operationError && !selected ? <Text accessibilityRole="alert" style={styles.error}>{operationError}</Text> : null}
      {dataStale && data ? <Text style={styles.error}>{t('claimable.stale')}</Text> : null}
      {loadError && !data ? <Text style={styles.error}>{t('claimable.loadError')}</Text> : null}
      {active && data && loading === 'manual' ? (
        <ActivityIndicator accessibilityLabel={t('common.loading')} color={theme.colors.actionPrimary} />
      ) : null}
      {active && !data && (loading || !loadError) ? <ListLoadingPlaceholder title={t('common.loading')} /> : null}
      {data && displayed.length === 0 ? <Text style={styles.helper}>{t('claimable.empty')}</Text> : null}
      {safe.map(renderRow)}
      {suspect.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: suspectsOpen }}
          style={[styles.section, styles.suspectSection]}
          onPress={() => setSuspectsOpen(value => !value)}
        >
          <Text style={[styles.sectionTitle, styles.suspectSectionText]}>
            {t('claimable.suspect') + ' (' + suspect.length + ')'}
          </Text>
          <AppIcon name={suspectsOpen ? 'chevronUp' : 'chevronDown'} size={16} color={theme.colors.warning} />
        </Pressable>
      ) : null}
      {suspectsOpen ? suspect.map(renderRow) : null}
      {spam.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: spamOpen }}
          style={[styles.section, styles.spamSection]}
          onPress={() => setSpamOpen(value => !value)}
        >
          <Text style={styles.sectionTitle}>{t('claimable.spam') + ' (' + spam.length + ')'}</Text>
          <AppIcon name={spamOpen ? 'chevronUp' : 'chevronDown'} size={16} color={theme.colors.textSecondary} />
        </Pressable>
      ) : null}
      {spamOpen ? spam.slice(0, spamCount).map(renderRow) : null}
      {spamOpen && spamCount < spam.length ? (
        <NativeButton
          label={t('claimable.viewMore')}
          variant="secondary"
          onPress={() => setSpamCount(value => value + 20)}
        />
      ) : null}
    </>
  );
  const selectedTiming = selected && timingText(selected, t);
  const details = selected ? (
    <BottomSheet
      visible
      variant="content"
      presentationKey={selected.id}
      title={t('claimable.details')}
      closeLabel={t('common.close')}
      onClose={() => {
        setSelectedId(undefined);
        setTechnicalOpen(false);
      }}
    >
      <ScrollView style={bottomSheetContentScrollStyle} contentContainerStyle={styles.dialogContent}>
        <View style={styles.detailPrimary}>
          <View style={styles.detailHero}>
            <View style={styles.detailAvatar}>
              <TokenAssetIcon asset={selected.asset} active={active} size={52} />
            </View>
            <Text selectable style={styles.detailAmount}>
              {stripAmountPadding(selected.amount)} <Text style={styles.detailUnit}>{selected.asset.code}</Text>
            </Text>
            <Text
              accessibilityLabel={selected.asset.kind === 'credit' ? selected.asset.issuer : undefined}
              numberOfLines={selectedIssuer ? selectedIssuer.numberOfLines : 1}
              style={styles.issuer}
            >
              {selectedIssuer?.text ?? t('claimable.nativeIssuer')}
            </Text>
            {selected.risk !== 'SAFE' ? (
              <Text style={styles.warning}>{t('claimable.risk.' + selected.risk)}</Text>
            ) : null}
          </View>
          <View
            style={[
              styles.statusChip,
              selected.availability === 'claimable'
                ? styles.statusReady
                : selected.availability === 'locked'
                  ? styles.statusLocked
                  : selected.availability === 'unclaimable'
                    ? styles.statusUnclaimable
                    : styles.statusUnknown,
            ]}
          >
            <AppIcon
              name={selected.availability === 'claimable' ? 'check' : selected.availability === 'locked' ? 'clock' : 'warning'}
              size={16}
            />
            <Text style={styles.statusChipText}>{availabilityText(selected, t)}</Text>
          </View>
          <View style={styles.claimAction}>
            <NativeButton label={t('claimable.claim')} disabled={!canClaim} onPress={() => void prepare(selected)} />
          </View>
        </View>
        {selectedTiming || selected.availability === 'unknown' ? (
          <View style={styles.statusExplanation}>
            {selectedTiming ? <Text style={styles.warning}>{selectedTiming}</Text> : null}
            {selected.availability === 'unknown' ? <Text style={styles.warning}>{t('claimable.unknownReason')}</Text> : null}
          </View>
        ) : null}
        {selected.risk !== 'SAFE' ? <Text style={styles.error}>{t('claimable.caution')}</Text> : null}
        {selected.riskFlags.length ? <Text style={styles.helper}>{selected.riskFlags.join(' · ')}</Text> : null}
        {dataStale ? <Text style={styles.error}>{t('claimable.stale')}</Text> : null}
        {operationError ? <Text style={styles.error}>{operationError}</Text> : null}
        {selected.risk === 'SUSPECT' || selected.risk === 'SPAM' ? (
          <NativeButton
            label={selected.risk === 'SPAM' ? t('claimable.restore') : t('claimable.markSpam')}
            variant="secondary"
            onPress={() => markSpam(selected, selected.risk !== 'SPAM')}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: technicalOpen }}
          onPress={() => setTechnicalOpen(value => !value)}
          style={styles.technicalToggle}
        >
          <Text style={styles.sectionTitle}>{t('claimable.technicalDetails')}</Text>
          <AppIcon name={technicalOpen ? 'chevronUp' : 'chevronDown'} size={16} color={theme.colors.textSecondary} />
        </Pressable>
        {technicalOpen ? (
          <View style={styles.technicalDetails}>
            <ClaimablePair styles={styles} label={t('claimable.balanceId')} value={selected.id} />
            <ClaimablePair styles={styles} label={t('claimable.status')} value={availabilityText(selected, t)} />
            <ClaimablePair styles={styles} label={t('claimable.risk')} value={t('claimable.risk.' + selected.risk)} />
            <ClaimablePair styles={styles} label={t('claimable.sponsor')} value={selected.sponsor || '—'} />
            <ClaimablePair
              styles={styles}
              label={t('claimable.issuer')}
              value={selected.asset.kind === 'credit' ? selected.asset.issuer : t('claimable.nativeIssuer')}
            />
            {selected.ledgerTime ? (
              <ClaimablePair styles={styles} label={t('claimable.ledgerTime')} value={selected.ledgerTime} />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </BottomSheet>
  ) : null;

  return (
    <View style={styles.embeddedList}>
      {listContent}
      {details}
      {renderReview()}
    </View>
  );
}

function ClaimablePair({
  label,
  value,
  styles,
  publicIdentity = false,
  forceFull = false,
}: Readonly<{ label: string; value: string; styles: ReturnType<typeof createClaimableStyles>; publicIdentity?: boolean; forceFull?: boolean }>) {
  return (
    <View style={styles.pair}>
      <Text style={styles.label}>{label}</Text>
      {publicIdentity ? <ReviewPublicValue value={value} style={styles.value} inRow forceFull={forceFull} /> : (
        <Text selectable style={styles.value}>{value}</Text>
      )}
    </View>
  );
}
