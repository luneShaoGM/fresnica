import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import { assetSelectionKey, nativeAssetFirst, sendAssetAvailability, sendSelectableBalances } from '../assets/assetSelection';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { SendRecipientField } from './SendRecipientField';
import { SendPayerPicker } from './SendPayerPicker';
import { recheckRequestPayer } from '../../capabilities/request/requestPayers';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { AppState, Keyboard } from 'react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { DestinationPicker } from '../contacts/DestinationPicker';
import { RecipientScanSheet } from '../contacts/RecipientScanSheet';
import { ParticipantCard } from '../contacts/ParticipantCard';
import { recipientFields, type ContactBook, type ContactScanner, type Recipient } from '../contacts/contactBook';
import type { AccountRecord } from '../../capabilities/account/types';
import { loadPaymentSourceBalance } from '../../capabilities/payment/preparePayment';
import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import { sameBalanceAsset } from '../home/assetDetails';
import type { PaymentReview } from '../../capabilities/payment/buildPaymentReview';
import type { RequestPaymentIntent } from '../../capabilities/request/requestUri';
import type { StellarPaymentMemo } from '../../capabilities/stellar/types';
import { useLocalization } from '../../locale';
import { SendEntryScreen, SendFormScreen } from './SendFormScreen';
import { SendResultScreen, type SendTerminalResult } from './SendResultScreen';
import { SendReviewScreen } from './SendReviewScreen';
import { SendEntryStatus } from './SendEntryStatus';
import { projectFeatureError } from '../featureError';
import {
  buildSendReview,
  submitSendReview,
  sendAmountError,
  maxSendAmount,
  validateDestination,
  type SendProductDependencies,
} from './sendProductFlow';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { resolveRequestSendPrefill } from './requestSendPrefill';

const nativeSendAsset: BalanceAsset = { kind: 'native', code: 'XLM' };
const emptyBalances: readonly BalanceLine[] = [];

type LoadState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'blocked'; title: string; description?: string; canRetry?: boolean }>
  | Readonly<{ kind: 'ready'; balances: readonly BalanceLine[]; nativeAvailable: string; canPayFee: boolean }>;

type FlowState =
  | Readonly<{ kind: 'form' }>
  | Readonly<{ kind: 'review'; review: PaymentReview }>
  | Readonly<{ kind: 'result'; result: SendTerminalResult; recipient: Recipient; payment?: Pick<PaymentReview, 'amount' | 'asset'> }>;

// In-memory ordinary Send fields only. Never carry review, credentials, or request authority.
export type SendPayerDraft = Readonly<{
  asset: BalanceAsset;
  destination: string;
  amount: string;
  memoType: 'none' | StellarPaymentMemo['type'];
  memoValue: string;
  pickedRecipient?: string;
}>;

export type SendReviewDraft = Readonly<{
  draft: SendPayerDraft;
  expiresAtUnixSeconds?: number;
}>;

type Props = Readonly<{
  account: AccountRecord;
  payerDraft?: SendPayerDraft;
  restoredReview?: SendReviewDraft;
  initialRecipientStep?: boolean;
  onCaptureReviewDraft?: (draft?: SendReviewDraft) => void;
  payerAccounts?: readonly AccountRecord[];
  onChangePayer?: (payer: AccountRecord, draft: SendPayerDraft) => void;
  dependencies: SendProductDependencies;
  onDone: () => void;
  requestIntent?: RequestPaymentIntent;
  initialAsset?: BalanceAsset;
  active?: boolean;
  contacts?: ContactBook;
  scanner?: ContactScanner;
  destinationAccounts?: readonly AccountRecord[];
  copyPublicText?: (value: string) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
  captureSession?: () => () => boolean;
}>;

export function SendFlowScreen(props: Props): React.ReactElement<Props, typeof ScopedSendFlowScreen> {
  const { account, dependencies, initialAsset, initialRecipientStep = false, requestIntent } = props;
  // Changing payer, network, or entry asset must discard the old editor before it can render.
  const scope = JSON.stringify([
    account.id, account.address, account.identityKind, account.hidden, account.networkId,
    dependencies.network.id, dependencies.network.networkPassphrase,
    initialAsset && assetSelectionKey(initialAsset), initialRecipientStep, requestIntent !== undefined,
  ]);
  return <ScopedSendFlowScreen key={scope} {...props} />;
}

