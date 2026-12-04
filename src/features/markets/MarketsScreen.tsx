import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import { AssetPicker } from '@features/assets/AssetPicker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { AccountRecord } from '@capabilities/account/types';
import { poolWithdrawalPresetAmount, poolWithdrawalPresets } from '@capabilities/liquidity-pool/exitPolicy';
import type { Markets } from '@capabilities/markets/createMarkets';
import type { Asset, MarketRequest, MarketReview, Offer } from '@capabilities/markets/types';
import { editPrice, editPriceText, offerLiabilities } from '@capabilities/sdex/offerPolicy';
import { amount, assetKey } from '@capabilities/stellar/classicAmounts';
import { TransactionResult } from '@ui/components/TransactionResult';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NativeButton } from '@ui/components/NativeButton';
import { findReviewValueCollisions, hasReviewValueCollision, ReviewDetails, ReviewPublicValue, reviewNetworkLabel } from '@ui/components/ReviewDetails/ReviewDetails';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useAppTheme, useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './styles';

type Data = Awaited<ReturnType<Markets['list']>>;
type ListScope = Readonly<{ key: string; product: Markets }>;
type ListTrigger = 'passive' | 'manual' | 'reconcile';
type ListState = ListScope & { data?: Data; pending?: 'initial' | 'manual'; failed?: true };
type ListRequest = ListScope & { trigger: ListTrigger; queued: boolean };

function sameListScope(previous: ListScope | undefined, next: ListScope): boolean {
  return previous?.key === next.key && previous.product === next.product;
}
type Position = Data['positions'][number];
type Result = Readonly<{ status: string; hash?: string; code?: string }>;
type Flow =
  | { kind: 'list' }
  | { kind: 'pool'; position: Position }
  | { kind: 'offer'; offer?: Offer; stale?: boolean }
  | { kind: 'review'; review: MarketReview }
  | { kind: 'result'; result: Result };
