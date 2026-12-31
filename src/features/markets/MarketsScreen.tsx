import { renderReviewedAccountCard } from '../contacts/ReviewedAccountCard';
import type { ContactBook } from '../contacts/contactBook';
import { bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { AppSwitch } from '@ui/components/AppSwitch';
import { formatDisplayAmount, stripAmountPadding } from '@ui/formatDisplayAmount';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import { AssetPicker } from '@features/assets/AssetPicker';
import { canDefaultReceive } from '@capabilities/balance/creditBalanceAvailability';
import { nativeAssetFirst, preferredCounterAsset } from '@features/assets/assetSelection';
import { TokenAssetIcon } from '@features/assets/TokenAssetIcon';
import { TokenAssetPair } from '@features/assets/TokenAssetPair';
import { AppIcon } from '@ui/components/AppIcon';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { AccountRecord } from '@capabilities/account/types';
import { poolWithdrawalPresetAmount, poolWithdrawalPresets } from '@capabilities/liquidity-pool/exitPolicy';
import { isCurrentOrderCache, ORDER_CACHE_AGE_MS, type CachedOrders } from '@capabilities/markets/orderCache';
import type { Markets } from '@capabilities/markets/createMarkets';
import type { Asset, MarketRequest, MarketReview, Offer, OfferExecution, OfferOperation } from '@capabilities/markets/types';
import { editPrice, editPriceText, offerLiabilities, offerOperation } from '@capabilities/sdex/offerPolicy';
import { amount, assetKey, stroops } from '@capabilities/stellar/classicAmounts';
import { TransactionResult } from '@ui/components/TransactionResult';
import { Screen } from '@ui/components';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { CenteredPageHeader, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NativeButton } from '@ui/components/NativeButton';
import { findReviewValueCollisions, hasReviewValueCollision, ReviewDetails, ReviewPublicValue, reviewNetworkLabel } from '@ui/components/ReviewDetails/ReviewDetails';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useAppTheme, useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './styles';
import { offerDisplayPrice } from './offerDisplayPrice';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { CopyAddressButton } from '../accounts/CopyAddressButton';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { OrderAssetFilter } from './OrderAssetFilter';
import { emptyOrderQuery, filterOpenOrders, type OrderListQuery } from './orderListQuery';
import { renderActivityAmount, renderActivityIdentity, renderActivityListItem } from '../activity/activityListItem';
import { createStyles as createActivityStyles } from '../activity/styles';

type Data = Awaited<ReturnType<Markets['list']>>;
type ListScope = Readonly<{ key: string; product: Markets }>;
type ListTrigger = 'passive' | 'manual' | 'reconcile';
type ListState = ListScope & { data?: Data; cached?: CachedOrders; pending?: 'initial' | 'manual'; failed?: true };
type ListRequest = ListScope & { trigger: ListTrigger; queued: boolean };

function orderNeedsReload(failure: unknown): boolean {
  return failure instanceof Error &&
    ['offer_state_changed', 'offer_not_found', 'offer_owner_mismatch'].includes(failure.message);
}

function sameListScope(previous: ListScope | undefined, next: ListScope): boolean {
  return previous?.key === next.key && previous.product === next.product;
}
type Position = Data['positions'][number];
type Result = Readonly<{ status: string; hash?: string; code?: string } & (
  | { previousSubmission: true; newOrder?: never }
  | { previousSubmission?: false; newOrder?: Readonly<{ scope: string; operation: OfferOperation }> }
)>;
type Flow =
  | { kind: 'list' }
  | { kind: 'pool'; position: Position }
  | { kind: 'offer'; offer?: Offer; stale?: boolean }
  | { kind: 'review'; review: MarketReview; newOrder?: boolean; previousOffer?: Offer; returnToEditor?: boolean }
  | { kind: 'result'; result: Result };
type Props = Readonly<{
  account: AccountRecord;
  contacts?: ContactBook;
  readFavoriteAssetKeys?: () => readonly string[];
  product: Markets;
  selectionRevision: number;
  captureSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  kind: 'orders' | 'pools';
  active: boolean;
  discreet?: boolean;
  hideBalances?: boolean;
  canSign: boolean;
  invalidationRevision: number;
  refreshSignal?: number;
  isCurrentAccount: () => boolean;
  onRecover: () => Promise<unknown>;
  copyPublicText?: (text: string) => Promise<void>;
  onBack?: () => void;
  hideListHeading?: boolean;
}>;
function assetCode(asset: Asset): string {
  return asset.kind === 'native' ? 'XLM' : asset.code;
}
function iconAsset(asset: Asset) {
  return asset.kind === 'native' ? { kind: 'native' as const, code: 'XLM' as const } : asset;
}
const amountFacts = new Set(['amount', 'shares', 'fee', 'expectedA', 'expectedB', 'minimumA', 'minimumB',
  'requestedPrice', 'requiredSelling', 'requiredBuying', 'remainingSelling', 'offerReserve', 'reserveReleased', 'sponsorReserveReleased']);
const orderSummaryFacts = new Set(['action', 'remainingSelling']);
const orderTechnicalFacts = new Set(['side', 'amount', 'base', 'counter', 'selling', 'buying', 'requestedPrice',
  'effectivePrice', 'operations', 'requiredSelling', 'requiredBuying', 'counterTotal']);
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
  contacts,
  readFavoriteAssetKeys,
  product,
  selectionRevision,
  captureSession,
  kind,
  active: foreground,
  discreet = false,
  hideBalances = discreet,
  canSign,
  invalidationRevision,
  refreshSignal = 0,
  isCurrentAccount,
  onRecover,
  copyPublicText,
  onBack,
  hideListHeading = false,
}: Props) {
  const { t, formatNumber } = useLocalization();
  const styles = useThemedStyles(createStyles),
    theme = useAppTheme();
  const activityStyles = useThemedStyles(createActivityStyles);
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
  const readRequest = useRef<ListRequest | undefined>(undefined);
  const lastRefreshSignal = useRef(refreshSignal);
  const reviewSession = useRef<(() => boolean) | undefined>(undefined);
  const password = useRef<PassphraseInputHandle>(null);
  const [present, setPresent] = useState(false);
  const { ticket, open: openAuthorization, clear: clearAuthorization, owns: ownsAuthorization } = useReviewAuthorization(password, setPresent);
  const [busy, setBusy] = useState(false);
  const [listState, setListState] = useState<ListState | undefined>(() => {
    if (!active || kind !== 'orders') return undefined;
    const snapshot = product.readCachedOrders?.(account.id, account.address);
    return snapshot ? { key: readScopeKey, product, cached: snapshot } : undefined;
  });
  const latestList = useRef(listState);
  const scopedList = sameListScope(listState, currentReadScope.current) ? listState : undefined;
  const data = scopedList?.data;
  const cached = scopedList?.cached && isCurrentOrderCache(scopedList.cached.savedAt, Date.now())
    ? scopedList.cached : undefined;
  const listedOffers = kind === 'orders' ? data?.offers ?? cached?.offers : undefined;
  const liveOrders = kind === 'orders' && data !== undefined && !scopedList?.failed;
  const coldLoading = !data && !cached && Boolean(scopedList?.pending || (!scopedList && active));
  const manualLoading = scopedList?.pending === 'manual';
  const [flow, setFlow] = useState<Flow>({ kind: 'list' });
  const displayedReview = useRef<MarketReview | undefined>(undefined);
  displayedReview.current = flow.kind === 'review' ? flow.review : undefined;
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(''),
    [price, setPrice] = useState('');
  const [counterQuantity, setCounterQuantity] = useState('');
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
    const cachedOrders = kind === 'orders' && !prior?.data
      ? prior?.cached ?? product.readCachedOrders?.(account.id, account.address) : undefined;
    const pending = trigger === 'manual' ? 'manual' : prior?.data || cachedOrders ? undefined : 'initial';
    if (!prior || prior.pending !== pending || prior.cached !== cachedOrders)
      publish({ ...scope, data: prior?.data, cached: cachedOrders, failed: prior?.failed, pending });

    void Promise.resolve()
      .then(() => (owns() ? product.list(account.id, kind) : undefined))
      .then(value => {
        if (!value || !owns()) return;
        if (kind === 'orders') product.rememberVerifiedOrders?.(account.id, account.address, value.offers);
        const current = latestList.current;
        const unchanged = current?.data && JSON.stringify(current.data) === JSON.stringify(value);
        if (unchanged && !current.pending && !current.failed) return;
        publish({ ...scope, data: unchanged ? current.data : value });
      })
      .catch(() => {
        if (!owns()) return;
        const current = latestList.current;
        // Keep the current snapshot for browsing, but retire its authority for
        // order actions even when a silent refresh was the one that failed.
        if (kind === 'orders') {
          if (!current?.failed || current.pending)
            publish({ ...scope, data: current?.data, cached: current?.cached, failed: true });
        } else if (pending) {
          publish({ ...scope, data: current?.data, failed: true });
        }
      })
      .finally(() => {
        if (readRequest.current !== request) return;
        readRequest.current = undefined;
        if (request.queued && isCurrent()) loadList('passive');
      });
  }, [account.address, account.id, kind, product, readScopeKey]);
  useEffect(() => {
    if (!cached) return;
    const timer = setTimeout(() => {
      const current = latestList.current;
      if (!current || current.cached !== cached || !sameListScope(current, currentReadScope.current)) return;
      const expired = { ...current, cached: undefined };
      latestList.current = expired;
      setListState(expired);
    }, Math.max(0, cached.savedAt + ORDER_CACHE_AGE_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [cached]);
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
    if (!activeRef.current || !isCurrentAccount() || !canSign || running.current ||
        presentedEpoch !== epoch.current ||
        !sameListScope(currentReadScope.current, { key: readScopeKey, product })) return;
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
        setFlow({ kind: 'review', review,
          newOrder: request.kind === 'offer' && request.action === 'create',
          returnToEditor: flow.kind === 'offer',
          previousOffer: request.kind === 'offer' ? request.expectedOffer : undefined });
      }
    } catch (failure) {
      if (current()) {
        if (request.kind === 'offer' && request.action !== 'create' && orderNeedsReload(failure)) {
          setFlow(previous => previous.kind === 'offer' ? { ...previous, stale: true } : previous);
          if (flow.kind === 'list') {
            setError('market.selectionChanged');
            refresh('reconcile');
          }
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
  const leaveReview = () => {
    reset();
    if (flow.kind === 'review' && flow.newOrder) setFlow({ kind: 'offer' });
    if (flow.kind === 'review' && flow.previousOffer && flow.returnToEditor) {
      setFlow({ kind: 'offer', offer: flow.previousOffer });
    }
  };
  const expireReview = () => {
    leaveReview();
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
          // A blocking intent returns an older hash, not a submission of this draft.
          const previousSubmission = result.status === 'uncertain' && result.reason === 'pending-reconciliation';
          epoch.current += 1;
          reviewSession.current = undefined;
          running.current = false;
          setBusy(false);
          clearAuthorization();
          setFlow({
            kind: 'result',
            result: {
              status: result.status,
              ...(previousSubmission
                ? { previousSubmission: true as const }
                : (result.status === 'submitted' || result.status === 'uncertain') &&
                    flow.kind === 'review' && flow.newOrder && review.operation.type !== 'exit'
                  ? { newOrder: { scope: readScopeKey, operation: review.operation } }
                  : {}),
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
        if (flow.kind === 'review' && flow.previousOffer && orderNeedsReload(failure)) {
          reset();
          setFlow({ kind: 'offer', offer: flow.previousOffer, stale: true });
          return;
        }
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
      ...(flow.review.operation.type === 'exit' ? [] : [assetKey(flow.review.operation.selling), assetKey(flow.review.operation.buying)]),
      ...flow.review.facts.filter(fact => publicReviewFacts.has(fact.key)).map(fact => fact.value),
    ] : [],
  );
  const accountCard = flow.kind === 'review' ? renderReviewedAccountCard({
    book: contacts, account, address: flow.review.source, networkId: flow.review.networkId,
    label: t('market.source'), active: active && canSign && !busy,
    forceFullAddress: reviewValueCollisions.has(flow.review.source),
  }) : null;
  const reviewFact = (fact: MarketReview['facts'][number]) => {
    const op = flow.kind === 'review' && flow.newOrder ? flow.review.operation : undefined;
    const limit = op && op.type !== 'exit' && fact.key === 'effectivePrice'
      ? offerDisplayPrice(op.price, assetCode(op.type === 'buy' ? op.buying : op.selling),
          assetCode(op.type === 'buy' ? op.selling : op.buying), formatNumber)
      : undefined;
    const liabilityAsset = op && op.type !== 'exit'
      ? fact.key === 'requiredSelling' ? op.selling : fact.key === 'requiredBuying' ? op.buying : undefined
      : undefined;
    const text = liabilityAsset ? formatDisplayAmount(fact.value) + ' ' + assetCode(liabilityAsset) : limit ? `${limit} (${fact.value})` : fact.key === 'operations'
      ? t('market.op.' + fact.value)
      : fact.value === 'keep' || fact.value === 'close' || fact.value === 'all' ||
          fact.value === 'exact_shares' || fact.key === 'action' || fact.key === 'side'
        ? t('market.' + fact.value)
        : amountFacts.has(fact.key) ? stripAmountPadding(fact.value)
          : fact.key === 'counterTotal' ? fact.value.replace(/^\d+\.\d+(?= × )/, stripAmountPadding) : fact.value;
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
    setQuantity(offer ? stripAmountPadding(offer.amount) : '');
    setPrice(offer ? editPriceText(offer.price) : '');
    setCounterQuantity('');
    setSide('sell');
    const defaultBase = offer?.selling ?? nativeAssetFirst(data?.balances ?? [], line => line.asset)[0]?.asset ??
      { kind: 'native' as const };
    setBase(defaultBase);
    setCounter(offer ? offer.buying : preferredCounterAsset(
      (data?.balances ?? []).filter(canDefaultReceive).map(line => line.asset),
      defaultBase, account.networkId, readFavoriteAssetKeys?.() ?? [],
    ));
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
  const shownAmount = (text: string) => (formatNumber ? formatNumber(text, 7) : formatDisplayAmount(text));
  const poolDetails = flow.kind === 'pool' ? flow.position : undefined;
  const offerDetails = flow.kind === 'offer' ? flow.offer : undefined;
  const sameOfferCode = offerDetails !== undefined &&
    assetCode(offerDetails.selling).toUpperCase() === assetCode(offerDetails.buying).toUpperCase();
  let counterEstimate: string | undefined;
  let amendedPrice: string | undefined;
  if (offerDetails) {
    try {
      const offerAmount = canSign ? quantity.trim() : offerDetails.amount;
      const offerPrice = canSign ? editPrice(price.trim(), offerDetails) : offerDetails.price;
      counterEstimate = amount(offerLiabilities('sell', offerAmount, offerPrice).buying);
      if (canSign) {
        const units = stroops(offerAmount);
        const samePrice = BigInt(offerPrice.n) * BigInt(offerDetails.price.d) ===
          BigInt(offerDetails.price.n) * BigInt(offerPrice.d);
        if (units > 0n && (units !== stroops(offerDetails.amount) || !samePrice))
          amendedPrice = samePrice ? editPriceText(offerDetails.price) : price.trim();
      }
    } catch {
      // The user can temporarily leave either input blank or enter an incomplete decimal.
    }
  }
  const creating = flow.kind === 'offer' && !offerDetails;
  const createReview = flow.kind === 'review' && flow.newOrder === true;
  const offerReview = flow.kind === 'review' ? flow.review : undefined;
  const operation = offerReview?.operation;
  const reviewedOffer = operation?.type === 'exit' ? undefined : operation;
  const orderFact = (key: string) => offerReview?.facts.find(fact => fact.key === key)?.value;
  const cancelReview = orderFact('action') === 'cancel';
  const technicalFacts = reviewedOffer ? orderTechnicalFacts : technicalReviewFacts;
  const summaryFacts = reviewedOffer ? orderSummaryFacts : summaryReviewFacts;
  const priceText = (offer: Offer) => offerDisplayPrice(
    offer.price, assetCode(offer.selling), assetCode(offer.buying), formatNumber,
  );
  const previous = flow.kind === 'review' && orderFact('action') === 'update' ? flow.previousOffer : undefined;
  const orderHero = reviewedOffer ? (
    <View style={styles.card} testID="market-reviewed-order">
      <Text accessibilityRole="header" style={styles.heading}>
        {t(cancelReview ? 'market.cancelOffer' : orderFact('action') === 'update' ? 'market.update' : 'market.create')}
      </Text>
      {previous ? (
        <View style={styles.orderLimitTotal}>
          <Text style={styles.label}>{t('market.remainingAtRead')}</Text>
          <Text selectable style={styles.text}>{formatDisplayAmount(previous.amount) + ' ' + assetCode(previous.selling)}</Text>
          <Text style={styles.label}>{t('market.currentPrice')}</Text>
          <Text selectable style={styles.text}>{priceText(previous)}</Text>
        </View>
      ) : null}
      {(['selling', 'buying'] as const).map(leg => {
        const asset = reviewedOffer[leg];
        const baseLeg = (leg === 'buying') === (reviewedOffer.type === 'buy');
        const liabilityKey = leg === 'selling' ? 'requiredSelling' : 'requiredBuying';
        const quantityText = cancelReview ? (leg === 'selling' ? orderFact('remainingSelling') : undefined)
          : baseLeg ? reviewedOffer.amount : orderFact(liabilityKey);
        // A rounded ledger liability is not necessarily the full order total at its limit.
        const exactLimitTotal = !cancelReview && !baseLeg && quantityText !== undefined &&
          stroops(quantityText) * BigInt(reviewedOffer.price.d) === stroops(reviewedOffer.amount) * BigInt(reviewedOffer.price.n);
        const label = cancelReview ? (quantityText ? 'remainingSelling' : leg)
          : baseLeg ? (leg === 'selling' ? 'orderSellAmount' : 'orderBuyAmount')
          : exactLimitTotal ? (leg === 'selling' ? 'limitTotalPay' : 'limitTotalReceive') : liabilityKey;
        return <View key={leg} style={styles.reviewAssetRow}>
          <TokenAssetIcon asset={iconAsset(asset)} active={active} size={40} />
          <View style={styles.listCopy}>
            <Text style={styles.label}>{t('market.' + label)}</Text>
            <Text selectable style={styles.heading}>
              {(quantityText === undefined ? '' : (formatNumber ? formatNumber(quantityText, 7) : formatDisplayAmount(quantityText)) + ' ') + assetCode(asset)}
            </Text>
            <ReviewedOrderIdentity asset={asset} pair={reviewedOffer} collisions={reviewValueCollisions} styles={styles} />
          </View>
        </View>;
      })}
      <View style={styles.orderLimitTotal}>
        <Text style={styles.label}>{t(cancelReview ? 'market.currentPrice' : 'market.inlineLimitPrice')}</Text>
        <Text selectable style={styles.text}>{offerDisplayPrice(reviewedOffer.price,
          assetCode(reviewedOffer.type === 'buy' ? reviewedOffer.buying : reviewedOffer.selling),
          assetCode(reviewedOffer.type === 'buy' ? reviewedOffer.selling : reviewedOffer.buying), formatNumber)}</Text>
      </View>
    </View>
  ) : null;
  const orderRequest = counter ? { kind: 'offer' as const, action: 'create' as const, base, counter, side,
    amount: quantity.trim(), counterAmount: counterQuantity.trim() } : undefined;
  let limitPrice: string | undefined;
  let amountIssue: string | undefined;
  if (creating && orderRequest?.amount && orderRequest.counterAmount) {
    try {
      const order = offerOperation(orderRequest);
      limitPrice = offerDisplayPrice(order.price, assetCode(base), assetCode(orderRequest.counter), formatNumber);
    } catch (failure) {
      amountIssue = failure instanceof Error && failure.message === 'order_amount_ratio_out_of_range'
        ? 'market.orderRatioOutOfRange'
        : 'market.orderInvalidAmounts';
    }
  }
  const orderBalance = (asset: Asset) => {
    if (hideBalances) return t('home.privacy.balanceHidden');
    const line = data?.balances.find(item => assetKey(item.asset) === assetKey(asset));
    if (asset.kind === 'credit' && asset.issuer !== account.address &&
        line?.sellingLiabilities !== undefined && line.isAuthorized === true) {
      try {
        const free = stroops(line.balance) - stroops(line.sellingLiabilities);
        return t('market.orderAvailable') + ': ' + formatDisplayAmount(amount(free > 0n ? free : 0n)) + ' ' + assetCode(asset);
      } catch {
        // Missing or invalid values do not become a spendable-balance claim.
      }
    }
    return t('market.orderBalanceAtReview');
  };
  const orderAsset = (selected: Asset | undefined, exclude: Asset | undefined, pick: (asset: Asset) => void,
    label: string) => (
    <AssetPicker
      label={label}
      appearance="interface-flow"
      purpose="order"
      balances={data?.balances.filter(line => !exclude || assetKey(line.asset) !== assetKey(exclude)) ?? []}
      selectedAsset={selected && iconAsset(selected)}
      disabled={busy || !active}
      onSelect={asset => {
        if (exclude && assetKey(asset) === assetKey(exclude)) return;
        if (!selected || assetKey(asset) !== assetKey(selected)) {
          setQuantity('');
          setCounterQuantity('');
          setError('');
          pick(asset);
        }
      }}
    />
  );
  const orderAmount = (label: string, asset: Asset, text: string, change: (value: string) => void, spending: boolean) => (
    <View style={styles.amountPanel}>
      <Text style={styles.label}>{t(label)}</Text>
      <View style={styles.amountEntry}>
        <TextInput
          accessibilityLabel={t(label)}
          accessibilityHint={assetCode(asset)}
          editable={!busy && active}
          keyboardType="decimal-pad"
          autoCorrect={false}
          onChangeText={change}
          placeholder="0"
          style={styles.amountInput}
          value={text}
        />
        <Text style={styles.text}>{assetCode(asset)}</Text>
      </View>
      {spending ? <Text style={styles.label}>{orderBalance(asset)}</Text> : null}
    </View>
  );
  const renderReview = () => {
    if (flow.kind !== 'review') return null;
    const cancelPrompt = () => {
      if (!ownsAuthorization(ticket) || running.current) return;
      clearAuthorization();
      setError('');
    };
    const prompt = (
      <PassphrasePrompt
        embedded
        visible={ticket !== undefined}
        active={active && canSign}
        busy={busy}
        confirmLabel={t('passphrase.prompt.sign')}
        inputRef={password}
        hasValue={present}
        error={error ? t(error) : undefined}
        expiresAtUnixMs={flow.review.expiresAtUnixSeconds === undefined ? undefined : flow.review.expiresAtUnixSeconds * 1000}
        onPresenceChange={value => {
          if (ownsAuthorization(ticket)) setPresent(value);
        }}
        onConfirm={() => void submit(flow.review, presentedEpoch, ticket)}
        onCancel={cancelPrompt}
        onExpire={() => {
          if (!ownsAuthorization(ticket)) return;
          // Do not discard a running submission; the capability retains its
          // exact-XDR freshness and durable recovery checks.
          if (!running.current) expireReview();
        }}
      />
    );
    const reviewSheet = (
      <TransactionReviewSheet
        busy={busy}
        authorizing={ticket !== undefined}
        closeLabel={t('common.close')}
        onClose={() => {
          if (running.current || epoch.current !== presentedEpoch) return;
          if (ticket !== undefined) cancelPrompt();
          else leaveReview();
        }}
      >
        {ticket !== undefined ? (
          <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {prompt}
          </ScrollView>
        ) : (
          <>
            {prompt}
            <ScrollView style={bottomSheetContentScrollStyle} contentContainerStyle={styles.reviewContent} keyboardShouldPersistTaps="handled">
                  {orderHero ?? <>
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
                          <Text selectable style={styles.heading}>{stripAmountPadding(fact.value)}</Text>
                        </View>
                      ))}
                      {flow.review.facts.filter(fact => ['selling', 'buying', 'assetA', 'assetB'].includes(fact.key)).map(reviewFact)}
                    </View>
                  </>}
                  {reviewedOffer && !cancelReview ? (
                    <Text style={styles.label}>{t(createReview ? 'market.newOrderWarning' : 'market.limitFillNote')}</Text>
                  ) : null}
                  {accountCard}
                  <View style={styles.card}>
                    <View style={styles.reviewRow}>
                      <Text style={styles.reviewLabel}>{t('market.network')}</Text>
                      <Text style={styles.reviewValue}>{reviewNetworkLabel(flow.review.networkId)}</Text>
                    </View>
                    {!accountCard ? <View style={styles.reviewRow}>
                      <Text style={styles.reviewLabel}>{t('market.source')}</Text>
                      <ReviewPublicValue value={flow.review.source} style={styles.reviewValue} inRow forceFull={reviewValueCollisions.has(flow.review.source)} />
                    </View> : null}
                    {flow.review.facts.filter(fact => !technicalFacts.has(fact.key) && !summaryFacts.has(fact.key)).map(reviewFact)}
                  </View>
                  {flow.review.facts.some(fact => technicalFacts.has(fact.key)) ? (
                    <ReviewDetails appearance="card">
                      {flow.review.facts.filter(fact => technicalFacts.has(fact.key)).map(reviewFact)}
                    </ReviewDetails>
                  ) : null}
              {error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
            </ScrollView>
            <View style={styles.reviewFooter}>
                <NativeButton
                  label={t(flow.review.operation.type === 'exit' ? 'market.op.withdraw' : cancelReview ? 'market.cancelOffer' : createReview ? 'market.create' : 'market.update')}
                  disabled={busy || !canSign || !active || ticket !== undefined}
                  loading={busy}
                  loadingLabel={t('passphrase.review.submitting')}
                  onPress={() => beginAuthorization(flow.review, presentedEpoch)}
                />
            </View>
          </>
        )}
      </TransactionReviewSheet>
    );
    return reviewSheet;
  };
  const resultHash = flow.kind === 'result' ? flow.result.hash : undefined;
  const newOrderResult = flow.kind === 'result' ? flow.result.newOrder : undefined;
  const resultSubmitted = flow.kind === 'result' && flow.result.status === 'submitted';
  const [confirmedOrder, setConfirmedOrder] = useState<Readonly<{
    hash: string; scope: string; evidence: OfferExecution;
  }>>();
  const [fillReadRevision, setFillReadRevision] = useState(0);
  useEffect(() => {
    if (!active || !resultSubmitted || !resultHash || newOrderResult?.scope !== readScopeKey ||
        typeof product.readOfferExecution !== 'function') return;
    let live = true;
    const lease = epoch.current;
    const current = captureSession(() => live && activeRef.current && epoch.current === lease);
    void product.readOfferExecution(account.id, resultHash, newOrderResult.operation).then(evidence => {
      if (evidence && current() && isCurrentAccount())
        setConfirmedOrder({ hash: resultHash, scope: readScopeKey, evidence });
    }).catch(() => undefined);
    return () => { live = false; };
  }, [account.id, active, captureSession, fillReadRevision, isCurrentAccount, newOrderResult, product, readScopeKey,
    resultHash, resultSubmitted]);
  const orderExecution = confirmedOrder?.scope === readScopeKey && confirmedOrder.hash === resultHash
    ? confirmedOrder.evidence : undefined;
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
        setFlow(previous => previous.kind === 'result' && previous.result.hash === hash
          ? { kind: 'result', result: { ...previous.result, status: outcome === 'confirmed' ? 'submitted' : 'rejected' } }
          : previous);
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
  const closeOrderEditor = () => {
    reset();
    refresh('reconcile');
  };
  const orderEditorField = (key: 'amount' | 'price', label: string, draft: string, unit: string, change: (text: string) => void) => (
    <View style={styles.orderInputRow}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.amountEntry}>
        <TextInput accessibilityLabel={t('market.' + key)} accessibilityHint={unit}
          editable={!busy} keyboardType="decimal-pad" autoCorrect={false} value={draft}
          onChangeText={change} style={styles.amountInput} />
        <Text style={styles.unitText}>{unit}</Text>
      </View>
    </View>
  );
  const ownsLiveOrderList = () => {
    const current = latestList.current;
    return liveOrders && activeRef.current && currentReadScope.current.isCurrentAccount() &&
      sameListScope(current, { key: readScopeKey, product }) && !current?.failed && current?.data === data &&
      presentedEpoch === epoch.current;
  };
  const createOfferButton = kind === 'orders' ? (
    <NativeButton appearance="interface-flow" label={t('market.create')} disabled={!active || !canSign || !liveOrders}
      onPress={() => {
        if (canSign && ownsLiveOrderList()) openOffer();
      }} />
  ) : null;
  const orderScope = JSON.stringify([account.id, account.address, account.networkId]);
  const [scopedQuery, setScopedQuery] = useState({ scope: orderScope, query: emptyOrderQuery });
  const orderQuery = scopedQuery.scope === orderScope ? scopedQuery.query : emptyOrderQuery;
  useEffect(() => {
    if (scopedQuery.scope !== orderScope) setScopedQuery({ scope: orderScope, query: emptyOrderQuery });
  }, [orderScope, scopedQuery.scope]);
  const updateQuery = (changes: Partial<OrderListQuery>) => {
    if (presentedEpoch !== epoch.current || !activeRef.current || !currentReadScope.current.isCurrentAccount() ||
        !sameListScope(currentReadScope.current, { key: readScopeKey, product })) return;
    setScopedQuery(previous => ({
      scope: orderScope, query: { ...(previous.scope === orderScope ? previous.query : emptyOrderQuery), ...changes },
    }));
  };
  const visibleOffers = listedOffers ? filterOpenOrders(listedOffers, orderQuery) : [];
  const refreshOrders = () => {
    if (!active || coldLoading || manualLoading || presentedEpoch !== epoch.current) return;
    refresh('manual');
  };
  const orderIdentities = orderListIdentities(listedOffers ?? []);
  const orderRows = visibleOffers.length ? (
    <View>
      {visibleOffers.map((offer, index, offers) => {
        const selling = iconAsset(offer.selling);
        const buying = iconAsset(offer.buying);
        const title = `${selling.code} → ${buying.code}`;
        const price = priceText(offer);
        const quantity = shownAmount(offer.amount);
        const identities = (['selling', 'buying'] as const).flatMap(leg => {
          const asset = offer[leg];
          if (!orderIdentities.ambiguous(asset)) return [];
          const prefix = t('market.' + leg) + ': ' + assetCode(asset);
          const exact = asset.kind === 'credit' ? asset.issuer : t('assets.picker.native');
          return [{ leg, asset, prefix, exact }];
        });
        const row = renderActivityListItem({
          itemKey: offer.id,
          styles: activityStyles,
          first: index === 0,
          last: index === offers.length - 1,
          disabled: !active || !liveOrders,
          onOpen: () => {
            if (!ownsLiveOrderList()) return;
            Keyboard.dismiss();
            openOffer(offer);
          },
          label: [title, price, `${quantity} ${selling.code}`,
            ...identities.map(({ prefix, exact }) => prefix + ' · ' + exact)].join(', '),
          children: <>
            <View style={activityStyles.activitySubject}>
              <TokenAssetPair first={selling} second={buying} active={active} />
              {renderActivityIdentity(title, price, activityStyles,
                identities.length ? identities.map(({ leg, asset, prefix, exact }) =>
                  <MarketOfferIssuerSummary key={leg} asset={asset} prefix={prefix} exact={exact}
                    forceFull={orderIdentities.collisions.has(exact)} styles={styles} />) : undefined, 2)}
            </View>
            <View style={activityStyles.activityTrailing}>
              {renderActivityAmount(quantity, selling, active, activityStyles)}
            </View>
          </>,
        });
        if (!canSign || !liveOrders || flow.kind !== 'list') return row;
        return (
          <View key={'order-' + offer.id} style={styles.orderListRow}>
            <View style={styles.orderListBody}>{row}</View>
            <NativeButton variant="quiet-inline" size="sm" label={t('market.cancelOffer')}
              disabled={!active || busy || flow.kind !== 'list'}
              onPress={() => {
                if (flow.kind !== 'list' || !ownsLiveOrderList() || running.current) return;
                Keyboard.dismiss();
                void prepare({ kind: 'offer', action: 'cancel', base: offer.selling, counter: offer.buying,
                  side: 'sell', amount: '0', price: '1', offerId: offer.id, expectedOffer: offer });
              }} />
          </View>
        );
      })}
    </View>
  ) : null;
  // Keep the status outside the scrolling rows, so a failed refresh does not
  // insert content above the user's current position.
  const lastKnownOrders = kind === 'orders' && !liveOrders ? listedOffers : undefined;
  const orderListStatus = kind === 'orders' && flow.kind === 'list' && (lastKnownOrders || scopedList?.failed) ? (
    <View style={styles.orderListStatus}>
      <View style={styles.listCopy}>
        {scopedList?.failed ? (
          <Text accessibilityRole="alert" style={styles.error}>{t('market.loadError')}</Text>
        ) : null}
        {lastKnownOrders ? (
          <Text accessibilityLiveRegion="polite" style={styles.label}>
            {t(lastKnownOrders.length > 0 ? 'market.orders.cached' : 'market.orders.cachedEmpty')}
          </Text>
        ) : null}
      </View>
      {scopedList?.failed ? (
        <NativeButton variant="secondary" size="sm" label={t('activity.retry')} disabled={!active || manualLoading}
          onPress={refreshOrders} />
      ) : null}
    </View>
  ) : null;
  const content = (
    <>
      {onBack || hideListHeading ? null : <Text style={styles.heading}>{t('market.' + kind)}</Text>}
      {listedOffers && flow.kind === 'list' ? (
        <ListQueryHeader>
          <ListSearchField label={t('market.orders.search')} accessibilityHint={t('market.orders.searchHint')}
            placeholder={t('activity.searchPlaceholder')} value={orderQuery.text}
            disabled={!active} onChangeText={text => updateQuery({ text })} />
          {active ? <OrderAssetFilter key={orderScope} asset={orderQuery.asset} offers={listedOffers}
            onSelect={asset => updateQuery({ asset })} /> : null}
        </ListQueryHeader>
      ) : null}
      {!canSign ? <Text style={styles.label}>{t('market.readOnly')}</Text> : null}
      {coldLoading ? <ListLoadingPlaceholder title={t('common.loading')} /> : null}
      {flow.kind === 'list' && kind === 'pools' && scopedList?.failed ? (
        <Text accessibilityRole="alert" style={styles.error}>{t('market.loadError')}</Text>
      ) : null}
      {flow.kind === 'list' && error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(error)}
        </Text>
      ) : null}
      {data && (kind === 'orders' ? !scopedList?.failed && data.offers.length === 0 : data.positions.length === 0) ? (
        <Text style={[styles.label, styles.notice]}>{t(kind === 'orders' ? 'market.orders.empty' : 'market.empty')}</Text>
      ) : null}
      {listedOffers && listedOffers.length > 0 && visibleOffers.length === 0 ? (
        <View style={styles.field}>
          <Text style={[styles.label, styles.notice]}>{t('market.orders.noMatches')}</Text>
          <NativeButton variant="secondary" label={t('common.clearSearchAndFilters')} disabled={!active}
            onPress={() => updateQuery({ text: '', asset: undefined })} />
        </View>
      ) : null}
      {kind === 'orders'
        ? orderRows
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
              style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}
            >
              {position.pool ? (
                <TokenAssetPair
                  first={iconAsset(position.pool.assetA)}
                  second={iconAsset(position.pool.assetB)}
                  active={active && !discreet}
                />
              ) : null}
              <View style={styles.listCopy}>
                <Text style={styles.listTitle}>
                  {position.pool ? assetCode(position.pool.assetA) + ' / ' + assetCode(position.pool.assetB)
                    : discreet ? t('market.pools') : position.id}
                </Text>
                {position.pool && !discreet ? (
                  <Text style={styles.listSubtitle}>{assetKey(position.pool.assetA) + ' / ' + assetKey(position.pool.assetB)}</Text>
                ) : null}
                {position.underlyingA === undefined || position.underlyingB === undefined ? (
                  <Text style={styles.error}>{t('market.poolUnavailable')}</Text>
                ) : (
                  <Text style={styles.listSubtitle} accessibilityLabel={hideBalances ? t('home.privacy.balanceHidden') : undefined}>
                    {hideBalances ? '•••• / ••••' : shownAmount(position.underlyingA) + ' / ' + shownAmount(position.underlyingB)}
                  </Text>
                )}
              </View>
              <Text
                style={[styles.listTitle, styles.poolShares]}
                accessibilityLabel={hideBalances ? t('home.privacy.balanceHidden') : undefined}
              >
                {t('market.shares') + ': ' + (hideBalances ? '••••' : shownAmount(position.shares))}
              </Text>
              <AppIcon name="chevronRight" size={16} color={theme.colors.textSecondary} />
            </Pressable>
          ))}
      {!onBack ? <>{orderListStatus}{createOfferButton}</> : null}
    </>
  );
  return (
    <>
      {onBack ? (
        <Screen scrollable={false} contentInset="none">
          <CenteredPageHeader
            iconStyle="lucide"
            contentAligned
            backLabel={t('common.back')}
            title={t('market.' + kind)}
            onBack={onBack}
            action={headerRefreshAction({
              label: t('market.refresh'),
              onPress: kind === 'orders' ? refreshOrders : () => refresh('manual'),
              disabled: !active || coldLoading,
              busy: manualLoading && !coldLoading,
            })}
          />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled"
            refreshControl={kind === 'orders' && flow.kind === 'list' ? <RefreshControl
              refreshing={manualLoading && !coldLoading} enabled={active && !coldLoading}
              onRefresh={refreshOrders} tintColor={theme.colors.actionPrimaryPressed} /> : undefined}>
            <View style={styles.content}>{content}</View>
          </ScrollView>
          {createOfferButton ? <View style={styles.listFooter}>{orderListStatus}{createOfferButton}</View> : null}
        </Screen>
      ) : (
        <View style={styles.content}>{content}</View>
      )}
      {active && flow.kind === 'result' ? (
        <Modal visible animationType="slide" onRequestClose={closeResult}>
          <Screen scrollable={false} contentInset="none">
            <CenteredPageHeader iconStyle="lucide" contentAligned title={t('send.result.pageTitle')} backLabel={t('common.back')} onBack={closeResult} />
            <TransactionResult
              layout="inline-status"
              detailPage={newOrderResult !== undefined}
              tone={flow.result.status === 'submitted' ? 'success' : flow.result.status === 'uncertain' ? 'unverified' : 'failed'}
              title={t(flow.result.previousSubmission ? 'market.previousSubmission.' + flow.result.status
                : newOrderResult && resultSubmitted ? `market.orderExecution.${orderExecution?.status ?? 'unavailable'}`
                  : 'market.status.' + flow.result.status)}
              subtitle={t(flow.result.previousSubmission ? 'market.previousSubmission.notSent'
                : flow.result.status === 'uncertain' ? 'market.uncertainAdvice' :
                flow.result.status === 'rejected' ? (flow.result.code && knownErrors.has(flow.result.code) ?
                  'market.error.' + flow.result.code : 'market.rejectedAdvice') : newOrderResult && resultSubmitted
                    ? orderExecution?.status === 'partial'
                      ? orderExecution.remainingOpen ? 'market.orderExecution.partialOpen' : 'market.orderExecution.partialClosed'
                      : orderExecution?.status === 'open' ? 'market.orderExecution.openAdvice'
                      : orderExecution ? 'market.result' : 'market.orderExecution.readAdvice'
                    : 'market.result')}
              details={flow.result.hash ? [{ label: t('market.hash'), value: flow.result.hash, ...(newOrderResult ? { stacked: true } : {}) }] : []}
              actions={flow.result.status === 'uncertain' && resultHash ? [{
                label: t('market.check'), disabled: busy,
                onPress: () => void checkOriginalResult(resultHash, presentedEpoch),
              }] : newOrderResult && resultSubmitted && !orderExecution ? [{
                label: t('market.check'), disabled: !active || newOrderResult.scope !== readScopeKey,
                onPress: () => setFillReadRevision(value => value + 1),
              }] : []}
              notice={error ? t(error) : undefined}
              primaryAction={{ label: t('common.close'), onPress: closeResult }}
            />
          </Screen>
        </Modal>
      ) : active && flow.kind === 'review' ? renderReview() : active && flow.kind !== 'list' ? (
        <Modal
          visible
          animationType="slide"
          onRequestClose={leaveReview}
        >
          <Screen scrollable={false} contentInset="none">
            <CenteredPageHeader
              iconStyle="lucide"
              contentAligned
              title={t('market.' + (flow.kind === 'pool' ? 'poolDetails' : creating ? 'create' : 'orderDetails'))}
              backLabel={t('common.back')}
              backDisabled={false}
              onBack={offerDetails ? closeOrderEditor : () => {
                leaveReview();
              }}
            />
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={creating ? styles.createContent : [styles.pageContent, styles.content]}
              keyboardShouldPersistTaps="handled"
            >
              {busy ? <ActivityIndicator color={theme.colors.actionPrimary} /> : null}
              {poolDetails ? (
                <>
                  {poolDetails.pool ? (
                    <View style={styles.poolHero}>
                      <TokenAssetPair
                        first={iconAsset(poolDetails.pool.assetA)}
                        second={iconAsset(poolDetails.pool.assetB)}
                        active={active}
                      />
                      <Text style={styles.heading}>{assetCode(poolDetails.pool.assetA) + ' / ' + assetCode(poolDetails.pool.assetB)}</Text>
                    </View>
                  ) : null}
                  {value('poolId', poolDetails.id)}
                  {value('shares', shownAmount(poolDetails.shares))}
                  {poolDetails.pool ? (
                    <>
                      {value('assetA', assetKey(poolDetails.pool.assetA))}
                      {value('assetB', assetKey(poolDetails.pool.assetB))}
                      {value(
                        'shareOfPool',
                        (poolDetails.ownership.belowPrecision ? '<' : '') +
                          (formatNumber ? formatNumber(poolDetails.ownership.percent, 7) : poolDetails.ownership.percent) + '%',
                      )}
                      {value('ownedUnderlyingA', shownAmount(poolDetails.underlyingA) + ' ' + assetCode(poolDetails.pool.assetA))}
                      {value('ownedUnderlyingB', shownAmount(poolDetails.underlyingB) + ' ' + assetCode(poolDetails.pool.assetB))}
                      {value('poolReserveA', shownAmount(poolDetails.pool.reserveA) + ' ' + assetCode(poolDetails.pool.assetA))}
                      {value('poolReserveB', shownAmount(poolDetails.pool.reserveB) + ' ' + assetCode(poolDetails.pool.assetB))}
                    </>
                  ) : (
                    <Text style={styles.error}>{t('market.poolUnavailable')}</Text>
                  )}
                  {canSign ? (
                    <>
                      <Text style={styles.label}>{t('market.liveWarning')}</Text>
                      <View style={styles.row}>
                        {choose('all', all, () => setAll(true))}
                        {choose('partial', !all, () => {
                          setAll(false);
                          setClose(false);
                        })}
                      </View>
                      {poolDetails.pool ? (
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
                                    setQuantity(percent === 100 ? '' : stripAmountPadding(shares));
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
                        <AppSwitch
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
                  ) : <Text style={styles.label}>{t('market.readOnly')}</Text>}
                </>
              ) : null}
              {flow.kind === 'offer' ? (
                <>
                  {offerDetails ? (
                    <>
                      <View style={styles.card} testID="market-order-snapshot">
                        <View style={styles.detailPairHeader}>
                          <TokenAssetPair
                            first={iconAsset(offerDetails.selling)}
                            second={iconAsset(offerDetails.buying)}
                            active={active}
                          />
                          <Text selectable style={[styles.heading, styles.detailPairTitle]}>
                            {assetCode(offerDetails.selling) + ' / ' + assetCode(offerDetails.buying)}
                          </Text>
                          <View style={styles.orderTags}>
                            <Text style={styles.sellTag}>{t('market.sellingLeg') + ' ' + assetCode(offerDetails.selling)}</Text>
                            {!flow.stale ? <Text style={styles.orderTag}>{t('market.openAtLastCheck')}</Text> : null}
                          </View>
                        </View>
                        {sameOfferCode ? <MarketOfferAssets offer={offerDetails} showIssuers styles={styles} /> : null}
                        <View style={styles.orderSummaryValues}>
                          <View style={styles.orderMetric}>
                            <Text style={styles.label}>{t('market.remainingAtRead')}</Text>
                            <Text selectable style={styles.text}>{formatDisplayAmount(offerDetails.amount) + ' ' + assetCode(offerDetails.selling)}</Text>
                          </View>
                          <View style={styles.orderMetric}>
                            <Text style={styles.label}>{t('market.currentPrice')}</Text>
                            <Text selectable style={styles.text}>{priceText(offerDetails)}</Text>
                          </View>
                        </View>
                      </View>
                      {canSign ? (
                        <View style={styles.detailEditor} testID="market-order-editor">
                          {orderEditorField('price', t('market.inlineLimitPrice'), price,
                            assetCode(offerDetails.buying) + ' / ' + assetCode(offerDetails.selling), setPrice)}
                          <View style={styles.orderDivider} />
                          {orderEditorField('amount', t('market.orderSellAmount'), quantity, assetCode(offerDetails.selling), setQuantity)}
                        </View>
                      ) : null}
                      <ReviewDetails label={t(canSign ? 'market.amendmentEstimate' : 'market.orderEstimate')} appearance="card">
                        {value('estimatedCounterTotal', counterEstimate === undefined
                          ? '—' : shownAmount(counterEstimate) + ' ' + assetCode(offerDetails.buying))}
                        <Text style={styles.label}>{t('market.limitFillNote')}</Text>
                      </ReviewDetails>
                      <ReviewDetails label={t('market.orderInformation')} appearance="card">
                        {copyPublicText ? <View style={styles.field}>
                          <Text style={styles.label}>{t('market.offerId')}</Text>
                          <CopyAddressButton kind="order-id" appearance="interface-flow" numberOfLines={0}
                            address={offerDetails.id} copyPublicText={copyPublicText} />
                        </View> : <OrderFact label={t('market.offerId')} value={offerDetails.id} styles={styles} />}
                        {!sameOfferCode ? <MarketOfferAssets offer={offerDetails} styles={styles} /> : null}
                        <OrderFact label={t('market.effectivePrice')} value={`${offerDetails.price.n}/${offerDetails.price.d}`} styles={styles} />
                      </ReviewDetails>
                    </>
                  ) : canSign ? (
                    <>
                      <View style={styles.card} testID="market-order-pair">
                        <Text style={styles.label}>{t('market.orderPair')}</Text>
                        {orderAsset(base, undefined, asset => {
                          if (counter && assetKey(asset) === assetKey(counter)) setCounter(base);
                          setBase(asset);
                        }, t('market.base'))}
                        {orderAsset(counter, counter ? undefined : base, asset => {
                          if (counter && assetKey(asset) === assetKey(base)) setBase(counter);
                          setCounter(asset);
                        }, t(counter ? 'market.counter' : 'market.chooseCounterAsset'))}
                        {(data?.balances.length ?? 0) < 2
                          ? <Text style={styles.label}>{t('market.orderPairUnavailable')}</Text> : null}
                      </View>
                      {counter ? (
                        <View style={styles.orderAmounts} testID="market-order-amounts">
                          <View style={styles.row} accessibilityRole="radiogroup">
                            {(['sell', 'buy'] as const).map(next => (
                              <Pressable key={next} accessibilityRole="radio" accessibilityState={{ selected: side === next, disabled: busy }}
                                style={[styles.card, styles.orderSide, side === next && styles.selected]}
                                disabled={busy} onPress={() => setSide(next)}>
                                <Text style={styles.text}>{t('market.' + next)}</Text>
                              </Pressable>
                            ))}
                          </View>
                          {orderAmount(side === 'sell' ? 'market.orderSellAmount' : 'market.orderBuyAmount',
                            base, quantity, setQuantity, side === 'sell')}
                          {orderAmount(side === 'sell' ? 'market.limitTotalReceive' : 'market.limitTotalPay',
                            counter, counterQuantity, setCounterQuantity, side === 'buy')}
                          {limitPrice !== undefined ? (
                            <View style={styles.orderLimitTotal}>
                              <Text style={styles.label}>{t('market.inlineLimitPrice')}</Text>
                              <Text selectable style={styles.text}>{limitPrice}</Text>
                            </View>
                          ) : null}
                          {amountIssue ? <Text accessibilityRole="alert" style={styles.error}>{t(amountIssue)}</Text> : null}
                        </View>
                      ) : null}
                      <Text style={styles.label}>{t('market.newOrderWarning')}</Text>
                    </>
                  ) : null}
                  {canSign && offerDetails && flow.stale ? (
                    <>
                      <Text accessibilityRole="alert" style={styles.error}>{t('market.editStale')}</Text>
                      <NativeButton label={t('market.reloadOffer')} disabled={busy || !active}
                        onPress={() => reloadOffer(offerDetails, presentedEpoch)} />
                    </>
                  ) : !canSign ? <Text style={styles.label}>{t('market.readOnly')}</Text> : null}
                </>
              ) : null}
              {error && ticket === undefined ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {t(error)}
                </Text>
              ) : null}
            </ScrollView>
            {creating ? (canSign ? (
              <View style={styles.createFooter}>
                <NativeButton label={t('market.reviewOffer')} size="lg" appearance="interface-flow"
                  disabled={!active || busy || !orderRequest || limitPrice === undefined}
                  loading={busy}
                  loadingLabel={t('swap.preview.loading')}
                  onPress={() => {
                    if (orderRequest && limitPrice !== undefined) void prepare(orderRequest);
                  }} />
              </View>
            ) : null) : flow.kind === 'offer' && offerDetails ? (canSign ? (
              <View style={styles.orderFooter}>
                <View style={styles.orderFooterButton}>
                  <NativeButton
                    appearance="interface-flow"
                    label={t('market.cancelOffer')}
                    variant="danger-outline"
                    disabled={!canSign || busy || flow.stale}
                    onPress={() => {
                      if (!flow.stale) return prepare({
                        kind: 'offer', action: 'cancel', base: offerDetails.selling, counter: offerDetails.buying,
                        side: 'sell', amount: '0', price: '1', offerId: offerDetails.id, expectedOffer: offerDetails,
                      });
                    }}
                  />
                </View>
                <View style={styles.orderFooterButton}>
                  <NativeButton
                    appearance="interface-flow"
                    label={t('market.saveChanges')}
                    disabled={!canSign || busy || !counter || flow.stale || amendedPrice === undefined}
                    onPress={() => {
                      if (canSign && !busy && counter && !flow.stale && amendedPrice !== undefined)
                        prepare({
                          kind: 'offer', action: 'update', base, counter, side,
                          amount: quantity.trim(), price: amendedPrice,
                          offerId: offerDetails.id, expectedOffer: offerDetails,
                        });
                    }}
                  />
                </View>
              </View>
            ) : null) : (
            <View style={styles.footer}>
              {!createReview ? <NativeButton
                label={t('common.close')}
                disabled={busy}
                onPress={() => {
                  reset();
                  refresh('reconcile');
                }}
                variant="secondary"
              /> : null}
            </View>
            )}
          </Screen>
        </Modal>
      ) : null}
    </>
  );
}