function ScopedSendFlowScreen({
  account,
  payerDraft,
  restoredReview,
  initialRecipientStep = false,
  onCaptureReviewDraft,
  payerAccounts = [],
  onChangePayer,
  dependencies,
  onDone,
  requestIntent,
  initialAsset,
  contacts,
  scanner,
  active = true,
  destinationAccounts = [],
  copyPublicText,
  openExternalUrl,
  captureSession,
}: Props) {
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' });
  const [flow, setFlow] = useState<FlowState>({ kind: 'form' });
  const [selectedAsset, setSelectedAsset] = useState<BalanceAsset | undefined>();
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [memoType, updateMemoType] = useState<'none' | StellarPaymentMemo['type']>('none');
  const [memoValue, setMemoValue] = useState('');
  const [building, setBuilding] = useState(false);
  const [balanceRefresh, setBalanceRefresh] = useState<'idle' | 'checking' | 'failed'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [passphraseRequired, setPassphraseRequired] = useState(true);
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [entryRetry, setEntryRetry] = useState(0);
  const { t } = useLocalization();
  const isOrdinary = requestIntent === undefined;
  const entryAsset = isOrdinary && !initialRecipientStep && !payerDraft && !restoredReview &&
    account.identityKind === 'classic' && !account.hidden && account.networkId === dependencies.network.id
    ? (initialAsset ?? nativeSendAsset)
    : undefined;
  const amountAsset = useRef<BalanceAsset | undefined>(undefined);
  const chosenAsset = useRef<BalanceAsset | undefined>(undefined);
  const excludedRecipientAddress = isOrdinary ? account.address : undefined;
  const selfRecipient = excludedRecipientAddress !== undefined && destination.trim() === excludedRecipientAddress;
  const reviewAuthority = useRef<{ review: PaymentReview; ownsRoute?: () => boolean } | undefined>(undefined);
  const editingAction = useRef(false);
  const loadVersion = useRef(0);
  const draftRevision = useRef(0);
  const balanceRequest = useRef<symbol | undefined>(undefined);
  const retireBalanceRefresh = useCallback(() => {
    if (!balanceRequest.current) return;
    balanceRequest.current = undefined;
    editingAction.current = false;
    setBalanceRefresh('idle');
  }, []);
  const [pickerOpen, setPickerOpen] = useState(false);
  const attemptRestore = useRef(restoredReview !== undefined);
  const [scanOpen, setScanOpen] = useState(false);
  const [invalidRecipient, setInvalidRecipient] = useState<string>();
  const [memoCollapsed, setMemoCollapsed] = useState(false);
  const setMemoType = useCallback((type: typeof memoType) => {
    setMemoCollapsed(false);
    updateMemoType(type);
  }, []);
  const pickerLive = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const pickerGeneration = useRef(0);
  const capturedPickerGeneration = pickerGeneration.current;
  const scanLive = useRef(false);
  const returningFromGrant = useRef(false);
  const scanGeneration = useRef(0);
  const buildGeneration = useRef(0);
  const pickedRecipientAddress = useRef<string | undefined>(undefined);
  const passphraseInput = useRef<PassphraseInputHandle>(null);
  const capturedScanGeneration = scanGeneration.current;
  const closeScan = () => {
    scanLive.current = false;
    scanGeneration.current += 1;
    setScanOpen(false);
  };
  const closePicker = () => {
    pickerLive.current = false;
    pickerGeneration.current += 1;
    setPickerOpen(false);
  };

  useEffect(() => {
    const version = loadVersion.current + 1;
    loadVersion.current = version;
    balanceRequest.current = undefined;
    setBalanceRefresh('idle');
    setLoadState({ kind: 'loading' });
    reviewAuthority.current = undefined;
    setFlow({ kind: 'form' });
    if (!entryAsset) setSelectedAsset(undefined);
    if (!entryAsset) {
      setDestination('');
      pickedRecipientAddress.current = undefined;
      setAmount('');
      setMemoType('none');
      setMemoValue('');
    }
    passphraseInput.current?.clear();
    setHasPassphrase(false);
    setPassphraseRequired(true);
    setError(undefined);

    void loadPaymentSourceBalance({ gateway: dependencies.gateway, network: dependencies.network }, account)
      .then(snapshot => {
        if (loadVersion.current !== version) {
          return;
        }
        if (snapshot.status === 'inactive') {
          setLoadState({
            kind: 'blocked',
            title: t('send.blocked.inactiveTitle'),
          });
          return;
        }
        if (snapshot.status === 'unsupported-account') {
          setLoadState({
            kind: 'blocked',
            title: t('send.blocked.unsupportedTitle'),
            description: t('send.blocked.unsupportedDescription'),
          });
          return;
        }
        const selectable = sendSelectableBalances(snapshot.balances);
        if (selectable.length === 0) {
          setLoadState({
            kind: 'blocked',
            title: t('send.blocked.noAssetsTitle'),
            description: t('send.blocked.noAssetsDescription'),
          });
          return;
        }

        if (requestIntent !== undefined) {
          const prefill = resolveRequestSendPrefill(
            requestIntent,
            account,
            dependencies.network,
            selectable,
            dependencies.repository.isWatchOnly(account.id),
          );
          if (prefill.kind === 'blocked') {
            setLoadState({
              kind: 'blocked',
              title: t('request.deepLink.blocked.title'),
              description: t(
                prefill.reason === 'asset-unavailable'
                  ? 'send.request.assetUnavailable'
                  : 'request.deepLink.blocked.account-ineligible',
              ),
            });
            return;
          }
          setSelectedAsset(prefill.asset);
          setDestination(prefill.destination);
          pickedRecipientAddress.current = prefill.destination;
          setAmount(prefill.amount);
          setMemoType(prefill.memoType);
          setMemoValue(prefill.memoValue);
        } else {
          const exactAsset = chosenAsset.current ?? initialAsset ?? restoredReview?.draft.asset ?? payerDraft?.asset ?? amountAsset.current;
          let requested: BalanceLine | undefined;
          if (exactAsset) {
            requested = selectable.find(line => sameBalanceAsset(line.asset, exactAsset));
          } else {
            // An empty provisional XLM field is not an explicit asset choice.
            const eligible = nativeAssetFirst(selectable, line => line.asset)
              .filter(line => sendAssetAvailability(line).blockedReason === undefined);
            requested = eligible.find(line =>
              line.asset.kind !== 'native' || maxSendAmount(snapshot, line.asset) !== undefined,
            ) ?? eligible[0];
          }
          if (!requested) {
            setLoadState({
              kind: 'blocked',
              title: t('home.asset.missing'),
              description: t('send.request.assetUnavailable'),
            });
            return;
          }
          const blockedReason = sendAssetAvailability(requested).blockedReason;
          if (blockedReason) {
            setLoadState({
              kind: 'blocked',
              title: t('assets.availability.sendUnavailable'),
              description: t(`assets.availability.send.${blockedReason}`),
            });
            return;
          }
          setSelectedAsset(requested.asset);
          const draft = restoredReview?.draft ?? payerDraft;
          if (draft && !initialAsset) {
            setAmount(draft.amount);
            setDestination(draft.destination);
            setMemoType(draft.memoType);
            setMemoValue(draft.memoValue);
            pickedRecipientAddress.current = draft.pickedRecipient;
          }
        }
        setLoadState({
          kind: 'ready',
          balances: selectable,
          nativeAvailable: snapshot.nativeAvailable,
          canPayFee: snapshot.canPayFee,
        });
      })
      .catch(caught => {
        if (loadVersion.current === version) {
          setLoadState({
            kind: 'blocked',
            title: t('send.blocked.loadErrorTitle'),
            description: readableError(caught, t),
            canRetry: true,
          });
        }
      });

    return () => {
      reviewAuthority.current = undefined;
      pickerLive.current = false;
      scanLive.current = false;
      scanGeneration.current += 1;
      buildGeneration.current += 1;
      loadVersion.current += 1;
    };
  }, [account, dependencies.gateway, dependencies.network, dependencies.repository, entryAsset, entryRetry, initialAsset, initialRecipientStep, payerDraft, requestIntent, restoredReview, setMemoType, t]);

  useEffect(() => {
    if (!active) {
      closePicker();
      closeScan();
      buildGeneration.current += 1;
      setBuilding(false);
      retireBalanceRefresh();
    } else if (initialRecipientStep && loadState.kind === 'ready' &&
        contacts?.network.id === account.networkId && scanner?.ingress.claimGrantedScan?.()) {
      returningFromGrant.current = true;
      scanLive.current = true;
      setScanOpen(true);
    }
  }, [active, retireBalanceRefresh, initialRecipientStep, loadState.kind, contacts, account.networkId, scanner]);

  const buildReview = useCallback(async () => {
    if (!activeRef.current || reviewAuthority.current || building || loadState.kind !== 'ready' || !selectedAsset) {
      return;
    }
    const version = loadVersion.current;
    const generation = ++buildGeneration.current;
    const ownsRoute = captureSession?.();
    if (ownsRoute && !ownsRoute()) {
      setError(t('home.asset.accountChanged'));
      return;
    }
    Keyboard.dismiss();
    setBuilding(true);
    setError(undefined);
    try {
      const review = await buildSendReview(dependencies, account, {
        destination,
        amount,
        asset: selectedAsset,
        ...(memoType === 'none' ? {} : { memo: { type: memoType, value: memoValue } }),
      });

      if (loadVersion.current !== version || generation !== buildGeneration.current || !activeRef.current) return;
      dependencies.walletAuthentication?.prepare(review, account.id,
        t(review.operation === 'create-account' ? 'send.review.createAccount' : 'send.review.payment'));
      const biometricOffered = dependencies.walletAuthentication?.offered(review) === true;
      setPassphraseRequired(!biometricOffered);
      passphraseInput.current?.clear();
      setHasPassphrase(false);
      if (ownsRoute && !ownsRoute()) {
        setError(t('home.asset.accountChanged'));
        return;
      }
      reviewAuthority.current = { review, ownsRoute };
      onCaptureReviewDraft?.(biometricOffered ? {
        draft: { asset: selectedAsset, destination, amount, memoType, memoValue, pickedRecipient: pickedRecipientAddress.current },
        expiresAtUnixSeconds: review.expiresAtUnixSeconds,
      } : undefined);
      setFlow({ kind: 'review', review });
    } catch (caught) {
      if (loadVersion.current === version && generation === buildGeneration.current && activeRef.current) {
        if (caught instanceof Error && caught.message === 'invalid-stellar-destination') {
          setInvalidRecipient(destination);
        } else {
          if (caught instanceof Error && caught.message.includes('memo')) setMemoCollapsed(false);
          if (caught instanceof Error && caught.message === 'payment-destination-requires-memo' && memoType === 'none') {
            setMemoType('text');
            pickedRecipientAddress.current = destination;
          }
          setError(readableError(caught, t));
        }
      }
    } finally {
      if (loadVersion.current === version && generation === buildGeneration.current && activeRef.current) {
        setBuilding(false);
      }
    }
  }, [
    account,
    amount,
    building,
    captureSession,
    dependencies,
    destination,
    loadState.kind,
    memoType,
    memoValue,
    onCaptureReviewDraft,
    selectedAsset,
    setMemoType,
    t,
  ]);

  const continueForm = useCallback(() => {
    if (
      !activeRef.current || building || pickerOpen || scanOpen || balanceRequest.current || balanceRefresh !== 'idle'
    ) return;
    if (loadState.kind !== 'ready') return;
    const availability = sendAssetAvailability(
      loadState.balances.find(line => selectedAsset && sameBalanceAsset(line.asset, selectedAsset)),
    );
    if (availability.blockedReason) {
      setError(t(`assets.availability.send.${availability.blockedReason}`));
      return;
    }
    const amountError = sendAmountError(
      amount,
      selectedAsset?.kind === 'native' ? loadState.nativeAvailable : availability.available,
      loadState.canPayFee,
    );
    if (amountError) {
      setError(t(amountError));
      return;
    }
    if (!selfRecipient && destination.trim() && invalidRecipient !== destination) void buildReview();
  }, [amount, balanceRefresh, buildReview, building, destination, invalidRecipient, loadState,
    pickerOpen, scanOpen, selectedAsset, selfRecipient, t]);

  const submitLocked = useRef(false);
  useEffect(() => {
    const retire = () => {
      buildGeneration.current += 1;
      passphraseInput.current?.clear();
    };
    const listener = AppState.addEventListener('change', state => {
      const review = reviewAuthority.current?.review;
      if (state === 'inactive' && review && dependencies.walletAuthentication?.isBiometricSigning(review)) return;
      if (state !== 'active') {
        retire();
        retireBalanceRefresh();
      }
    });
    return () => {
      retire();
      listener.remove();
    };
  }, [dependencies.walletAuthentication, retireBalanceRefresh]);
  // Recover only the form. A fresh local review is rebuilt if the previous
  // review had not expired; only an explicit press may sign the new review.
  useEffect(() => {
    if (!attemptRestore.current || !restoredReview || !active || loadState.kind !== 'ready') return;
    attemptRestore.current = false;
    if (restoredReview.expiresAtUnixSeconds !== undefined &&
        Date.now() < restoredReview.expiresAtUnixSeconds * 1000) continueForm();
  }, [active, continueForm, loadState.kind, restoredReview]);

  const submitReview = useCallback(async () => {
    if (flow.kind !== 'review' || !activeRef.current || submitting || submitLocked.current) {
      return;
    }

    const authority = reviewAuthority.current;
    if (authority?.review !== flow.review) return;
    const ownsReview = authority.ownsRoute;
    if (ownsReview && !ownsReview()) {
      passphraseInput.current?.clear();
      setHasPassphrase(false);
      setError(t('home.asset.accountChanged'));
      return;
    }
    const passphrase = passphraseRequired ? passphraseInput.current?.consume() : undefined;
    if (passphraseRequired && !passphrase) return;
    if (passphraseRequired) {
      passphraseInput.current?.clear();
      setHasPassphrase(false);
    }

    const version = loadVersion.current;
    const generation = buildGeneration.current;
    const current = () =>
      activeRef.current && reviewAuthority.current === authority && version === loadVersion.current &&
      generation === buildGeneration.current && (!ownsReview || ownsReview());
    submitLocked.current = true;
    setSubmitting(true);
    setError(undefined);
    try {
      const result = await submitSendReview(dependencies, account, flow.review, passphrase, current,
        onCaptureReviewDraft ? () => onCaptureReviewDraft() : undefined);
      if (!current()) return;

      if (result.status === 'passphrase-required') {
        setPassphraseRequired(true);
        return;
      }

      reviewAuthority.current = undefined;
      onCaptureReviewDraft?.();
      setFlow({
        kind: 'result',
        result,
        recipient: { address: flow.review.destination, memo: flow.review.memo },
        payment: result.status === 'submitted' ? { amount: flow.review.amount, asset: flow.review.asset } : undefined,
      });
    } catch (caught) {
      if (current()) {
        if (!passphraseRequired) {
          if (isWalletBiometricCancellation(caught)) {
            const expires = flow.review.expiresAtUnixSeconds;
            if (expires === undefined || Date.now() < expires * 1000) return;
          }
          // An expired review or an opaque native failure needs a fresh review.
          reviewAuthority.current = undefined;
          setFlow({ kind: 'form' });
          onCaptureReviewDraft?.();
        }
        setError(readableError(caught, t));
      }
    } finally {
      submitLocked.current = false;
      setSubmitting(false);
    }
  }, [account, dependencies, flow, onCaptureReviewDraft, passphraseRequired, submitting, t]);

  const reviewSheet = loadState.kind === 'ready' && flow.kind === 'review' ? (
    <SendReviewScreen
      key={flow.review.transactionXdrBase64}
      active={active}
      onCancelAuthorization={() => {
        buildGeneration.current += 1;
        setError(undefined);
      }}
      review={flow.review}
      knownIssuers={loadState.balances.flatMap(line => line.asset.kind === 'credit' ? [line.asset.issuer] : [])}
      sourceCard={
        contacts ? (
          <ParticipantCard
            book={contacts}
            accounts={[account]}
            address={flow.review.source}
            label={t('send.review.from')}
            active={active && !submitting}
            editable={false}
            details="review"
            compact
            inline
            detailPlacement="primary"
            externalLabel
          />
        ) : undefined
      }
      recipientCard={
        contacts ? (
          <ParticipantCard
            book={contacts}
            accounts={destinationAccounts}
            address={flow.review.destination}
            memo={flow.review.memo}
            label={t('contacts.recipient')}
            active={active && !submitting}
            details="review"
            compact
            inline
            detailPlacement="primary"
            externalLabel
          />
        ) : undefined
      }
      submitting={submitting}
      passphraseRequired={passphraseRequired}
      passphraseInput={passphraseInput}
      hasPassphrase={hasPassphrase}
      error={error}
      onPassphrasePresenceChange={setHasPassphrase}
      onConfirm={() => void submitReview()}
      onBack={() => {
        if (reviewAuthority.current?.review !== flow.review) return;
        onCaptureReviewDraft?.();
        buildGeneration.current += 1;
        passphraseInput.current?.clear();
        setHasPassphrase(false);
        setPassphraseRequired(true);
        setError(undefined);
        reviewAuthority.current = undefined;
        setFlow({ kind: 'form' });
      }}
    />
  ) : null;

  if (loadState.kind === 'ready' && flow.kind === 'result') {
    return (
      <SendResultScreen
        account={account}
        copyPublicText={copyPublicText}
        openExternalUrl={openExternalUrl}
        captureSession={captureSession ? () => {
          const generation = buildGeneration.current;
          const version = loadVersion.current;
          const currentRoute = captureSession();
          return () => activeRef.current && generation === buildGeneration.current &&
            version === loadVersion.current && currentRoute();
        } : undefined}
        result={flow.result}
        payment={flow.payment}
        onDone={onDone}
        recipientCard={
          contacts && flow.result.status === 'submitted' ? (
            <ParticipantCard
              book={contacts}
              accounts={destinationAccounts}
              active={active}
              {...flow.recipient}
              details="result"
              compact
              inline
              detailPlacement="primary"
              externalLabel
              label={t('contacts.recipient')}
            />
          ) : undefined
        }
      />
    );
  }

  const cancelEntry = () => {
    closePicker();
    closeScan();
    loadVersion.current += 1;
    buildGeneration.current += 1;
    onDone();
  };

  const editRecipient = () => {
    draftRevision.current += 1;
    if (editingAction.current) retireBalanceRefresh();
  };
  const balanceVersion = loadVersion.current;
  const detailsVersion = draftRevision.current;
  // A payer can lose the asset between selection preflight and the entry read.
  // Keep the captured public draft available even when that entry is blocked.
  const recoveryDraft = isOrdinary && !initialAsset && loadState.kind === 'blocked' ? payerDraft : undefined;
  const showPartialForm = !!entryAsset &&
    (loadState.kind === 'loading' || (loadState.kind === 'blocked' && loadState.canRetry === true)) &&
    !dependencies.repository.isWatchOnly(account.id);
  const canSwitch = isOrdinary && !initialAsset && !!onChangePayer &&
    (loadState.kind === 'ready' || showPartialForm || recoveryDraft !== undefined);
  const payerCollisions = findReviewValueCollisions([account.address, ...payerAccounts.map(payer => payer.address)]);
  const payerOptions = canSwitch ? payerAccounts : [];
  const changePayer = async (id: string) => {
    const draft = recoveryDraft ?? (selectedAsset ? {
      asset: selectedAsset, destination, amount, memoType, memoValue, pickedRecipient: pickedRecipientAddress.current,
    } : undefined);
    if (!canSwitch || showPartialForm || !onChangePayer || !draft || !activeRef.current || building || balanceRequest.current ||
      loadVersion.current !== balanceVersion || detailsVersion !== draftRevision.current || id === account.id) return;
    const candidate = payerOptions.find(option => option.id === id);
    if (!candidate) return;
    draftRevision.current += 1;
    const request = Symbol();
    const ownsRoute = captureSession?.();
    balanceRequest.current = request;
    editingAction.current = true;
    setBalanceRefresh('checking');
    setError(undefined);
    const current = () => balanceRequest.current === request && loadVersion.current === balanceVersion &&
      activeRef.current && (!ownsRoute || ownsRoute());
    try {
      const result = await recheckRequestPayer(dependencies, {
        networkId: dependencies.network.id, networkPassphrase: dependencies.network.networkPassphrase, asset: draft.asset,
      }, candidate, current);
      if (!result || !current()) return;
      if (result.kind !== 'ready') {
        setError(t(result.reason === 'lookup-failed' ? 'request.deepLink.blocked.lookup-failed' : 'send.step.payerUnavailable'));
        return;
      }
      loadVersion.current += 1;
      buildGeneration.current += 1;
      onChangePayer(result.account, draft);
    } finally {
      if (balanceRequest.current === request) {
        balanceRequest.current = undefined;
        editingAction.current = false;
        setBalanceRefresh('idle');
      }
    }
  };
  const payerPicker = canSwitch && payerOptions.some(candidate => candidate.id !== account.id) ? (
    <SendPayerPicker
      label={t('request.payers.title')}
      value={account.id}
      account={account}
      options={payerOptions}
      collisions={payerCollisions}
      disabled={!active || !!reviewSheet || building || showPartialForm || balanceRefresh === 'checking'}
      onValueChange={id => void changePayer(id)}
    />
  ) : undefined;

  const retry = () => {
    if (!activeRef.current || balanceRequest.current || loadVersion.current !== balanceVersion) return;
    loadVersion.current += 1;
    setLoadState({ kind: 'loading' });
    setEntryRetry(revision => revision + 1);
  };
  const currentAsset = selectedAsset ?? entryAsset;
  if (!currentAsset || (loadState.kind !== 'ready' && !showPartialForm)) {
    // Special prefills wait for the verified asset; an unknown asset must never be substituted.
    const entryStatus = loadState.kind === 'ready'
      ? { kind: 'blocked' as const, title: t('home.asset.missing'), description: t('send.request.assetUnavailable') }
      : loadState;
    return (
      <SendEntryScreen onCancel={cancelEntry}>
        <SendEntryStatus
          state={entryStatus}
          onRetry={active && !balanceRequest.current && loadState.kind === 'blocked' &&
            (loadState.canRetry || recoveryDraft) ? retry : undefined}
          payerPicker={payerPicker}
          recoveryError={recoveryDraft ? error : undefined}
        />
      </SendEntryScreen>
    );
  }

  const refreshBalance = async (fillMax = false) => {
    if (loadState.kind !== 'ready' || !activeRef.current || building || balanceRequest.current ||
      loadVersion.current !== balanceVersion || (fillMax && detailsVersion !== draftRevision.current)) return;
    if (fillMax) draftRevision.current += 1;
    const request = Symbol();
    balanceRequest.current = request;
    editingAction.current = fillMax;
    const ownsRoute = captureSession?.();
    setBalanceRefresh('checking');
    setError(undefined);
    const current = () =>
      balanceRequest.current === request && loadVersion.current === balanceVersion && activeRef.current;
    try {
      const snapshot = await loadPaymentSourceBalance(
        { gateway: dependencies.gateway, network: dependencies.network },
        account,
      );
      if (!current()) return;
      if (snapshot.status !== 'active') {
        setBalanceRefresh('failed');
        return;
      }
      if (ownsRoute && !ownsRoute()) {
        setBalanceRefresh('failed');
        return;
      }
      if (fillMax && selectedAsset) {
        const maximum = maxSendAmount(snapshot, selectedAsset);
        if (maximum !== undefined) {
          amountAsset.current = selectedAsset;
          setAmount(stripAmountPadding(maximum));
        } else setError(t(snapshot.canPayFee ? 'send.step.insufficientBalance' : 'send.step.insufficientFee'));
      }
      setLoadState({
        kind: 'ready',
        balances: sendSelectableBalances(snapshot.balances),
        nativeAvailable: snapshot.nativeAvailable,
        canPayFee: snapshot.canPayFee,
      });
      setBalanceRefresh('idle');
    } catch {
      if (current()) setBalanceRefresh('failed');
    } finally {
      if (balanceRequest.current === request) {
        balanceRequest.current = undefined;
        editingAction.current = false;
      }
    }
  };

  return (
    <SendEntryScreen onCancel={cancelEntry}>
      {reviewSheet}
      <SendFormScreen
        key={`${account.id}:${account.networkId}:${account.address}`}
        active={active && !reviewSheet}
        accountAddress={account.address}
        fullPayerAddress={payerCollisions.has(account.address)}
        accountLabel={account.label || account.address}
        payerPicker={payerPicker}
        onMax={isOrdinary ? () => void refreshBalance(true) : undefined}
        requestMessage={requestIntent?.message}
        balances={loadState.kind === 'ready' ? loadState.balances : emptyBalances}
        nativeAvailable={loadState.kind === 'ready' ? loadState.nativeAvailable : undefined}
        canPayFee={loadState.kind === 'ready' && loadState.canPayFee}
        entryBalance={loadState.kind === 'ready' ? 'ready' : loadState.kind === 'loading' ? 'loading' : 'failed'}
        selectedAsset={currentAsset}
        destination={destination}
        recipientCard={contacts && contacts.network.id === account.networkId && destination &&
          pickedRecipientAddress.current === destination && !selfRecipient && invalidRecipient !== destination ? (
          <SendRecipientField
            book={contacts}
            accounts={destinationAccounts}
            address={destination}
            memo={memoType === 'none' ? undefined : { type: memoType, value: memoValue }}
            active={active && !building && !reviewSheet}
            onClear={() => {
              if (!activeRef.current || building || reviewAuthority.current) return;
              editRecipient();
              pickedRecipientAddress.current = undefined;
              setDestination('');
              setMemoType('none');
              setMemoValue('');
              setError(undefined);
            }}
          />
        ) : undefined}
        recipientError={selfRecipient ? t('send.form.selfRecipient') :
          invalidRecipient === destination ? t('send.form.invalidRecipient') : undefined}
        onBlurRecipient={() => {
          if (!activeRef.current || building || selfRecipient || !destination.trim()) return;
          try {
            validateDestination(dependencies, destination);
          } catch (caught) {
            if (caught instanceof Error && caught.message === 'invalid-stellar-destination') {
              setInvalidRecipient(destination);
            }
          }
        }}
        amount={amount}
        memoCollapsed={memoCollapsed}
        onToggleMemo={() => {
          if (!activeRef.current || building || reviewAuthority.current) return;
          if (memoType === 'none' || !memoCollapsed && !memoValue) {
            editRecipient();
            setMemoType(memoType === 'none' ? 'text' : 'none');
            setError(undefined);
          } else {
            setMemoCollapsed(!memoCollapsed);
          }
        }}
        memoType={memoType}
        memoValue={memoValue}
        building={building || !!reviewSheet}
        error={reviewSheet ? undefined : error}
        balanceRefresh={balanceRefresh}
        onRefreshBalance={loadState.kind === 'ready' ? () => refreshBalance() : retry}
        onSelectAsset={asset => {
          if (loadState.kind !== 'ready' || !activeRef.current || building) return;
          const blockedReason = sendAssetAvailability(
            loadState.balances.find(line => sameBalanceAsset(line.asset, asset)),
          ).blockedReason;
          if (blockedReason) {
            setError(t(`assets.availability.send.${blockedReason}`));
            return;
          }
          draftRevision.current += 1;
          if (editingAction.current) retireBalanceRefresh();
          amountAsset.current = undefined;
          chosenAsset.current = asset;
          setSelectedAsset(asset);
          setAmount('');
          setError(undefined);
        }}
        onChooseRecipient={
          contacts && contacts.network.id === account.networkId
            ? () => {
                if (activeRef.current && !building && !scanOpen) {
                  pickerLive.current = true;
                  setPickerOpen(true);
                }
              }
            : undefined
        }
        onChangeDestination={value => {
          if (!activeRef.current || building || reviewAuthority.current) return;
          editRecipient();
          setInvalidRecipient(undefined);
          if (pickedRecipientAddress.current && value !== pickedRecipientAddress.current) {
            pickedRecipientAddress.current = undefined;
            setMemoType('none');
            setMemoValue('');
          }
          setDestination(value);
          setError(undefined);
        }}
        onChangeAmount={value => {
          if (!activeRef.current || building) return;
          draftRevision.current += 1;
          if (editingAction.current) retireBalanceRefresh();
          amountAsset.current = value ? currentAsset : undefined;
          setAmount(value);
          setError(undefined);
        }}
        onSelectMemoType={nextType => {
          if (!activeRef.current || building || reviewAuthority.current) return;
          editRecipient();
          if (nextType === memoType) {
            return;
          }
          setMemoType(nextType);
          setMemoValue('');
          setError(undefined);
        }}
        onChangeMemoValue={value => {
          if (!activeRef.current || building || reviewAuthority.current) return;
          editRecipient();
          setMemoValue(value);
          setError(undefined);
        }}
        onContinue={continueForm}
        onScanRecipient={
          scanner && contacts && contacts.network.id === account.networkId
            ? () => {
                if (activeRef.current && !building && !pickerOpen) {
                  returningFromGrant.current = false;
                  scanLive.current = true;
                  setScanOpen(true);
                }
              }
            : undefined
        }
      />
      {active && scanOpen && contacts && scanner ? (
        <RecipientScanSheet
          book={contacts}
          scanner={returningFromGrant.current ? { ...scanner, recheckPermissionOnly: true } : scanner}
          active={active}
          onClose={closeScan}
          onSelect={recipient => {
            if (
              !activeRef.current ||
              !scanLive.current ||
              capturedScanGeneration !== scanGeneration.current ||
              building ||
              contacts.network.id !== account.networkId
            )
              return;
            editRecipient();
            const fields = recipientFields(recipient);
            closeScan();
            setInvalidRecipient(undefined);
            pickedRecipientAddress.current = fields.destination;
            setDestination(fields.destination);
            setMemoType(fields.memoType);
            setMemoValue(fields.memoValue);
            setError(undefined);
          }}
        />
      ) : null}
      {active && pickerOpen && contacts ? (
        <DestinationPicker
          book={contacts}
          accounts={destinationAccounts}
          excludedAddress={excludedRecipientAddress}
          onClose={closePicker}
          onSelect={recipient => {
            if (
              !activeRef.current ||
              !pickerLive.current ||
              capturedPickerGeneration !== pickerGeneration.current ||
              building ||
              contacts.network.id !== account.networkId
            )
              return;
            editRecipient();
            const fields = recipientFields(recipient);
            closePicker();
            setInvalidRecipient(undefined);
            pickedRecipientAddress.current = fields.destination;
            setDestination(fields.destination);
            setMemoType(fields.memoType);
            setMemoValue(fields.memoValue);
            setError(undefined);
          }}
        />
      ) : null}
    </SendEntryScreen>
  );
}

function readableError(error: unknown, t: (key: string) => string): string {
  return projectFeatureError(error, {
    fallbackMessage: 'Unable to complete Send.',
    messages: {
      'payment-insufficient-source-balance': t('send.step.insufficientBalance'),
      'payment-insufficient-xlm-for-fee': t('send.step.insufficientFee'),
      'payment-memo-too-long': t('send.memo.error.textTooLong'),
      'payment-memo-id-invalid': t('send.memo.error.idInvalid'),
      'payment-memo-hash-invalid': t('send.memo.error.hashInvalid'),
      'payment-memo-return-invalid': t('send.memo.error.returnInvalid'),
      'payment-destination-requires-memo': t('send.memo.error.required'),
    },
  }).message;
}
