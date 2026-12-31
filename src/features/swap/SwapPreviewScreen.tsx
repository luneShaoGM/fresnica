import { bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { AppSwitch } from '@ui/components/AppSwitch';
import type { HistoryProductDependencies } from '@capabilities/history/HistoryCacheHydration';
import { readHistoryCacheSnapshotBestEffort } from '@capabilities/history/HistoryCacheHydration';
import type { HistoryEntry } from '@capabilities/history/types';
import { filterSwapHistoryEntries, loadSwapChainHistory, projectSwapHistory, swapActivityEntries, type SwapHistoryStatus } from './swapHistory';
import { renderActivityEntries } from '../activity/ActivityScreen';
import { OperationDetailsScreen } from '../activity/OperationDetailsScreen';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { createStyles as createActivityStyles } from '../activity/styles';
import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import { CenteredPageHeader, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { assetKey } from '../../capabilities/stellar/classicAmounts';
import { PassphrasePrompt } from '../../ui/components/PassphrasePrompt/PassphrasePrompt';
import { AssetPicker } from '../assets/AssetPicker';
import { renderReviewedAccountCard } from '../contacts/ReviewedAccountCard';
import type { ContactBook } from '../contacts/contactBook';
import { preferredCounterAsset } from '../assets/assetSelection';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BottomSheet, Screen } from '@ui/components';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { formatDisplayAmount, stripAmountPadding } from '@ui/formatDisplayAmount';
import { formatSwapFee, swapQuoteProtectionDisplay, swapQuoteRate, swapAssetCode, swapRouteLabels } from './swapDisplay';
import { SwapAmountsSummary } from './SwapAmountsSummary';
import { SwapQuoteDetails, SwapQuoteLine } from './SwapQuoteDetails';
import { NativeButton } from '@ui/components/NativeButton';
import {
  findReviewValueCollisions,
  hasReviewValueCollision,
  ReviewDetails,
  ReviewRows,
  ReviewPublicValue,
  reviewNetworkLabel,
} from '@ui/components/ReviewDetails/ReviewDetails';
import { useThemedStyles } from '../../ui/theme';
import { useLocalization } from '../../locale';
import type { AccountRecord } from '../../capabilities/account/types';
import type { PendingSubmissionRecord } from '../../capabilities/transaction/pendingSubmission';
import type { StellarPaymentAsset } from '../../capabilities/stellar/types';
import type {
  PathPaymentMode,
  PathPaymentQuote,
  PreparedPathPaymentReview,
} from '../../capabilities/path-payment/types';
import { projectFeatureError } from '../featureError';
import {
  loadSwapPreviewAssets,
  loadSwapSourceSpendable,
  prepareSwapPreviewReview,
  requestSwapPreviewQuotes,
  type SwapPreviewProductDependencies,
} from './swapPreviewProductFlow';
import { createSwapPreviewStyles } from './styles';
import { type SwapPassphraseInputHandle } from './SwapPassphraseInput';
import {
  listSwapHistory,
  reconcileSwapPending,
  submitSwapReview,
  type SwapSubmissionProductDependencies,
} from './swapSubmissionProductFlow';

import { isQuotableSwapAmount, SwapAmountInput } from './SwapAmountInput';
import { SwapResultScreen, type SwapTerminalResult } from './SwapResultScreen';
const statusLabels = {
  all: 'activity.filter.all',
  successful: 'activity.detail.status.successful',
  failed: 'activity.detail.status.failed',
  pending: 'swap.history.filter.pending',
} as const satisfies Record<SwapHistoryStatus, string>;

const emptyHistoryQuery = { search: '', status: 'all' as SwapHistoryStatus };

type ViewState =
  | Readonly<{ kind: 'form' }>
  | Readonly<{ kind: 'quotes'; quotes: readonly PathPaymentQuote[]; selected: PathPaymentQuote }>
  | Readonly<{ kind: 'review'; review: PreparedPathPaymentReview }>
  | Readonly<{ kind: 'result'; result: SwapTerminalResult; review?: PreparedPathPaymentReview }>;

type Props = Readonly<{
  account: AccountRecord;
  contacts?: ContactBook;
  initialSourceAsset?: StellarPaymentAsset;
  readFavoriteAssetKeys?: () => readonly string[];
  historyOnly?: boolean;
  historyReads?: HistoryProductDependencies;
  active: boolean;
  foreground: boolean;
  selectedAccountId: string;
  dependencies: SwapPreviewProductDependencies;
  execution: SwapSubmissionProductDependencies;
  captureSession: () => () => boolean;
  onDone: () => void;
  copyPublicText: (value: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
}>;

function assetLabel(asset: StellarPaymentAsset): string {
  return asset.kind === 'native' ? 'XLM' : asset.code + ' · ' + asset.issuer;
}

function fullPath(assets: readonly StellarPaymentAsset[]): string {
  return assets.length === 0 ? '—' : assets.map(assetLabel).join(' → ');
}

function rateLabel(
  sourceAmount: string,
  destinationAmount: string,
  sourceAsset: StellarPaymentAsset,
  destinationAsset: StellarPaymentAsset,
): string {
  const rate = swapQuoteRate(sourceAmount, destinationAmount);
  return rate ? `1 ${swapAssetCode(sourceAsset)} ≈ ${rate} ${swapAssetCode(destinationAsset)}` : '—';
}

export function SwapPreviewScreen({
  account,
  contacts,
  initialSourceAsset,
  readFavoriteAssetKeys,
  historyOnly = false,
  historyReads,
  active,
  foreground,
  selectedAccountId,
  dependencies,
  execution,
  captureSession,
  onDone,
  copyPublicText,
  openExternalUrl,
}: Props) {
  const { locale, t, formatNumber } = useLocalization();
  const styles = useThemedStyles(createSwapPreviewStyles);
  const activityStyles = useThemedStyles(createActivityStyles);
  const [assets, setAssets] = useState<Awaited<ReturnType<typeof loadSwapPreviewAssets>>>([]);
  const [loading, setLoading] = useState(true);
  const [assetLoadRevision, setAssetLoadRevision] = useState(0);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [destinationIndex, setDestinationIndex] = useState(1);
  const [mode, setMode] = useState<PathPaymentMode>('strict_send');
  const [amount, setAmount] = useState('');
  // Stellar defaults to 0.5%; basis points are the S10 Capability unit.
  const [slippageInput, setSlippageInput] = useState('50');
  const [view, setView] = useState<ViewState>({ kind: 'form' });
  const reviewCollisions = findReviewValueCollisions(
    view.kind === 'review'
      ? [
          view.review.source,
          view.review.destination,
          assetLabel(view.review.sourceAsset),
          assetLabel(view.review.destinationAsset),
          fullPath(view.review.path),
        ]
      : [],
  );
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [passphraseRequired, setPassphraseRequired] = useState(true);
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<readonly PendingSubmissionRecord[]>([]);
  const [reconcileError, setReconcileError] = useState<string>();
  const [reconciling, setReconciling] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [spendable, setSpendable] = useState<
    | Readonly<{ kind: 'loading' | 'unavailable'; key: string; generation: number; estimatedFeeStroops?: number }>
    | Readonly<{ kind: 'ready'; key: string; generation: number; amount: string; estimatedFeeStroops?: number }>
  >({ kind: 'loading', key: '', generation: 0 });
  const [spendableRevision, setSpendableRevision] = useState(0);
  const [maxLoading, setMaxLoading] = useState(false);
  const [quoteExpiryRevision, setQuoteExpiryRevision] = useState(0);
  const [authorizing, setAuthorizing] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);
  const [requoting, setRequoting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chainRevision, setChainRevision] = useState(0);
  const [chain, setChain] = useState<Readonly<{
    scope: string;
    status: 'loading' | 'ready' | 'unavailable';
    entries: readonly HistoryEntry[];
  }>>();
  const [historySelection, setHistorySelection] = useState<Readonly<{ scope: string; operationId: string }>>();
  const attempt = useRef(0);
  const locked = useRef(false);
  const submitLocked = useRef(false);
  const reconcileLocked = useRef(false);
  const securePassphraseInput = useRef<SwapPassphraseInputHandle>(null);
  const quoteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const foregroundRef = useRef(foreground);
  foregroundRef.current = foreground;
  const spendableAttempt = useRef(0);
  const draftRevision = useRef(0);
  const renderedDraftRevision = draftRevision.current;
  const maxReadLocked = useRef(false);
  const historyVisibleRef = useRef(historyOnly || historyOpen);
  historyVisibleRef.current = historyOnly || historyOpen;
  const chainAttempt = useRef(0);
  const maxSurfaceRef = useRef(view.kind === 'form' || view.kind === 'quotes');
  maxSurfaceRef.current = view.kind === 'form' || view.kind === 'quotes';
  const historySelectionRef = useRef(historySelection);
  historySelectionRef.current = historySelection;
  const reconcileAttempt = useRef(0);
  const favoritesReader = useRef(readFavoriteAssetKeys);
  favoritesReader.current = readFavoriteAssetKeys;
  const queryScope = JSON.stringify([account.id, account.networkId, account.address, selectedAccountId]);
  const [savedQuery, setSavedQuery] = useState({ scope: queryScope, ...emptyHistoryQuery });
  const historyQuery = savedQuery.scope === queryScope ? savedQuery : emptyHistoryQuery;
  useEffect(() => {
    setSavedQuery(previous => previous.scope === queryScope ? previous : { scope: queryScope, ...emptyHistoryQuery });
  }, [queryScope]);
  const chainScope = JSON.stringify([account.id, account.networkId, account.address, selectedAccountId, foreground]);
  useEffect(() => {
    historySelectionRef.current = undefined;
    setHistorySelection(undefined);
  }, [active, chainScope]);
  useEffect(() => () => { reconcileAttempt.current += 1; }, [active, captureSession, chainScope, execution]);
  const pickerBalances = assets.map(asset => ({
    asset: asset.kind === 'native' ? ({ kind: 'native', code: 'XLM' } as const) : asset,
    balance: asset.balance,
  }));
  const selectedSourceAsset = assets[sourceIndex];
  const spendableKey = JSON.stringify([
    account.id,
    account.networkId,
    account.address,
    selectedSourceAsset ? assetLabel(selectedSourceAsset) : '',
  ]);

  const visibleSpendable =
    active &&
    foreground &&
    !loading &&
    selectedAccountId === account.id &&
    spendable.key === spendableKey &&
    spendable.generation === spendableAttempt.current
      ? spendable
      : ({ kind: 'loading', estimatedFeeStroops: undefined } as const);
  const readySpendableGeneration = visibleSpendable.kind === 'ready' ? visibleSpendable.generation : undefined;

  const chooseSource = (index: number) => {
    if (index !== sourceIndex) spendableAttempt.current += 1;
    setSourceIndex(index);
  };

  const clearPassphrase = useCallback(() => {
    securePassphraseInput.current?.clear();
    setHasPassphrase(false);
    setAuthorizing(false);
  }, []);

  const resetQuotes = useCallback(() => {
    if (maxReadLocked.current) {
      maxReadLocked.current = false;
      setMaxLoading(false);
      setSpendableRevision(current => current + 1);
    }
    draftRevision.current += 1;
    attempt.current += 1;
    clearTimeout(quoteTimer.current);
    locked.current = false;
    setBusy(false);
    setRequoting(false);
    setError(undefined);
    setPassphraseRequired(true);
    clearPassphrase();
    setView({ kind: 'form' });
    setSettingsVisible(false);
  }, [clearPassphrase]);

  const historyVisible = historyOnly || historyOpen;
  useEffect(() => {
    const generation = ++chainAttempt.current;
    if (!historyVisible || !foreground || !active || selectedAccountId !== account.id || historyReads?.networkId !== account.networkId) {
      setChain(undefined);
      return;
    }
    const session = captureSession();
    const valid = () => chainAttempt.current === generation && foregroundRef.current && session();
    if (!valid()) return;
    const cached = readHistoryCacheSnapshotBestEffort(historyReads, account)?.entries ?? [];
    setChain(previous => ({
      scope: chainScope,
      status: 'loading',
      entries: previous?.scope === chainScope ? previous.entries : cached,
    }));
    void loadSwapChainHistory(historyReads, account, valid)
      .then(entries => {
        if (valid()) setChain({ scope: chainScope, status: 'ready', entries });
      })
      .catch(() => {
        if (!valid()) return;
        setChain(previous => ({
          scope: chainScope,
          status: 'unavailable',
          entries: previous?.scope === chainScope ? previous.entries : cached,
        }));
      });
    return () => {
      chainAttempt.current += 1;
    };
  }, [account, active, captureSession, chainRevision, chainScope, foreground, historyReads, historyVisible, selectedAccountId]);

  useEffect(() => {
    const generation = ++attempt.current;
    draftRevision.current += 1;
    locked.current = false;
    setAssets([]);
    setSourceIndex(0);
    setDestinationIndex(1);
    setMode('strict_send');
    setDirectOnly(false);
    setRequoting(false);
    setSettingsVisible(false);
    setAmount('');
    setView({ kind: 'form' });
    setError(undefined);
    setBusy(false);
    clearPassphrase();
    setPassphraseRequired(true);
    setSubmitting(false);
    setHistory([]);
    setReconcileError(undefined);
    setReconciling(false);
    setLoading(active);
    if (!active)
      return () => {
        draftRevision.current += 1;
        attempt.current += 1;
      };
    const session = captureSession();
    const valid = () => attempt.current === generation && session();
    if (!valid()) {
      setLoading(false);
      setError(t('swap.error.session'));
      return () => {
        draftRevision.current += 1;
        attempt.current += 1;
      };
    }
    try {
      setHistory(listSwapHistory(execution, account, valid));
    } catch (caught) {
      if (valid()) setReconcileError(errorText(caught, t));
    }
    const favoriteKeys = historyOnly ? [] : favoritesReader.current?.() ?? [];
    if (historyOnly) setLoading(false);
    else
      loadSwapPreviewAssets(dependencies, account, valid)
        .then(available => {
          if (!valid()) return;
          const source = initialSourceAsset
            ? available.findIndex(asset => assetKey(asset) === assetKey(initialSourceAsset))
            : Math.max(0, available.findIndex(asset => asset.kind === 'native'));
          if (source < 0) throw new Error('swap-initial-asset-unavailable');
          if (available.length < 2) throw new Error('swap-assets-unavailable');
          const counter = preferredCounterAsset(
            available.filter(asset => !asset.defaultReceiveUnavailable), available[source], account.networkId, favoriteKeys,
          );
          const destination = counter ? available.indexOf(counter) : -1;
          setSourceIndex(source);
          setDestinationIndex(destination);
          setAssets(available.map(({ defaultReceiveUnavailable: _defaultOnly, ...asset }) => asset));
        })
        .catch(caught => {
          if (!valid()) return;
          setError(errorText(caught, t));
        })
        .finally(() => {
          if (valid()) setLoading(false);
        });
    return () => {
      draftRevision.current += 1;
      attempt.current += 1;
    };
  }, [
    account,
    initialSourceAsset,
    historyOnly,
    active,
    assetLoadRevision,
    captureSession,
    clearPassphrase,
    dependencies,
    execution,
    t,
  ]);

  const startQuote = useCallback(
    async (manualRefresh = false) => {
      if (
        renderedDraftRevision !== draftRevision.current ||
        !foregroundRef.current ||
        historyVisibleRef.current ||
        busy ||
        maxLoading ||
        locked.current ||
        assets.length < 2 ||
        !isQuotableSwapAmount(amount)
      )
        return;
      clearTimeout(quoteTimer.current);
      const sourceAsset = assets[sourceIndex];
      const destinationAsset = assets[destinationIndex];
      if (!sourceAsset || !destinationAsset) return;
      // Invalidate callbacks captured by the discarded quote even if the refresh fails.
      draftRevision.current += 1;
      locked.current = true;
      const generation = ++attempt.current;
      const session = captureSession();
      const valid = () => generation === attempt.current && foregroundRef.current && session();
      setBusy(true);
      setRequoting(manualRefresh);
      setError(previous =>
        previous === t('swap.error.expired') || previous === t('swap.error.expiredTransaction') ? previous : undefined,
      );
      setView({ kind: 'form' });
      setSettingsVisible(false);
      try {
        const result = await requestSwapPreviewQuotes(
          dependencies,
          account,
          {
            mode,
            fixedAmount: amount,
            ...(directOnly ? { directOnly: true } : {}),
            sourceAsset,
            destinationAsset,
          },
          valid,
        );
        if (valid()) {
          draftRevision.current += 1;
          setError(undefined);
          setView({ kind: 'quotes', ...result, selected: result.best });
        }
      } catch (caught) {
        if (valid()) setError(errorText(caught, t));
      } finally {
        if (generation === attempt.current) {
          locked.current = false;
          if (valid()) {
            setBusy(false);
            setRequoting(false);
          }
        }
      }
    },
    [
      account,
      amount,
      assets,
      busy,
      maxLoading,
      captureSession,
      dependencies,
      destinationIndex,
      directOnly,
      mode,
      renderedDraftRevision,
      sourceIndex,
      t,
    ],
  );

  const quoteRequest = useRef(startQuote);
  quoteRequest.current = startQuote;
  useEffect(() => {
    if (
      !active ||
      !foreground ||
      selectedAccountId !== account.id ||
      loading ||
      settingsVisible ||
      historyVisible ||
      view.kind !== 'form' ||
      locked.current ||
      maxLoading ||
      assets.length < 2 ||
      !isQuotableSwapAmount(amount)
    )
      return undefined;
    const timer = setTimeout(() => {
      void quoteRequest.current();
    }, 500);
    quoteTimer.current = timer;
    return () => clearTimeout(timer);
  }, [
    account.id,
    active,
    foreground,
    selectedAccountId,
    loading,
    settingsVisible,
    historyVisible,
    view.kind,
    assets,
    amount,
    maxLoading,
    mode,
    directOnly,
    sourceIndex,
    destinationIndex,
  ]);

  useEffect(() => {
    // The captured session guard independently retires an in-flight signature on real background.
    if (!foreground && !loading && (view.kind === 'form' || view.kind === 'quotes')) resetQuotes();
  }, [foreground, loading, view.kind, resetQuotes]);

  const startReview = useCallback(async () => {
    if (
      renderedDraftRevision !== draftRevision.current ||
      !foregroundRef.current ||
      historyVisibleRef.current ||
      view.kind !== 'quotes' ||
      busy ||
      maxLoading ||
      locked.current ||
      readySpendableGeneration !== spendableAttempt.current
    )
      return;
    // UI must fail before loading ledger or building XDR. The Capability
    // independently enforces monotonic expiry for the final review.
    if (Date.now() >= view.selected.expiresAtUnixMs) {
      setError(t('swap.error.expired'));
      return;
    }
    const slippageText = slippageInput.trim();
    if (!/^(0|[1-9]\d{0,3})$/.test(slippageText) || Number(slippageText) > 1000) {
      setError(t('swap.error.slippage'));
      return;
    }
    locked.current = true;
    const generation = ++attempt.current;
    const session = captureSession();
    const valid = () => generation === attempt.current && foregroundRef.current && session();
    setBusy(true);
    setError(undefined);
    try {
      const review = await prepareSwapPreviewReview(dependencies, account, view.selected, Number(slippageText), valid);
      if (valid()) {
        draftRevision.current += 1;
        execution.walletAuthentication?.prepare(review, account.id, t('swap.preview.title'));
        setPassphraseRequired(!execution.walletAuthentication?.offered(review));
        setView({ kind: 'review', review });
      }
    } catch (caught) {
      if (valid()) setError(errorText(caught, t));
    } finally {
      if (generation === attempt.current) {
        locked.current = false;
        if (valid()) setBusy(false);
      }
    }
  }, [
    account,
    busy,
    maxLoading,
    captureSession,
    dependencies,
    execution,
    renderedDraftRevision,
    readySpendableGeneration,
    slippageInput,
    t,
    view,
  ]);

  const reviewDeadline = view.kind === 'review'
    ? Math.min(view.review.quote.expiresAtUnixMs, view.review.expiresAtUnixSeconds * 1000)
    : undefined;
  const expireReview = useCallback(() => {
    if (view.kind !== 'review' || renderedDraftRevision !== draftRevision.current) return;
    resetQuotes();
    setError(t(Date.now() >= view.review.expiresAtUnixSeconds * 1000
      ? 'swap.error.expiredTransaction' : 'swap.error.expired'));
  }, [renderedDraftRevision, resetQuotes, t, view]);

  useEffect(() => {
    if (!active || !foreground || historyVisible || submitting || reviewDeadline === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      const remaining = reviewDeadline - Date.now();
      if (remaining > 0) timer = setTimeout(checkExpiry, Math.min(remaining, 30_000));
      // Let the current attempt settle; never replace a pending submission
      // with an editable draft while the native prompt or broadcast is open.
      else if (!submitLocked.current) expireReview();
    };
    checkExpiry();
    return () => clearTimeout(timer);
  }, [active, expireReview, foreground, historyVisible, reviewDeadline, submitting]);

  const confirmSwap = useCallback(async () => {
    if (
      view.kind !== 'review' || renderedDraftRevision !== draftRevision.current ||
      busy || submitting || submitLocked.current || !foregroundRef.current || historyVisibleRef.current
    ) return;
    if (reviewDeadline !== undefined && Date.now() >= reviewDeadline) {
      expireReview();
      return;
    }
    // Never initiate a second trade while prior submission for this account
    // could still be on the network.
    if (history.some(record => record.state === 'uncertain' || record.state === 'submitting')) {
      setError(t('swap.error.pending'));
      return;
    }
    // Consume the password only for the direct D1 SDK call. It never enters
    // React state, a render prop, or the async callback's dependencies.
    const passphrase = passphraseRequired ? securePassphraseInput.current?.consume() : undefined;
    if (passphraseRequired && !passphrase) return;
    submitLocked.current = true;
    const generation = ++attempt.current;
    const session = captureSession();
    const valid = () => generation === attempt.current && foregroundRef.current && session();
    setHasPassphrase(false);
    setSubmitting(true);
    setError(undefined);
    try {
      if (!valid()) throw new Error('swap-session-stale');
      const result = await submitSwapReview(execution, account, view.review, valid, passphrase);
      if (!valid()) return;
      if (result.status === 'passphrase-required') {
        if (reviewDeadline !== undefined && Date.now() >= reviewDeadline) {
          expireReview();
          return;
        }
        setPassphraseRequired(true);
        setAuthorizing(true);
        return;
      }
      setPassphraseRequired(true);
      setAuthorizing(false);
      setView({ kind: 'result', result, review: view.review });
      try {
        setHistory(listSwapHistory(execution, account, valid));
      } catch {
        // A local history read can fail AFTER Horizon acceptance. Never tell
        // the user the signed transaction failed or suggest retrying it.
        if (valid()) setReconcileError(t('swap.error.historyUnavailable'));
      }
    } catch (caught) {
      if (valid()) {
        if (!passphraseRequired) {
          if (isWalletBiometricCancellation(caught)) {
            if (reviewDeadline !== undefined && Date.now() >= reviewDeadline) expireReview();
            else clearPassphrase();
            return;
          }
          clearPassphrase();
          setView({ kind: 'form' });
        }
        setError(errorText(caught, t));
      }
    } finally {
      // No replacement can acquire this lock before its sole owner settles,
      // even if expiry has already retired the Review generation.
      submitLocked.current = false;
      setSubmitting(false);
    }
  }, [account, busy, captureSession, clearPassphrase, execution, expireReview, history, passphraseRequired, renderedDraftRevision, reviewDeadline, submitting, t, view]);

  const backFromReview = useCallback(() => {
    if (renderedDraftRevision !== draftRevision.current || submitLocked.current || submitting) return;
    resetQuotes();
  }, [renderedDraftRevision, resetQuotes, submitting]);

  useEffect(() => {
    if (!active || !foreground || historyVisible || view.kind !== 'review') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      backFromReview();
      return true;
    });
    return () => back.remove();
  }, [active, backFromReview, foreground, historyVisible, view.kind]);

  const checkPending = useCallback(async () => {
    if (reconcileLocked.current || submitting || busy || !active ||
        selectedAccountId !== account.id || !foregroundRef.current) return;
    const session = captureSession();
    if (!session()) return;
    reconcileLocked.current = true;
    // Closing history can resume the quote timer without retiring this
    // original-hash check. Only the owning route/account/network can apply it.
    const generation = ++reconcileAttempt.current;
    const valid = () => generation === reconcileAttempt.current && foregroundRef.current && session();
    setReconcileError(undefined);
    setReconciling(true);
    try {
      await reconcileSwapPending(execution, account, valid);
      if (valid()) {
        setHistory(listSwapHistory(execution, account, valid));
        if (historyVisibleRef.current) setChainRevision(previous => previous + 1);
      }
    } catch (caught) {
      if (valid()) setReconcileError(errorText(caught, t));
    } finally {
      // This request keeps sole ownership of the lock until it settles, even after its view session expires.
      reconcileLocked.current = false;
      setReconciling(false);
    }
  }, [account, active, busy, captureSession, execution, selectedAccountId, submitting, t]);

  const spendableSurfaceActive = view.kind === 'form' || view.kind === 'quotes';
  useEffect(() => {
    const generation = ++spendableAttempt.current;
    maxReadLocked.current = false;
    setMaxLoading(false);
    if (
      !active ||
      !foreground ||
      loading ||
      !spendableSurfaceActive ||
      selectedAccountId !== account.id ||
      !selectedSourceAsset
    )
      return;
    const session = captureSession();
    const valid = () => generation === spendableAttempt.current && foregroundRef.current && session();
    setSpendable({ kind: 'loading', key: spendableKey, generation });
    let estimatedFeeStroops: number | undefined;
    void loadSwapSourceSpendable(dependencies, account, selectedSourceAsset, valid, fee => {
      estimatedFeeStroops = fee;
    })
      .then(amount => {
        if (!valid()) return;
        setSpendable(
          amount === undefined
            ? { kind: 'unavailable', key: spendableKey, generation, estimatedFeeStroops }
            : { kind: 'ready', key: spendableKey, generation, amount, estimatedFeeStroops },
        );
      })
      .catch(() => {
        if (valid()) setSpendable({ kind: 'unavailable', key: spendableKey, generation });
      });
    return () => {
      spendableAttempt.current += 1;
    };
  }, [
    account,
    active,
    assets,
    captureSession,
    dependencies,
    foreground,
    loading,
    spendableSurfaceActive,
    selectedAccountId,
    selectedSourceAsset,
    spendableKey,
    spendableRevision,
  ]);

  // Quote freshness is a presentation timer, not the transaction authority.
  // A background/route transition removes the timer; a fresh route replaces
  // it. Real quotes expire within 30s, and the cap avoids timer overflow.
  useEffect(() => {
    if (view.kind !== 'quotes' || !active || !foreground || selectedAccountId !== account.id) return;
    const remainingMs = view.selected.expiresAtUnixMs - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return;
    const timer = setTimeout(() => setQuoteExpiryRevision(current => current + 1), Math.min(remainingMs, 30_000));
    return () => clearTimeout(timer);
  }, [account.id, active, foreground, quoteExpiryRevision, selectedAccountId, view]);

  const applyMax = async () => {
    if (
      !active ||
      !foregroundRef.current ||
      !spendableSurfaceActive ||
      !maxSurfaceRef.current ||
      selectedAccountId !== account.id ||
      !selectedSourceAsset ||
      maxLoading ||
      maxReadLocked.current ||
      busy ||
      locked.current ||
      historyVisibleRef.current ||
      renderedDraftRevision !== draftRevision.current ||
      visibleSpendable.kind !== 'ready' ||
      visibleSpendable.generation !== spendableAttempt.current ||
      !isQuotableSwapAmount(visibleSpendable.amount)
    )
      return;
    const generation = ++spendableAttempt.current;
    maxReadLocked.current = true;
    locked.current = true;
    const draft = draftRevision.current;
    const session = captureSession();
    const valid = () =>
      generation === spendableAttempt.current &&
      draft === draftRevision.current &&
      maxSurfaceRef.current &&
      foregroundRef.current &&
      session();
    setMaxLoading(true);
    setSpendable({ kind: 'loading', key: spendableKey, generation });
    try {
      let estimatedFeeStroops: number | undefined;
      const amount = await loadSwapSourceSpendable(dependencies, account, selectedSourceAsset, valid, fee => {
        estimatedFeeStroops = fee;
      });
      if (!valid()) return;
      setSpendable(
        amount === undefined
          ? { kind: 'unavailable', key: spendableKey, generation, estimatedFeeStroops }
          : { kind: 'ready', key: spendableKey, generation, amount, estimatedFeeStroops },
      );
      if (amount !== undefined && isQuotableSwapAmount(amount)) {
        maxReadLocked.current = false;
        resetQuotes();
        setMode('strict_send');
        setAmount(stripAmountPadding(amount));
      }
    } catch {
      if (valid()) setSpendable({ kind: 'unavailable', key: spendableKey, generation });
    } finally {
      if (generation === spendableAttempt.current) {
        maxReadLocked.current = false;
        locked.current = false;
        setMaxLoading(false);
      }
    }
  };

  const unresolved = history.some(record => record.state === 'uncertain' || record.state === 'submitting');
  const accountCurrent = selectedAccountId === account.id && active;
  if (!accountCurrent) {
    return renderSwapUnavailable(styles, t, onDone);
  }

  const close = () => {
    reconcileAttempt.current += 1;
    draftRevision.current += 1;
    spendableAttempt.current += 1;
    attempt.current += 1;
    clearTimeout(quoteTimer.current);
    clearPassphrase();
    onDone();
  };

  const selectedQuote = view.kind === 'quotes' ? view.selected : undefined;
  const routeLabels = settingsVisible && view.kind === 'quotes' ? swapRouteLabels(view.quotes) : [];
  const quoteExpired = selectedQuote !== undefined && Date.now() >= selectedQuote.expiresAtUnixMs;
  const sourceAmount =
    mode === 'strict_send' ? amount : selectedQuote ? stripAmountPadding(selectedQuote.sourceAmount) : '';
  const destinationAmount =
    mode === 'strict_receive' ? amount : selectedQuote ? stripAmountPadding(selectedQuote.destinationAmount) : '';
  const liveQuote = selectedQuote && !quoteExpired ? selectedQuote : undefined;
  const quoteProtection = liveQuote
    ? swapQuoteProtectionDisplay(liveQuote, slippageInput.trim(), dependencies.quotes)
    : undefined;
  const preparing = busy && view.kind === 'quotes';
  const directOnlyDisabled = preparing || !active || !foreground || selectedAccountId !== account.id;
  const settingsAvailable = isQuotableSwapAmount(amount);
  const refreshQuote = {
    label: t('swap.preview.requote'),
    busy: requoting,
    disabled: busy || maxLoading || submitting || authorizing || !foreground || !active ||
      !settingsAvailable || assets.length < 2 || destinationIndex < 0 || loading,
    onPress: () => {
      if (view.kind !== 'review') {
        void startQuote(true);
        return;
      }
      if (
        renderedDraftRevision !== draftRevision.current ||
        !foregroundRef.current ||
        historyVisibleRef.current ||
        locked.current ||
        submitLocked.current ||
        submitting ||
        authorizing
      ) return;
      resetQuotes();
    },
  };
  const routeSettings = settingsAvailable ? (
    <View style={[styles.row, styles.quoteSettingRow]}>
      <Text style={[styles.label, styles.flexibleText]}>{t('swap.form.multiPath')}</Text>
      <NativeIconButton
        label={t('swap.settings.open')}
        icon={<AppIcon name="settings" size={18} />}
        disabled={directOnlyDisabled}
        onPress={() => {
          if (!directOnlyDisabled && foregroundRef.current && !historyVisibleRef.current &&
              renderedDraftRevision === draftRevision.current)
            setSettingsVisible(true);
        }}
      />
    </View>
  ) : null;
  const editAmount = (nextMode: PathPaymentMode, value: string) => {
    if (preparing) return;
    setMode(nextMode);
    setAmount(value);
    resetQuotes();
  };

  const openHistorySession = captureSession();
  const openHistory = () => {
    if (historyVisibleRef.current || !foregroundRef.current || !openHistorySession() || submitLocked.current || locked.current)
      return;
    historyVisibleRef.current = true;
    clearTimeout(quoteTimer.current);
    setHistoryOpen(true);
  };
  const dismissHistory = () => {
    if (historyOnly && reconcileLocked.current) return;
    chainAttempt.current += 1;
    historySelectionRef.current = undefined;
    setHistorySelection(undefined);
    if (historyOnly) close();
    else {
      historyVisibleRef.current = false;
      setChain(undefined);
      setHistoryOpen(false);
    }
  };
  const historyAction = {
    label: t('swap.history.title'),
    icon: <AppIcon name="history" size={20} />,
    onPress: openHistory,
    disabled: busy || submitting || maxLoading || !foreground,
  };
  const showCheck = unresolved || (view.kind === 'result' && view.result.status === 'uncertain');
  const recoveryAction = showCheck ? (
    <NativeButton
      label={t('swap.history.check')}
      loading={reconciling}
      loadingLabel={t('swap.history.checking')}
      disabled={reconciling || busy || submitting}
      onPress={() => void checkPending()}
      size="md"
      variant="quiet"
    />
  ) : null;
  const recoveryError = reconcileError ? (
    <Text accessibilityLiveRegion="assertive" style={styles.error}>{reconcileError}</Text>
  ) : null;
  const scopedChain = chain?.scope === chainScope && foreground ? chain : undefined;
  const rows = historyVisible ? projectSwapHistory(account, history, scopedChain?.entries ?? []) : [];
  const { entries: historyEntries, localSwaps } = swapActivityEntries(account, rows);
  const selectedHistory = active && foreground && historySelection?.scope === chainScope
    ? historyEntries.find(entry => entry.id === historySelection.operationId)
    : undefined;
  const selectedLocalSwap = selectedHistory && localSwaps.get(selectedHistory.id);
  const captureHistoryOutput = () => {
    const session = captureSession();
    const selection = historySelection;
    return () => foregroundRef.current && historyVisibleRef.current && historySelectionRef.current === selection && session();
  };
  const pendingDetail = selectedLocalSwap?.state === 'uncertain' || selectedLocalSwap?.state === 'submitting';
  const closeHistoryDetail = () => {
    historySelectionRef.current = undefined;
    setHistorySelection(undefined);
  };
  const historyBack = () => {
    if (selectedHistory) closeHistoryDetail();
    else dismissHistory();
  };
  function changeHistoryQuery(change: Partial<typeof emptyHistoryQuery>) {
    if (!active || !foregroundRef.current || !historyVisibleRef.current || historySelectionRef.current !== historySelection || !openHistorySession()) return;
    setSavedQuery(previous => previous.scope === queryScope ? { ...previous, ...change } : previous);
  }
  function refreshHistory() {
    if (!active || !foregroundRef.current || !historyVisibleRef.current || historySelectionRef.current !== historySelection ||
        reconciling || scopedChain?.status === 'loading' || !openHistorySession()) return;
    chainAttempt.current += 1;
    setChainRevision(previous => previous + 1);
  }
  const visibleHistoryEntries = historyVisible && !selectedHistory
    ? filterSwapHistoryEntries(historyEntries, localSwaps, historyQuery.search, historyQuery.status)
    : [];
  const historyScreen = historyVisible ? (
    selectedHistory ? (
      <OperationDetailsScreen
        key={selectedHistory.id}
        account={account}
        accounts={[account]}
        operationId={selectedHistory.id}
        dependencies={historyReads}
        localSwap={selectedLocalSwap}
        loadingLayout={selectedHistory.kind === 'path-payment' ? 'swap' : 'standard'}
        active={active && foreground && historyVisible}
        invalidationRevision={chainRevision}
        onBack={closeHistoryDetail}
        openExternalUrl={async url => {
          if (!captureHistoryOutput()()) throw new Error('swap-history-retired');
          await openExternalUrl(url);
        }}
        copyPublicText={async value => {
          if (!captureHistoryOutput()()) throw new Error('swap-history-retired');
          await copyPublicText(value);
        }}
        projectExplorerUrl={hash => transactionExplorerUrl(account.networkId, hash)}
        afterDetails={pendingDetail ? <>{recoveryAction}{recoveryError}</> : null}
      />
    ) : (
    <Screen scrollable={false} contentInset="none">
      {renderSwapHeader(
        t,
        historyBack,
        !selectedHistory && historyOnly && reconciling,
        t('swap.history.title'),
        !selectedHistory && historyReads ? headerRefreshAction({
          label: t('swap.history.refresh'),
          onPress: refreshHistory,
          busy: scopedChain?.status === 'loading',
          disabled: !foreground || reconciling,
        }) : undefined,
      )}
      {renderActivityEntries({
        entries: visibleHistoryEntries, localSwaps, now: new Date(), locale, t, formatNumber, styles: activityStyles,
        avatarActive: active && foreground,
        onOpenOperation: operationId => {
          if (!active || !foregroundRef.current || !historyVisibleRef.current || !openHistorySession()) return;
          const selection = { scope: chainScope, operationId };
          historySelectionRef.current = selection;
          setHistorySelection(selection);
        },
        refreshControl: historyReads ? <RefreshControl
          refreshing={scopedChain?.status === 'loading' && rows.length > 0}
          onRefresh={refreshHistory}
          enabled={active && foreground && !reconciling}
        /> : undefined,
        ListHeaderComponent: (
          <>
            <ListQueryHeader style={activityStyles.controls}>
              <ListSearchField
                label={t('swap.history.search')}
                placeholder={t(historyQuery.status === 'failed' || historyQuery.status === 'pending'
                  ? 'swap.history.hash'
                  : 'swap.history.searchPlaceholder')}
                value={historyQuery.search}
                onChangeText={search => changeHistoryQuery({ search })}
              />
              <View style={activityStyles.filterOptions}>
                {(['all', 'successful', 'failed', 'pending'] as const).map(status => (
                  <SelectableChip
                    key={status}
                    appearance="filter"
                    label={t(statusLabels[status])}
                    selected={historyQuery.status === status}
                    onPress={() => changeHistoryQuery({ status })}
                  />
                ))}
              </View>
            </ListQueryHeader>
            {scopedChain?.status === 'loading' && rows.length === 0 ? <ListLoadingPlaceholder title={t('swap.preview.loading')} /> : null}
            {scopedChain?.status === 'unavailable' ? (
              <Text accessibilityLiveRegion="polite" style={styles.secondary}>{t('swap.history.chainUnavailable')}</Text>
            ) : null}
            {error && historyOnly ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
            {recoveryError}
            {recoveryAction}
            {rows.length > 0 && visibleHistoryEntries.length === 0 ? (
              <Text style={styles.secondary}>{t('swap.history.noMatches')}</Text>
            ) : null}
            {rows.length === 0 && !reconcileError && (scopedChain?.status === 'ready' || !historyReads) ? (
              <Text style={styles.secondary}>{t('swap.history.empty')}</Text>
            ) : null}
          </>
        ),
      })}
    </Screen>
    )
  ) : null;

  if (historyOnly) return historyScreen;
  const historyModal = historyOpen && foreground ? (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={historyBack}>
      <SafeAreaProvider>{historyScreen}</SafeAreaProvider>
    </Modal>
  ) : null;

  if (view.kind === 'result') {
    return (
      <Screen scrollable={false} contentInset="none">
        <CenteredPageHeader
          contentAligned
          iconStyle="lucide"
          title={t('send.result.pageTitle')}
          backLabel={t('common.back')}
          onBack={close}
          action={historyAction}
        />
        <SwapResultScreen
          key={JSON.stringify(view.result)}
          account={account}
          result={view.result}
          review={view.review}
          captureSession={captureSession}
          copyPublicText={copyPublicText}
          openExternalUrl={openExternalUrl}
          onDone={close}
        >
          {recoveryAction}
          {recoveryError}
        </SwapResultScreen>
        {historyModal}
      </Screen>
    );
  }

  const renderReview = () => {
    if (view.kind !== 'review') return null;
    const review = view.review;
    const accountCard = review.source === review.destination ? renderReviewedAccountCard({
      book: contacts, account, address: review.source, networkId: review.networkId,
      label: t('swap.preview.account'), active: active && foreground && !submitting,
      forceFullAddress: findReviewValueCollisions([
        review.source,
        ...[review.sourceAsset, ...review.path, review.destinationAsset].flatMap(asset => asset.kind === 'credit' ? [asset.issuer] : []),
      ]).has(review.source),
    }) : null;
    const cancelPrompt = () => {
      clearPassphrase();
      setError(undefined);
    };
    const prompt = (
      <PassphrasePrompt
        embedded
        visible={authorizing && view.kind === 'review'}
        active={foreground && active}
        busy={submitting}
        confirmLabel={t('passphrase.prompt.sign')}
        busyLabel={t('passphrase.review.submitting')}
        inputRef={securePassphraseInput}
        hasValue={hasPassphrase}
        error={error}
        onPresenceChange={setHasPassphrase}
        onConfirm={() => void confirmSwap()}
        expiresAtUnixMs={submitting ? undefined : reviewDeadline}
        onExpire={expireReview}
        onCancel={cancelPrompt}
      />
    );
    const reviewSheet = (
      <TransactionReviewSheet
        busy={submitting}
        headerActions={authorizing ? undefined : [{ ...refreshQuote, icon: 'refresh' }]}
        authorizing={authorizing}
        closeLabel={t('common.close')}
        onClose={() => {
          if (submitLocked.current || renderedDraftRevision !== draftRevision.current) return;
          if (authorizing) cancelPrompt();
          else backFromReview();
        }}
      >
        {authorizing ? (
          <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {prompt}
          </ScrollView>
        ) : (
          <>
            {prompt}
            <ScrollView style={bottomSheetContentScrollStyle} contentContainerStyle={styles.reviewBody} keyboardShouldPersistTaps="handled">
              <SwapAmountsSummary review={view.review} active={active && foreground && !submitting} />
              <SwapQuoteDetails>
                <SwapQuoteLine
                  label={t('swap.preview.rate')}
                  value={rateLabel(
                    view.review.quotedSourceAmount,
                    view.review.quotedDestinationAmount,
                    view.review.sourceAsset,
                    view.review.destinationAsset,
                  )}
                />
                <SwapQuoteLine
                  label={t(view.review.mode === 'strict_send' ? 'swap.preview.minReceive' : 'swap.preview.maxSend')}
                  value={
                    view.review.mode === 'strict_send'
                      ? `${formatDisplayAmount(view.review.destinationMinimum)} ${swapAssetCode(view.review.destinationAsset)}`
                      : `${formatDisplayAmount(view.review.sourceMaximum)} ${swapAssetCode(view.review.sourceAsset)}`
                  }
                />
                <SwapQuoteLine label={t('swap.preview.fee')} value={formatSwapFee(view.review.fee)} />
                <SwapQuoteLine label={t('swap.preview.slippagePercent')} value={`${view.review.slippageBps / 100}%`} />
                <SwapQuoteLine
                  label={t('swap.preview.expires')}
                  value={new Date(reviewDeadline ?? view.review.expiresAtUnixSeconds * 1000).toLocaleString()}
                />
              </SwapQuoteDetails>
              {accountCard}
              <ReviewRows>
                <ReviewLine label={t('review.network')} value={reviewNetworkLabel(view.review.networkId)} />
                {view.review.memo ? (
                  <ReviewLine
                    label={t('send.review.memo')}
                    value={t('send.memo.type.' + view.review.memo.type) + ' · ' + view.review.memo.value}
                  />
                ) : null}
                {view.review.source === view.review.destination && !accountCard ? (
                  <ReviewLine label={t('swap.preview.account')} value={view.review.source} />
                ) : null}
                {view.review.source !== view.review.destination ? (
                  <ReviewLine label={t('swap.preview.from')} value={view.review.source} />
                ) : null}
                {view.review.source !== view.review.destination ? (
                  <ReviewLine label={t('swap.preview.to')} value={view.review.destination} />
                ) : null}
              </ReviewRows>
              <ReviewDetails appearance="card">
                <ReviewRows>
                  <ReviewLine label={t('swap.preview.mode')} value={t('swap.preview.' + view.review.mode)} />
                  <ReviewLine
                    label={t('swap.preview.path')}
                    value={fullPath([view.review.sourceAsset, ...view.review.path, view.review.destinationAsset])}
                    summaryLabel={[view.review.sourceAsset, ...view.review.path, view.review.destinationAsset]
                      .map(swapAssetCode)
                      .join(' → ')}
                    publicIdentity
                    forceFull={hasReviewValueCollision(
                      fullPath([view.review.sourceAsset, ...view.review.path, view.review.destinationAsset]),
                      reviewCollisions,
                    )}
                  />
                </ReviewRows>
              </ReviewDetails>
              {unresolved ? (
                <View style={styles.notice}>
                  <Text style={styles.error}>{t('swap.error.pending')}</Text>
                  <NativeButton label={t('swap.history.title')} onPress={openHistory} variant="quiet" />
                </View>
              ) : null}
              {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
            </ScrollView>
            <View style={styles.reviewFooter} testID="swap-primary-footer">
              <NativeButton
                label={t('swap.preview.confirm')}
                loading={submitting}
                loadingLabel={t('passphrase.review.submitting')}
                disabled={busy || submitting || unresolved || authorizing || !foreground || !active}
                onPress={() => {
                  if (
                    renderedDraftRevision !== draftRevision.current ||
                    busy || submitting || unresolved || authorizing || !foregroundRef.current || !active
                  ) return;
                  if (reviewDeadline !== undefined && Date.now() >= reviewDeadline) {
                    expireReview();
                    return;
                  }
                  setError(undefined);
                  if (passphraseRequired) setAuthorizing(true);
                  else void confirmSwap();
                }}
              />
            </View>
          </>
        )}
      </TransactionReviewSheet>
    );
    return reviewSheet;
  };

  return (
    <Screen scrollable={false} contentInset="none">
      {renderSwapHeader(
        t,
        view.kind === 'review' ? backFromReview : close,
        submitting,
        view.kind === 'review' ? t('swap.preview.exactReview') : undefined,
        undefined,
        view.kind === 'review' ? undefined : [historyAction, headerRefreshAction(refreshQuote)],
      )}

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {loading ? (
          <View
            testID="swap-form-skeleton"
            accessible
            accessibilityRole="progressbar"
            accessibilityState={{ busy: true }}
            accessibilityLabel={t('swap.preview.loading')}
          >
            <View
              style={styles.formSkeleton}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {(['pay', 'receive'] as const).map(side => (
                <React.Fragment key={side}>
                  {side === 'receive' ? (
                    <View style={styles.switchRow} testID="swap-skeleton-switch">
                      <View style={[styles.skeletonFill, styles.skeletonSwitch]} />
                    </View>
                  ) : null}
                  <View style={styles.amountPanel} testID={`swap-skeleton-${side}`}>
                    <View style={[styles.skeletonFill, styles.skeletonLabel]} />
                    <View style={[styles.amountEntry, styles.skeletonAmountEntry]}>
                      <View style={[styles.skeletonFill, styles.skeletonAmount]} />
                      <View style={[styles.skeletonFill, styles.skeletonAsset]} />
                    </View>
                    {side === 'pay' ? (
                      <View style={[styles.row, styles.spendableRow]}>
                        <View style={[styles.skeletonFill, styles.skeletonSpendable]} />
                      </View>
                    ) : null}
                  </View>
                </React.Fragment>
              ))}
            </View>
          </View>
        ) : null}
        {!loading && assets.length < 2 ? (
          <NativeButton
            label={t('swap.preview.retryAssets')}
            size="md"
            variant="quiet"
            onPress={() => setAssetLoadRevision(current => current + 1)}
          />
        ) : null}
        {!loading && assets.length >= 2 ? (
          <>
            <View style={styles.amountPanel}>
              <Text style={styles.label}>{t('swap.preview.source')}</Text>
              <View style={styles.amountEntry}>
                <SwapAmountInput
                  accessibilityLabel={t('swap.form.payAmount')}
                  disabled={preparing}
                  onChangeAmount={value => editAmount('strict_send', value)}
                  style={styles.amountInput}
                  value={sourceAmount}
                />
                <View style={styles.amountAsset}>
                  <AssetPicker
                    key={`${account.id}:${account.networkId}:${account.address}`}
                    balances={pickerBalances}
                    selectedAsset={pickerBalances[sourceIndex].asset}
                    disabled={preparing || !active}
                    label={t('swap.preview.source')}
                    appearance="interface-flow"
                    purpose="swap"
                    compactTrigger
                    onSelect={asset => {
                      if (preparing) return;
                      const index = pickerBalances.findIndex(
                        line =>
                          line.asset.kind === asset.kind &&
                          line.asset.code === asset.code &&
                          (line.asset.kind !== 'credit' ||
                            (asset.kind === 'credit' && line.asset.issuer === asset.issuer)),
                      );
                      if (index < 0) return;
                      chooseSource(index);
                      if (index === destinationIndex) setDestinationIndex(sourceIndex);
                      setMode('strict_send');
                      setSettingsVisible(false);
                      setAmount('');
                      resetQuotes();
                    }}
                  />
                </View>
              </View>
              <View style={[styles.row, styles.spendableRow]} testID="swap-spendable-row">
                <Text numberOfLines={1} style={[styles.secondary, styles.flexibleText]}>
                  {t('swap.form.spendable')}:{' '}
                  {visibleSpendable.kind === 'ready'
                    ? `${formatDisplayAmount(visibleSpendable.amount)} ${selectedSourceAsset ? swapAssetCode(selectedSourceAsset) : ''}`
                    : t(
                        visibleSpendable.kind === 'loading'
                          ? 'swap.form.loadingSpendable'
                          : 'swap.form.spendableUnavailable',
                      )}
                </Text>
                <View style={styles.spendableAction}>
                  {visibleSpendable.kind === 'unavailable' ? (
                    <NativeIconButton
                      label={t('swap.form.retrySpendable')}
                      icon={<AppIcon name="refresh" size={18} />}
                      disabled={busy || maxLoading}
                      onPress={() => {
                        if (
                          !foregroundRef.current ||
                          historyVisibleRef.current ||
                          locked.current ||
                          renderedDraftRevision !== draftRevision.current ||
                          visibleSpendable.generation !== spendableAttempt.current ||
                          !captureSession()()
                        )
                          return;
                        spendableAttempt.current += 1;
                        setSpendableRevision(current => current + 1);
                      }}
                    />
                  ) : (
                    <NativeButton
                      label={t('swap.form.max')}
                      disabled={
                        busy ||
                        maxLoading ||
                        visibleSpendable.kind !== 'ready' ||
                        !isQuotableSwapAmount(visibleSpendable.amount)
                      }
                      onPress={() => void applyMax()}
                      size="sm"
                      variant="quiet"
                    />
                  )}
                </View>
              </View>
            </View>
            <View style={styles.switchRow}>
              <NativeIconButton
                label={t('swap.form.switchAssets')}
                icon={<AppIcon name="switchAssets" />}
                disabled={preparing || destinationIndex < 0}
                onPress={() => {
                  if (preparing || destinationIndex < 0) return;
                  chooseSource(destinationIndex);
                  setDestinationIndex(sourceIndex);
                  setMode('strict_send');
                  setSettingsVisible(false);
                  setAmount('');
                  resetQuotes();
                }}
              />
            </View>
            <View style={styles.amountPanel}>
              <Text style={styles.label}>{t('swap.preview.destination')}</Text>
              <View style={styles.amountEntry}>
                <SwapAmountInput
                  accessibilityLabel={t('swap.form.receiveAmount')}
                  disabled={preparing}
                  onChangeAmount={value => editAmount('strict_receive', value)}
                  style={styles.amountInput}
                  value={destinationAmount}
                />
                <View style={styles.amountAsset}>
                  <AssetPicker
                    key={`${account.id}:${account.networkId}:${account.address}`}
                    balances={pickerBalances}
                    selectedAsset={pickerBalances[destinationIndex]?.asset}
                    disabled={preparing || !active}
                    label={t('swap.preview.destination')}
                    appearance="interface-flow"
                    purpose="swap"
                    compactTrigger
                    onSelect={asset => {
                      if (preparing) return;
                      const index = pickerBalances.findIndex(
                        line =>
                          line.asset.kind === asset.kind &&
                          line.asset.code === asset.code &&
                          (line.asset.kind !== 'credit' ||
                            (asset.kind === 'credit' && line.asset.issuer === asset.issuer)),
                      );
                      if (index < 0 || (index === sourceIndex && destinationIndex < 0)) return;
                      setDestinationIndex(index);
                      if (index === sourceIndex) chooseSource(destinationIndex);
                      setMode('strict_send');
                      setSettingsVisible(false);
                      setAmount('');
                      resetQuotes();
                    }}
                  />
                </View>
              </View>
            </View>
            {amount && !isQuotableSwapAmount(amount) ? (
              <Text style={styles.error}>{t('swap.amount.invalid')}</Text>
            ) : null}
          </>
        ) : null}

        {(view.kind === 'form' || view.kind === 'quotes') && !loading && assets.length >= 2 ? (
          <>
            {liveQuote ? (
              <SwapQuoteDetails>
                <SwapQuoteLine
                  label={t('swap.preview.rate')}
                  value={rateLabel(
                    liveQuote.sourceAmount,
                    liveQuote.destinationAmount,
                    liveQuote.request.sourceAsset,
                    liveQuote.request.destinationAsset,
                  )}
                />
                <SwapQuoteLine
                  label={t(mode === 'strict_send' ? 'swap.preview.minReceive' : 'swap.preview.maxSend')}
                  value={quoteProtection?.value ?? '—'}
                />
                {mode === 'strict_receive' ? (
                  <SwapQuoteLine
                    label={t('swap.preview.minReceive')}
                    value={`${formatDisplayAmount(liveQuote.destinationAmount)} ${swapAssetCode(liveQuote.request.destinationAsset)}`}
                  />
                ) : null}
                <SwapQuoteLine
                  label={t('swap.preview.estimatedFee')}
                  value={
                    visibleSpendable.estimatedFeeStroops === undefined
                      ? t('swap.preview.feeOnReview')
                      : formatSwapFee(String(visibleSpendable.estimatedFeeStroops))
                  }
                />
                <SwapQuoteLine
                  label={t('swap.preview.slippagePercent')}
                  value={/^\d+$/.test(slippageInput) ? `${Number(slippageInput) / 100}%` : slippageInput}
                />
                <SwapQuoteLine
                  label={t('swap.preview.quotedUntil')}
                  value={new Date(liveQuote.expiresAtUnixMs).toLocaleTimeString()}
                />
              </SwapQuoteDetails>
            ) : null}
            {routeSettings}
            {quoteExpired && error !== t('swap.error.expired') ? (
              <Text accessibilityLiveRegion="assertive" style={styles.error}>
                {t('swap.error.expired')}
              </Text>
            ) : null}
            {settingsVisible && settingsAvailable ? (
              <BottomSheet
                animateUserClose
                variant="picker"
                visible
                onClose={() => setSettingsVisible(false)}
                closeLabel={t('common.close')}
                avoidAndroidKeyboard
                title={t('swap.settings.title')}
                pickerFooterLabel={t('swap.settings.done')}
              >
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
                  <View style={[styles.row, styles.quoteSettingRow]}>
                    <Text style={[styles.text, styles.flexibleText]}>{t('swap.form.multiPath')}</Text>
                    <AppSwitch
                      accessibilityLabel={t('swap.form.multiPath')}
                      disabled={directOnlyDisabled}
                      value={!directOnly}
                      onValueChange={enabled => {
                        const nextDirectOnly = !enabled;
                        if (
                          directOnlyDisabled ||
                          !foregroundRef.current ||
                          renderedDraftRevision !== draftRevision.current ||
                          nextDirectOnly === directOnly
                        )
                          return;
                        resetQuotes();
                        setDirectOnly(nextDirectOnly);
                      }}
                    />
                  </View>
                  <Text style={styles.label}>{t('swap.preview.slippage')}</Text>
                  <View style={styles.choices}>
                    {[10, 50, 100].map(bps => (
                      <Pressable
                        key={bps}
                        accessibilityRole="button"
                        accessibilityState={{ selected: slippageInput === String(bps) }}
                        disabled={busy}
                        onPress={() => setSlippageInput(String(bps))}
                        style={[styles.choice, slippageInput === String(bps) ? styles.choiceSelected : undefined]}
                      >
                        <Text style={styles.choiceText}>{(bps / 100).toString()}%</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    accessibilityLabel={t('swap.settings.customSlippage')}
                    editable={!busy}
                    keyboardType="number-pad"
                    value={slippageInput}
                    onChangeText={setSlippageInput}
                    style={styles.input}
                  />
                  <Text style={styles.secondary}>{t('swap.settings.slippageBpsHint')}</Text>
                  {view.kind === 'quotes' ? <Text style={styles.label}>{t('swap.preview.routes')}</Text> : null}
                  {view.kind === 'quotes'
                    ? view.quotes.map((quote, index) => {
                        const amounts = `${formatNumber(quote.sourceAmount, 7)} → ${formatNumber(quote.destinationAmount, 7)}`;
                        return (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ selected: view.selected === quote }}
                            accessibilityLabel={`${amounts}. ${t('swap.preview.path')}: ${fullPath([
                              quote.request.sourceAsset, ...quote.path, quote.request.destinationAsset,
                            ])}`}
                            disabled={busy || maxLoading}
                            key={String(index)}
                            onPress={() => {
                              if (locked.current || renderedDraftRevision !== draftRevision.current) return;
                              draftRevision.current += 1;
                              attempt.current += 1;
                              setError(undefined);
                              setView({ ...view, selected: quote });
                            }}
                            style={[styles.route, view.selected === quote ? styles.routeSelected : undefined]}
                          >
                            <Text style={styles.choiceText}>{amounts}</Text>
                            <Text style={styles.secondary}>
                              {t('swap.preview.path')}:{' '}
                              {routeLabels[index]}
                            </Text>
                          </Pressable>
                        );
                      })
                    : null}
                </ScrollView>
              </BottomSheet>
            ) : null}
          </>
        ) : null}
        {view.kind !== 'review' && error ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </ScrollView>

      {historyModal}
      {renderReview()}
      {view.kind !== 'review' ? <View style={styles.footer} testID="swap-primary-footer">
        {loading ? (
          <View style={[styles.skeletonFill, styles.skeletonFooter]} testID="swap-skeleton-footer" />
        ) : (
          <NativeButton
            label={t('swap.preview.review')}
            loading={busy && !requoting}
            loadingLabel={t('swap.preview.loading')}
            disabled={view.kind !== 'quotes' || busy || maxLoading || quoteExpired || visibleSpendable.kind !== 'ready'}
            onPress={startReview}
            size="lg"
            variant="primary"
          />
        )}
      </View> : null}
    </Screen>
  );
}

function ReviewLine({
  label,
  value,
  publicIdentity = false,
  forceFull = false,
  summaryLabel,
}: Readonly<{ label: string; value: string; publicIdentity?: boolean; forceFull?: boolean; summaryLabel?: string }>) {
  const styles = useThemedStyles(createSwapPreviewStyles);
  return (
    <View style={styles.row}>
      <Text style={[styles.label, styles.rowLabel]}>{label}</Text>
      {publicIdentity ? (
        <ReviewPublicValue
          value={value}
          style={styles.rowValue}
          inRow
          forceFull={forceFull}
          summaryLabel={summaryLabel}
        />
      ) : (
        <Text selectable style={styles.rowValue}>
          {value}
        </Text>
      )}
    </View>
  );
}

function errorText(error: unknown, t: (key: string) => string): string {
  return projectFeatureError(error, {
    fallbackMessage: t('swap.error.general'),
    messages: {
      'swap-session-stale': t('swap.error.session'),
      'swap-assets-unavailable': t('swap.error.assets'),
      'swap-initial-asset-unavailable': t('actions.swap.sourceUnavailable'),
      invalid_request: t('swap.error.invalid'),
      'swap-direct-route-unavailable': t('swap.error.directRoutes'),
      route_unavailable: t('swap.error.routes'),
      quote_unavailable: t('swap.error.routes'),
      quote_expired: t('swap.error.expired'),
      insufficient_source: t('swap.error.balance'),
      slippage_out_of_range: t('swap.error.slippage'),
      destination_no_trust: t('swap.error.trustline'),
      not_authorized: t('swap.error.trustline'),
      'swap-unresolved-pending': t('swap.error.pending'),
      path_payment_review_mismatch: t('swap.error.reviewMismatch'),
      path_payment_signer_mismatch: t('swap.error.signerMismatch'),
      'user-cancel': t('swap.error.cancelled'),
      'review-expired': t('swap.error.expiredTransaction'),
    },
  }).message;
}

export function SwapUnavailableScreen({ onDone }: Readonly<{ onDone: () => void }>) {
  const styles = useThemedStyles(createSwapPreviewStyles);
  const { t } = useLocalization();
  return renderSwapUnavailable(styles, t, onDone);
}

function renderSwapUnavailable(
  styles: ReturnType<typeof createSwapPreviewStyles>,
  t: ReturnType<typeof useLocalization>['t'],
  onBack: () => void,
) {
  return (
    <Screen scrollable={false} contentInset="none">
      {renderSwapHeader(t, onBack)}
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>{t('swap.error.session')}</Text>
      </ScrollView>
    </Screen>
  );
}

function renderSwapHeader(
  t: ReturnType<typeof useLocalization>['t'],
  onBack: () => void,
  disabled?: boolean,
  title = t('swap.preview.title'),
  action?: React.ComponentProps<typeof CenteredPageHeader>['action'],
  actions?: React.ComponentProps<typeof CenteredPageHeader>['actions'],
) {
  return (
    <CenteredPageHeader
      contentAligned
      iconStyle="lucide"
      title={title}
      backLabel={t('common.back')}
      onBack={onBack}
      backDisabled={disabled}

      action={action}
      actions={actions}

    />
  );
}