function OrderFact({ label, value, styles }: Readonly<{
  label: string; value: string; styles: ReturnType<typeof createStyles>;
}>) {
  return (
    <View style={styles.orderFact}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue} selectable>
        {value}
      </Text>
    </View>
  );
}

function ReviewedOrderIdentity({ asset, pair, collisions, styles }: Readonly<{
  asset: Asset; pair: OfferOperation; collisions: ReadonlySet<string>; styles: ReturnType<typeof createStyles>;
}>) {
  const { t } = useLocalization();
  const { service, snapshot } = useTokenIconContext();
  if (asset.kind === 'native') return <Text style={styles.label}>{t('assets.picker.native')}</Text>;
  const subtitle = cachedAssetSubtitles([pair.selling, pair.buying], value => snapshot.enabled ? service?.readDomain(value) : undefined);
  return <ReviewPublicValue value={asset.issuer} summaryLabel={subtitle(asset).text}
    forceFull={collisions.has(asset.issuer)} style={styles.label} />;
}

// Compare exact assets across the account's whole list, not just the two legs of one offer.
function orderListIdentities(offers: readonly Offer[]) {
  const firstByCode = new Map<string, string>();
  const ambiguousCodes = new Set<string>();
  const issuers = new Set<string>();
  for (const { selling, buying } of offers) {
    for (const asset of [selling, buying]) {
      const code = assetCode(asset).toUpperCase();
      const key = assetKey(asset);
      if (!firstByCode.has(code)) firstByCode.set(code, key);
      else if (firstByCode.get(code) !== key) ambiguousCodes.add(code);
      if (asset.kind === 'credit') issuers.add(asset.issuer);
    }
  }
  return { ambiguous: (asset: Asset) => ambiguousCodes.has(assetCode(asset).toUpperCase()),
    collisions: findReviewValueCollisions([...issuers]) };
}