type Props = Readonly<{
  account: AccountRecord;
  product: Markets;
  selectionRevision: number;
  captureSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  kind: 'orders' | 'pools';
  active: boolean;
  discreet?: boolean;
  canSign: boolean;
  invalidationRevision: number;
  refreshSignal?: number;
  isCurrentAccount: () => boolean;
  onRecover: () => Promise<unknown>;
  onBack?: () => void;
}>;
function assetCode(asset: Parameters<typeof assetKey>[0]): string {
  return asset.kind === 'native' ? 'XLM' : asset.code;
}
const technicalReviewFacts = new Set(['poolId', 'snapshot', 'ledger']);
const publicReviewFacts = new Set(['poolId', 'sponsor', 'base', 'counter', 'selling', 'buying', 'assetA', 'assetB']);
const summaryReviewFacts = new Set(['action', 'side', 'mode', 'amount', 'shares', 'selling', 'buying', 'assetA', 'assetB']);
const knownErrors = new Set([
  'invalid_request',
  'slippage_out_of_range',
  'pool_not_found',
  'pool_state_unavailable',
  'pool_state_stale',
  'pool_share_trustline_missing',
  'insufficient_pool_shares',
  'receiving_trustline_missing',
  'receiving_capacity_insufficient',
  'withdrawal_too_small',
  'under_minimum',
  'close_requires_full_exit',
  'pool_identity_mismatch',
  'insufficient_fee',
  'insufficient_source',
  'not_authorized',
  'offer_not_found',
  'offer_state_changed',
  'watch_only',
  'unsupported_signer',
]);
export function MarketsScreen({
  account,
  product,
  selectionRevision,
  captureSession,
  kind,
  active: foreground,
  discreet = false,
  canSign,
  invalidationRevision,
  refreshSignal = 0,
  isCurrentAccount,
  onRecover,
  onBack,
}: Props) {
  const { t, formatNumber } = useLocalization();
  const styles = useThemedStyles(createStyles),
    theme = useAppTheme();
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const active = foreground && focused && appActive && isCurrentAccount();
  const activeRef = useRef(active);
  activeRef.current = active;
  const epoch = useRef(0),
    running = useRef(false);
  const readScopeKey = JSON.stringify([account.id, account.address, account.networkId, kind, selectionRevision]);
  const currentReadScope = useRef({ key: readScopeKey, product, isCurrentAccount });
  currentReadScope.current = { key: readScopeKey, product, isCurrentAccount };
  const latestList = useRef<ListState | undefined>(undefined);
  const readRequest = useRef<ListRequest | undefined>(undefined);
  const lastRefreshSignal = useRef(refreshSignal);
  const reviewSession = useRef<(() => boolean) | undefined>(undefined);
  const password = useRef<PassphraseInputHandle>(null);
  const [present, setPresent] = useState(false);
  const { ticket, open: openAuthorization, clear: clearAuthorization, owns: ownsAuthorization } = useReviewAuthorization(password, setPresent);
  const [busy, setBusy] = useState(false);
  const [listState, setListState] = useState<ListState>();
  const scopedList = sameListScope(listState, currentReadScope.current) ? listState : undefined;
  const data = scopedList?.data;
  const coldLoading = scopedList?.pending === 'initial' || (!scopedList && active);
  const manualLoading = scopedList?.pending === 'manual';
  const [flow, setFlow] = useState<Flow>({ kind: 'list' });
  const displayedReview = useRef<MarketReview | undefined>(undefined);
  displayedReview.current = flow.kind === 'review' ? flow.review : undefined;
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(''),
    [price, setPrice] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('sell');
  const [base, setBase] = useState<Asset>({ kind: 'native' }),
    [counter, setCounter] = useState<Asset>();
  const [all, setAll] = useState(true),
    [close, setClose] = useState(false),
    [slippage, setSlippage] = useState('50');
  const retire = useCallback(() => {
    activeRef.current = false;
    epoch.current += 1;
    readRequest.current = undefined;
    running.current = false;
    reviewSession.current = undefined;
    clearAuthorization();
  }, [clearAuthorization]);
  useFocusEffect(useCallback(() => () => retire(), [retire]));
  useEffect(() => {
    epoch.current += 1;
    reviewSession.current = undefined;
    running.current = false;
    clearAuthorization();
    setBusy(false);
    setError('');
    setFlow(current => (current.kind === 'result' ? current : { kind: 'list' }));
  }, [selectionRevision, clearAuthorization]);
  useEffect(() => () => retire(), [retire]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      const review = displayedReview.current;
      if (next === 'inactive' && review && product.isBiometricSigning?.(review)) return;
      if (next !== 'active') retire();
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, [product, retire]);
  const reset = () => {
    epoch.current += 1;
    running.current = false;
    reviewSession.current = undefined;
    clearAuthorization();
    setBusy(false);
    setError('');
    setFlow({ kind: 'list' });
  };
  const refresh = useCallback(function loadList(trigger: ListTrigger = 'passive') {
    const scope = { key: readScopeKey, product };
    const isCurrent = () =>
      activeRef.current && sameListScope(currentReadScope.current, scope) && currentReadScope.current.isCurrentAccount();
    if (!isCurrent()) return;
    const existing = readRequest.current;
    if (existing && sameListScope(existing, scope)) {
      // Shared account invalidations must not interrupt a manual request. Coalesce
      // intervening invalidations into one follow-up after this owner settles.
      if (trigger === 'passive' || existing.trigger === 'manual') {
        if (trigger !== 'manual') existing.queued = true;
        return;
      }
    }
    const request: ListRequest = { ...scope, trigger, queued: false };
    readRequest.current = request;
    const owns = () => readRequest.current === request && isCurrent();
    const publish = (value: ListState) => {
      latestList.current = value;
      setListState(value);
    };
    const prior = sameListScope(latestList.current, scope) ? latestList.current : undefined;
    const pending = trigger === 'manual' ? 'manual' : prior?.data ? undefined : 'initial';
    if (!prior || prior.pending !== pending) publish({ ...scope, data: prior?.data, failed: prior?.failed, pending });

    void Promise.resolve()
      .then(() => (owns() ? product.list(account.id, kind) : undefined))
      .then(value => {
        if (!value || !owns()) return;
        const current = latestList.current;
        const unchanged = current?.data && JSON.stringify(current.data) === JSON.stringify(value);
        if (unchanged && !current.pending && !current.failed) return;
        publish({ ...scope, data: unchanged ? current.data : value });
      })
      .catch(() => {
        if (!owns()) return;
        // A passive failure must not displace the last verified list or move
        // the rows underneath the user. An explicit failed refresh is visible.
        if (pending) publish({ ...scope, data: prior?.data, failed: true });
      })
      .finally(() => {
        if (readRequest.current !== request) return;
        readRequest.current = undefined;
        if (request.queued && isCurrent()) loadList('passive');
      });
  }, [account.id, kind, product, readScopeKey]);
  useEffect(() => {
    if (!active) {
      retire();
      setBusy(false);
      setPresent(false);
      setFlow(current => (current.kind === 'result' ? current : { kind: 'list' }));
      return;
    }
    activeRef.current = true;
    const trigger = lastRefreshSignal.current === refreshSignal ? 'passive' : 'manual';
    lastRefreshSignal.current = refreshSignal;
    refresh(trigger);
  }, [active, invalidationRevision, refresh, refreshSignal, retire]);
  const onError = (failure: unknown) => {
    const code = failure instanceof Error ? failure.message : '';
    setError(knownErrors.has(code) ? 'market.error.' + code : 'market.error.general');
  };
  async function prepare(request: MarketRequest) {
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    const lease = ++epoch.current;
    const current = captureSession(() => activeRef.current && isCurrentAccount() && lease === epoch.current);
    try {
      const review = await product.prepare(account.id, request, current);
      if (current()) {
        clearAuthorization();
        reviewSession.current = current;
        setFlow({ kind: 'review', review });
      }
    } catch (failure) {
      if (current()) {
        if (request.kind === 'offer' && request.action === 'update' && failure instanceof Error &&
            ['offer_state_changed', 'offer_not_found'].includes(failure.message)) {
          setFlow(previous => previous.kind === 'offer' ? { ...previous, stale: true } : previous);
        } else {
          onError(failure);
        }
      }
    } finally {
      if (lease === epoch.current && activeRef.current) {
        running.current = false;
        setBusy(false);
        if (!current()) {
          setFlow({ kind: 'list' });
          setError('market.selectionChanged');
        }
      }
    }
  }
  const reviewExpired = (review: MarketReview) =>
    review.expiresAtUnixSeconds !== undefined && Date.now() >= review.expiresAtUnixSeconds * 1000;
  const expireReview = () => {
    reset();
    setError('passphrase.review.expired');
  };
  function beginAuthorization(review: MarketReview, presentedEpoch: number) {
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current || presentedEpoch !== epoch.current)
      return;
    if (!reviewSession.current?.()) {
      reset();
      setError('market.selectionChanged');
      return;
    }
    if (reviewExpired(review)) {
      expireReview();
      return;
    }
    setError('');
    if (product.biometricOffered?.(review)) void submit(review, presentedEpoch, undefined, true);
    else openAuthorization();
  }
  async function submit(review: MarketReview, presentedEpoch: number, authorization: symbol | undefined, biometric = false) {
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current ||
        presentedEpoch !== epoch.current || (!biometric && !ownsAuthorization(authorization))) return;
    const current = reviewSession.current;
    if (!current || !current()) {
      reset();
      setError('market.selectionChanged');
      return;
    }
    if (reviewExpired(review)) {
      expireReview();
      return;
    }
    const passphrase = biometric ? undefined : password.current?.consume();
    if (!biometric && !passphrase) return;
    setPresent(false);
    running.current = true;
    setBusy(true);
    setError('');

    try {
      const action = review.facts.find(fact => fact.key === 'action')?.value;
      const reason = review.operation.type === 'exit' ? 'market.exit'
        : action === 'cancel' ? 'market.cancelOffer' : action === 'update' ? 'market.update' : 'market.create';
      const result = biometric
        ? await product.submit(review, undefined, current, t(reason))
        : await product.submit(review, passphrase, current);
      if (current()) {
        if (result.status === 'passphrase-required') {
          if (biometric) openAuthorization();
          else setError('market.error.general');
        }
        else {
          epoch.current += 1;
          reviewSession.current = undefined;
          running.current = false;
          setBusy(false);
          clearAuthorization();
          setFlow({
            kind: 'result',
            result: {
              status: result.status,
              ...('hash' in result
                ? { hash: result.hash }
                : 'transactionHash' in result
                  ? { hash: result.transactionHash }
                  : {}),
              ...('resultCode' in result ? { code: result.resultCode } : {}),
            },
          });
        }
      }
    } catch (failure) {
      if (current()) {
        if (biometric) {
          reset();
          if (isWalletBiometricCancellation(failure)) return;
        }
        onError(failure);
      }
    } finally {
      if (presentedEpoch === epoch.current && activeRef.current) {
        running.current = false;
        setBusy(false);
        if (!current()) {
          clearAuthorization();
          setFlow({ kind: 'list' });
          setError('market.selectionChanged');
        }
      }
    }
  }
  const value = (label: string, text: string) => (
    <View key={label} style={styles.field}>
      <Text style={styles.label}>{t('market.' + label)}</Text>
      <Text selectable style={styles.text}>
        {text}
      </Text>
    </View>
  );
  const reviewValueCollisions = findReviewValueCollisions(
    flow.kind === 'review' ? [
      flow.review.source,
      ...flow.review.facts.filter(fact => publicReviewFacts.has(fact.key)).map(fact => fact.value),
    ] : [],
  );
  const reviewFact = (fact: MarketReview['facts'][number]) => {
    const text = fact.key === 'operations'
      ? t('market.op.' + fact.value)
      : fact.value === 'keep' || fact.value === 'close' || fact.value === 'all' ||
          fact.value === 'exact_shares' || fact.key === 'action' || fact.key === 'side'
        ? t('market.' + fact.value)
        : fact.value;
    return (
      <View key={fact.key} style={styles.reviewRow}>
        <Text style={styles.reviewLabel}>{t('market.' + fact.key)}</Text>
        {publicReviewFacts.has(fact.key) ? (
          <ReviewPublicValue
            value={text}
            style={styles.reviewValue}
            inRow
            forceFull={hasReviewValueCollision(text, reviewValueCollisions)}
          />
        ) : (
          <Text selectable style={styles.reviewValue}>{text}</Text>
        )}
      </View>
    );
  };
  const decimal = (label: string, text: string, change: (value: string) => void, unit?: string) => (
    <View style={styles.field}>
      <Text style={styles.label}>{t('market.' + label)}{unit ? ' (' + unit + ')' : ''}</Text>
      <TextInput
        accessibilityLabel={t('market.' + label)}
        accessibilityHint={unit}
        editable={!busy}
        keyboardType="decimal-pad"
        autoCorrect={false}
        value={text}
        onChangeText={change}
        style={styles.input}
      />
    </View>
  );
  const choose = (label: string, selected: boolean, action: () => void) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: busy }}
      disabled={busy}
      onPress={action}
      style={[styles.card, selected ? styles.selected : undefined]}
    >
      <Text style={styles.text}>{t('market.' + label)}</Text>
    </Pressable>
  );
  const openOffer = (offer?: Offer) => {
    reset();
    setQuantity(offer?.amount ?? '');
    setPrice(offer ? editPriceText(offer.price) : '');
    setSide('sell');
    setBase(offer?.selling ?? data?.balances[0]?.asset ?? { kind: 'native' });
    setCounter(offer?.buying ?? data?.balances[1]?.asset);
    setFlow({ kind: 'offer', ...(offer ? { offer } : {}) });
  };
  async function reloadOffer(offer: Offer, editorEpoch: number) {
    const scope = { key: readScopeKey, product };
    const ownsScope = () =>
      activeRef.current && sameListScope(currentReadScope.current, scope) && currentReadScope.current.isCurrentAccount();
    if (editorEpoch !== epoch.current || running.current || !ownsScope()) return;
    running.current = true;
    setBusy(true);
    const lease = ++epoch.current;
    const current = captureSession(() => lease === epoch.current && ownsScope());
    try {
      const fresh = await product.readOwnedOffer(account.id, offer.id);
      if (current()) openOffer(fresh);
    } catch (failure) {
      if (current()) onError(failure);
    } finally {
      if (lease === epoch.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  const shownAmount = (text: string) => (formatNumber ? formatNumber(text, 7) : text);
  const poolDetails = flow.kind === 'pool' ? flow.position : undefined;
  const offerDetails = flow.kind === 'offer' ? flow.offer : undefined;
  let counterEstimate: string | undefined;
  if (offerDetails) {
    try {
      counterEstimate = amount(offerLiabilities('sell', quantity.trim(), editPrice(price.trim(), offerDetails)).buying);
    } catch {
      // The user can temporarily leave either input blank or enter an incomplete decimal.
    }
  }
  const resultHash = flow.kind === 'result' ? flow.result.hash : undefined;
  function closeResult() {
    reset();
    refresh('reconcile');
  }
  async function checkOriginalResult(hash: string, lease: number) {
    const current = captureSession(() => activeRef.current && epoch.current === lease);
    if (!current() || !isCurrentAccount() || running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await onRecover();
      if (!current() || !isCurrentAccount()) return;
      const outcome = product.outcome(hash);
      if (outcome === 'confirmed' || outcome === 'rejected')
        setFlow({ kind: 'result', result: { status: outcome === 'confirmed' ? 'submitted' : 'rejected', hash } });
    } catch (failure) {
      if (current()) onError(failure);
    } finally {
      if (current()) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  const presentedEpoch = epoch.current;
  const content = (
    <>
      {onBack ? null : <Text style={styles.heading}>{t('market.' + kind)}</Text>}
      {!canSign ? <Text style={styles.label}>{t('market.readOnly')}</Text> : null}
      {coldLoading || (!onBack && manualLoading) ? <ActivityIndicator color={theme.colors.actionPrimary} /> : null}
      {flow.kind === 'list' && scopedList?.failed ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('market.loadError')}
        </Text>
      ) : null}
      {flow.kind === 'list' && error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(error)}
        </Text>
      ) : null}
      {kind === 'orders' ? (
        <NativeButton label={t('market.create')} disabled={!active || !canSign || !data} onPress={() => openOffer()} />
      ) : null}
      {data && (kind === 'orders' ? data.offers.length === 0 : data.positions.length === 0) ? (
        <Text style={styles.label}>{t('market.empty')}</Text>
      ) : null}
      {kind === 'orders'
        ? data?.offers.map(offer => (
            <Pressable
              key={offer.id}
              accessibilityRole="button"
              disabled={!active}
              onPress={() => openOffer(offer)}
              style={styles.card}
            >
              <Text style={styles.text}>{assetKey(offer.selling) + ' → ' + assetKey(offer.buying)}</Text>
              <Text style={styles.text}>{shownAmount(offer.amount) + ' · ' + offer.price.n + '/' + offer.price.d}</Text>
              <Text style={styles.label}>{t('market.offerId') + ': ' + offer.id}</Text>
            </Pressable>
          ))
        : data?.positions.map(position => (
            <Pressable
              key={position.id}
              accessibilityRole="button"
              disabled={!active}
              onPress={() => {
                reset();
                setAll(true);
                setClose(false);
                setQuantity('');
                setSlippage('50');
                setFlow({ kind: 'pool', position });
              }}
              style={styles.card}
            >
              <Text style={styles.text}>
                {discreet
                  ? position.pool
                    ? assetCode(position.pool.assetA) + ' / ' + assetCode(position.pool.assetB)
                    : t('market.pools')
                  : position.pool ? assetKey(position.pool.assetA) + ' / ' + assetKey(position.pool.assetB) : position.id}
              </Text>
              <Text style={styles.text} accessibilityLabel={discreet ? t('home.privacy.balanceHidden') : undefined}>
                {t('market.shares') + ': ' + (discreet ? '••••' : shownAmount(position.shares))}
              </Text>
              {position.underlyingA === undefined || position.underlyingB === undefined ? (
                <Text style={styles.error}>{t('market.poolUnavailable')}</Text>
              ) : discreet ? null : (
                <Text style={styles.label}>
                  {shownAmount(position.underlyingA) + ' / ' + shownAmount(position.underlyingB)}
                </Text>
              )}
            </Pressable>
          ))}
    </>
  );
  return (
    <>
      {onBack ? (
        <Screen scrollable={false} contentInset="none">
          <CenteredPageHeader
            backLabel={t('common.back')}
            title={t('market.' + kind)}
            onBack={onBack}
            action={{
              label: t('market.refresh'),
              onPress: () => refresh('manual'),
              disabled: !active || coldLoading,
              busy: manualLoading,
            }}
          />
          <ScrollView contentContainerStyle={styles.pageContent}>
            <View style={styles.content}>{content}</View>
          </ScrollView>
        </Screen>
      ) : (
        <View style={styles.content}>{content}</View>
      )}
      {active && flow.kind === 'result' ? (
        <Modal visible animationType="slide" onRequestClose={closeResult}>
          <Screen scrollable={false} contentInset="none">
            <TransactionResult
              tone={flow.result.status === 'submitted' ? 'success' : flow.result.status === 'uncertain' ? 'unverified' : 'failed'}
              title={t('market.status.' + flow.result.status)}
              subtitle={t(flow.result.status === 'uncertain' ? 'market.uncertainAdvice' :
                flow.result.status === 'rejected' ? (flow.result.code && knownErrors.has(flow.result.code) ?
                  'market.error.' + flow.result.code : 'market.rejectedAdvice') : 'market.result')}
              details={flow.result.hash ? [{ label: t('market.hash'), value: flow.result.hash }] : []}
              actions={flow.result.status === 'uncertain' && resultHash ? [{
                label: t('market.check'), disabled: busy,
                onPress: () => void checkOriginalResult(resultHash, presentedEpoch),
              }] : []}
              notice={error ? t(error) : undefined}
              primaryAction={{ label: t('common.close'), onPress: closeResult }}
            />
          </Screen>
        </Modal>
      ) : active && flow.kind !== 'list' ? (
        <Modal
          visible
          animationType="slide"
          onRequestClose={() => {
            if (flow.kind !== 'review' || (!running.current && ticket === undefined)) reset();
          }}
        >
          <Screen
            scrollable={false}
            title={t(
              'market.' +
                (flow.kind === 'review'
                  ? 'review'
                  : flow.kind === 'pool'
                      ? 'poolDetails'
                      : 'orderDetails'),
            )}
          >
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
            >
              {busy ? <ActivityIndicator color={theme.colors.actionPrimary} /> : null}
              {poolDetails ? (
                <>
                  {value('poolId', poolDetails.id)}
                  {value('shares', shownAmount(poolDetails.shares))}
                  {poolDetails.pool ? (
                    <>
                      {value('assetA', assetKey(poolDetails.pool.assetA))}
                      {value('assetB', assetKey(poolDetails.pool.assetB))}
                      {value(
                        'shareOfPool',
                        (poolDetails.ownership.belowPrecision ? '<' : '') +
                          shownAmount(poolDetails.ownership.percent) + '%',
                      )}
                      {value('ownedUnderlyingA', shownAmount(poolDetails.underlyingA) + ' ' + assetCode(poolDetails.pool.assetA))}
                      {value('ownedUnderlyingB', shownAmount(poolDetails.underlyingB) + ' ' + assetCode(poolDetails.pool.assetB))}
                      {value('poolReserveA', shownAmount(poolDetails.pool.reserveA) + ' ' + assetCode(poolDetails.pool.assetA))}
                      {value('poolReserveB', shownAmount(poolDetails.pool.reserveB) + ' ' + assetCode(poolDetails.pool.assetB))}
                    </>
                  ) : (
                    <Text style={styles.error}>{t('market.poolUnavailable')}</Text>
                  )}
                  <Text style={styles.label}>{t('market.liveWarning')}</Text>
                  <View style={styles.row}>
                    {choose('all', all, () => setAll(true))}
                    {choose('partial', !all, () => {
                      setAll(false);
                      setClose(false);
                    })}
                  </View>
                  {poolDetails.pool && canSign ? (
                    <>
                      <Text style={styles.label}>{t('market.withdrawalPresets')}</Text>
                      <View style={styles.row}>
                        {poolWithdrawalPresets.map(percent => {
                          const shares = poolWithdrawalPresetAmount(poolDetails.shares, percent);
                          return (
                            <NativeButton
                              key={percent}
                              label={`${percent}%`}
                              variant="secondary"
                              size="sm"
                              disabled={busy || !shares}
                              onPress={() => {
                                if (!shares) return;
                                setAll(percent === 100);
                                setQuantity(percent === 100 ? '' : shares);
                                if (percent !== 100) setClose(false);
                              }}
                            />
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                  {!all ? decimal('shares', quantity, setQuantity) : null}
                  {decimal('slippage', slippage, setSlippage)}
                  <Text style={styles.label}>{t('market.slippageHint')}</Text>
                  <View style={styles.row}>
                    <Text style={styles.text}>{t('market.closeLine')}</Text>
                    <Switch
                      accessibilityLabel={t('market.closeLine')}
                      disabled={!all || busy}
                      value={close}
                      onValueChange={setClose}
                    />
                  </View>
                  <Text style={styles.label}>{t('market.closeWarning')}</Text>
                  <NativeButton
                    label={t('market.exit')}
                    disabled={!canSign || busy}
                    onPress={() =>
                      prepare({
                        kind: 'exit',
                        poolId: poolDetails.id,
                        mode: all ? 'all' : 'exact_shares',
                        shares: quantity.trim(),
                        slippageBps: /^\d{1,4}$/.test(slippage.trim()) ? Number(slippage) : -1,
                        close,
                      })
                    }
                  />
                </>
              ) : null}
              {flow.kind === 'offer' ? (
                <>
                  {offerDetails ? (
                    <>
                      {value('offerId', offerDetails.id)}
                      {value('selling', assetKey(offerDetails.selling))}
                      {value('buying', assetKey(offerDetails.buying))}
                      {value('effectivePrice', `${offerDetails.price.n}/${offerDetails.price.d}`)}
                    </>
                  ) : (
                    <>
                      <Text style={styles.label}>{t('market.pairHint')}</Text>
                      <AssetPicker
                        label={t('market.base')}
                        balances={data?.balances ?? []}
                        selectedAsset={base.kind === 'native' ? { kind: 'native', code: 'XLM' } : base}
                        disabled={busy || !active}
                        onSelect={setBase}
                      />
                      <AssetPicker
                        label={t('market.counter')}
                        balances={data?.balances ?? []}
                        selectedAsset={counter?.kind === 'credit' ? counter : { kind: 'native', code: 'XLM' }}
                        disabled={busy || !active}
                        onSelect={setCounter}
                      />
                      <View style={styles.row}>
                        {choose('sell', side === 'sell', () => setSide('sell'))}
                        {choose('buy', side === 'buy', () => setSide('buy'))}
                      </View>
                    </>
                  )}
                  {decimal('amount', quantity, setQuantity, offerDetails && assetCode(offerDetails.selling))}
                  {decimal('price', price, setPrice, offerDetails &&
                    assetCode(offerDetails.buying) + '/' + assetCode(offerDetails.selling))}
                  {offerDetails ? value('estimatedCounterTotal', counterEstimate === undefined
                    ? '—' : shownAmount(counterEstimate) + ' ' + assetCode(offerDetails.buying)) : null}
                  {flow.stale && offerDetails ? (
                    <>
                      <Text accessibilityRole="alert" style={styles.error}>{t('market.editStale')}</Text>
                      <NativeButton
                        label={t('market.reloadOffer')}
                        disabled={busy || !active}
                        onPress={() => reloadOffer(offerDetails, presentedEpoch)}
                      />
                    </>
                  ) : null}
                  <Text style={styles.label}>{t('market.offerWarning')}</Text>
                  <NativeButton
                    label={t('market.' + (offerDetails ? 'update' : 'create'))}
                    disabled={!canSign || busy || !counter || flow.stale}
                    onPress={() => {
                      if (counter && !flow.stale)
                        prepare({
                          kind: 'offer',
                          action: offerDetails ? 'update' : 'create',
                          base,
                          counter,
                          side,
                          amount: quantity.trim(),
                          price: price.trim(),
                          ...(offerDetails ? { offerId: offerDetails.id, expectedOffer: offerDetails } : {}),
                        });
                    }}
                  />
                  {offerDetails ? (
                    <NativeButton
                      label={t('market.cancelOffer')}
                      variant="secondary"
                      disabled={!canSign || busy}
                      onPress={() =>
                        prepare({
                          kind: 'offer',
                          action: 'cancel',
                          base: offerDetails.selling,
                          counter: offerDetails.buying,
                          side: 'sell',
                          amount: '0',
                          price: '1',
                          offerId: offerDetails.id,
                        })
                      }
                    />
                  ) : null}
                </>
              ) : null}
              {flow.kind === 'review' ? (
                <>
                  <Text style={styles.label}>{t('market.reviewWarning')}</Text>
                  <View style={styles.card}>
                    {flow.review.facts.filter(fact => fact.key === 'action' || fact.key === 'side' || fact.key === 'mode').map(fact => (
                      <View key={fact.key}>
                        <Text style={styles.label}>{t('market.' + fact.key)}</Text>
                        <Text style={styles.heading}>{t('market.' + fact.value)}</Text>
                      </View>
                    ))}
                    {flow.review.facts.filter(fact => fact.key === 'amount' || fact.key === 'shares').map(fact => (
                      <View key={fact.key}>
                        <Text style={styles.label}>{t('market.' + fact.key)}</Text>
                        <Text selectable style={styles.heading}>{fact.value}</Text>
                      </View>
                    ))}
                    {flow.review.facts.filter(fact => ['selling', 'buying', 'assetA', 'assetB'].includes(fact.key)).map(reviewFact)}
                  </View>
                  <View style={styles.card}>
                    <View style={styles.reviewRow}>
                      <Text style={styles.reviewLabel}>{t('market.network')}</Text>
                      <Text style={styles.reviewValue}>{reviewNetworkLabel(flow.review.networkId)}</Text>
                    </View>
                    <View style={styles.reviewRow}>
                      <Text style={styles.reviewLabel}>{t('market.source')}</Text>
                      <ReviewPublicValue value={flow.review.source} style={styles.reviewValue} inRow forceFull={reviewValueCollisions.has(flow.review.source)} />
                    </View>
                    {flow.review.facts.filter(fact => !technicalReviewFacts.has(fact.key) &&
                      !summaryReviewFacts.has(fact.key)).map(reviewFact)}
                  </View>
                  {flow.review.facts.some(fact => technicalReviewFacts.has(fact.key)) ? (
                    <ReviewDetails>
                      {flow.review.facts.filter(fact => technicalReviewFacts.has(fact.key)).map(reviewFact)}
                    </ReviewDetails>
                  ) : null}
                </>
              ) : null}
              {error && ticket === undefined ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {t(error)}
                </Text>
              ) : null}
            </ScrollView>
            {flow.kind === 'review' ? (
              <PassphrasePrompt
                visible={ticket !== undefined}
                active={active && canSign}
                busy={busy}
                title={t('passphrase.prompt.title')}
                label={t('market.passphrase')}
                hint={t('market.passphraseHint')}
                confirmLabel={t('passphrase.prompt.sign')}
                cancelLabel={t('common.cancel')}
                inputRef={password}
                hasValue={present}
                error={error ? t(error) : undefined}
                expiresAtUnixMs={flow.review.expiresAtUnixSeconds === undefined ? undefined : flow.review.expiresAtUnixSeconds * 1000}
                onPresenceChange={value => {
                  if (ownsAuthorization(ticket)) setPresent(value);
                }}
                onConfirm={() => void submit(flow.review, presentedEpoch, ticket)}
                onCancel={() => {
                  if (!ownsAuthorization(ticket) || running.current) return;
                  clearAuthorization();
                  setError('');
                }}
                onExpire={() => {
                  if (!ownsAuthorization(ticket)) return;
                  // Do not discard a running submission; the capability retains its
                  // exact-XDR freshness and durable recovery checks.
                  if (!running.current) expireReview();
                }}
              />
            ) : null}
            <View style={styles.footer}>
              {flow.kind === 'review' ? (
                <NativeButton
                  label={t('passphrase.review.continue')}
                  disabled={busy || !canSign || !active || ticket !== undefined}
                  loading={busy}
                  loadingLabel={t('passphrase.review.submitting')}
                  onPress={() => beginAuthorization(flow.review, presentedEpoch)}
                />
              ) : null}
              <NativeButton
                label={t('common.close')}
                disabled={flow.kind === 'review' && (busy || ticket !== undefined)}
                onPress={() => {
                  reset();
                  refresh('reconcile');
                }}
                variant="secondary"
              />
            </View>
          </Screen>
        </Modal>
      ) : null}
    </>
  );
}