function MarketOfferIssuerSummary({ asset, prefix, exact, forceFull, styles }: Readonly<{
  asset: Asset; prefix: string; exact: string; forceFull: boolean; styles: ReturnType<typeof createStyles>;
}>) {
  const { service, snapshot } = useTokenIconContext();
  const domain = asset.kind === 'credit' && snapshot.enabled ? service?.readDomain(asset) : undefined;
  const identity = asset.kind === 'native' || forceFull ? exact : formatPublicAddress(exact);
  return <Text style={styles.listSubtitle}>{[prefix, domain, identity].filter(Boolean).join(' · ')}</Text>;
}

function MarketOfferAssets({ offer, showIssuers = false, styles }: Readonly<{
  offer: Offer; showIssuers?: boolean; styles: ReturnType<typeof createStyles>;
}>) {
  const { t } = useLocalization();
  const { service, snapshot } = useTokenIconContext();
  return <>{(['selling', 'buying'] as const).map(leg => {
    const asset = offer[leg];
    const code = assetCode(asset);
    const cachedName = asset.kind === 'credit' && snapshot.enabled ? service?.readName?.(asset) : undefined;
    const name = cachedName && !/[\p{Cc}\p{Bidi_Control}]/u.test(cachedName) && cachedName.toUpperCase() !== code.toUpperCase()
      ? `${cachedName} (${code})` : code;
    return <View key={leg} style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{t('market.' + leg)}</Text>
      {asset.kind === 'native' || showIssuers ? (
        <View style={styles.listCopy}>
          <Text selectable style={styles.reviewValue}>{name}</Text>
          {asset.kind === 'credit' ? <ReviewPublicValue value={asset.issuer} forceFull style={styles.reviewValue} /> : null}
        </View>
      ) : <ReviewPublicValue value={asset.issuer} summaryLabel={name} inRow style={styles.reviewValue} />}
    </View>;
  })}</>;
}
