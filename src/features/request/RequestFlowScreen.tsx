import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  XLM_QUOTE_TTL_MS,
  xlmAmountFromFiat,
  type FiatCurrency,
  type XlmQuote,
  type XlmQuotePort,
} from '@capabilities/valuation/xlmQuote';
import { useXlmQuote } from '@features/valuation/useXlmQuote';

import type { AccountRecord } from '../../capabilities/account/types';
import type { StellarPaymentAsset, StellarPaymentMemo } from '../../capabilities/stellar/types';
import type { RequestPayer, RequestPayerSelection } from '../../capabilities/request/requestPayers';
import type { RequestPaymentIntent } from '../../capabilities/request/requestUri';
import { useLocalization } from '../../locale';
import {
  buildRequestDraftUri,
  copyRequestUri,
  loadRequestAssetChoices,
  requestAssetKey,
  shareRequestUri,
  type RequestProductDependencies,
} from './requestProductFlow';
import {
  classifyGeneralRequestScan,
  createRequestScanFrameGate,
  parseRequestIngress,
  resolveRequestCameraAccess,
  type RequestIngressCarrier,
  type RequestIngressResult,
} from './requestIngressFlow';
import {
  RequestIngressScreen,
  type RequestIngressPermissionViewState,
  type RequestIngressPlatformError,
  type RequestScannerViewComponent,
} from './RequestIngressScreen';
import { RequestFormScreen } from './RequestFormScreen';

const NATIVE_ASSET: StellarPaymentAsset = Object.freeze({ kind: 'native' });

type Props = Readonly<{
  embedded?: boolean;
  account: AccountRecord;
  activeAccountId: string;
  dependencies: RequestProductDependencies;
  xlmQuotes?: XlmQuotePort;
  ScannerView: RequestScannerViewComponent;
  onDone: () => void;
  initialScan?: boolean;
  initialPaste?: boolean;
  resumeScanPermission?: RequestCameraPermissionState;
  foreground?: boolean;
  onScannedWebsite?: (url: string, isCurrent: () => boolean) => void;
  captureScanSession?: (source: 'camera' | 'photo' | 'paste') => () => boolean;
  onContinueSend: (
    intent: RequestPaymentIntent,
    isCurrent: () => boolean,
    payer?: RequestPayer,
  ) => Promise<RequestPayerSelection | void>;
}>;

export function RequestFlowScreen({
  embedded = false,
  account,
  activeAccountId,
  dependencies,
  xlmQuotes,
  ScannerView,
  onDone,
  onContinueSend,
  initialScan = false,
  initialPaste = false,
  resumeScanPermission,
  foreground = true,
  onScannedWebsite,
  captureScanSession,
}: Props) {
  const { t, displayPreferences } = useLocalization();
  const currency = displayPreferences?.currency ?? 'USD';
  const [assets, setAssets] = useState<readonly StellarPaymentAsset[]>([NATIVE_ASSET]);
  const [selectedAsset, setSelectedAsset] = useState<StellarPaymentAsset>(NATIVE_ASSET);
  const [assetWarning, setAssetWarning] = useState<string>();
  const [amountEnabled, setAmountEnabled] = useState(false);
  const [amount, setAmount] = useState('');
  const [fiatDraft, setFiatDraft] = useState<Readonly<{
    id: symbol;
    currency: FiatCurrency;
    text: string;
    quote?: XlmQuote;
    scope: string;
    source: XlmQuotePort;
  }>>();
  const fiatOwner = useRef<symbol | undefined>(undefined);
  const closeFiatEditor = () => {
    fiatOwner.current = undefined;
    setFiatDraft(undefined);
  };
  const [memoType, setMemoType] = useState<'none' | StellarPaymentMemo['type']>('none');
  const [memoValue, setMemoValue] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [outputError, setOutputError] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [linkPreview, setLinkPreview] = useState<Readonly<{ uri: string; scope: string }>>();
  const [ingressCarrier, setIngressCarrier] = useState<RequestIngressCarrier | undefined>(initialScan ? 'scan' : initialPaste ? 'paste' : undefined);
  const [ingressResult, setIngressResult] = useState<RequestIngressResult>();
  const [ingressPermission, setIngressPermission] = useState<RequestIngressPermissionViewState>();
  const [ingressPlatformError, setIngressPlatformError] = useState<RequestIngressPlatformError>();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [continueBusy, setContinueBusy] = useState(false);
  const [continueError, setContinueError] = useState<string>();
  const [payerChoices, setPayerChoices] = useState<Readonly<{
    selection: Extract<RequestPayerSelection, { kind: 'ready' }>;
    session: number;
    isCurrent: () => boolean;
  }>>();
  const continueGate = useRef(false);
  const scanFrameGate = useRef(createRequestScanFrameGate());
  const photoPickGate = useRef(false);
  const photoPickTicket = useRef(0);
  const ingressSession = useRef(0);
  const initialIngressStarted = useRef(false);
  const cameraSession = useRef<() => boolean>(() => false);
  const showFiat = xlmQuotes !== undefined &&
    account.identityKind === 'classic' && account.id === activeAccountId && account.networkId === 'stellar-mainnet' &&
    dependencies.network.id === 'stellar-mainnet' && selectedAsset.kind === 'native' &&
    amountEnabled && ingressCarrier === undefined && !initialScan && !initialPaste;
  const quote = useXlmQuote(xlmQuotes, currency, showFiat && foreground);
  const fiatScope = JSON.stringify([account.id, account.address, account.networkId, activeAccountId, currency]);
  const editingFiat =
    showFiat && fiatDraft?.scope === fiatScope && fiatDraft.source === xlmQuotes ? fiatDraft : undefined;
  const pinnedQuote = editingFiat?.quote;
  const previewXlm = editingFiat && pinnedQuote
    ? xlmAmountFromFiat(editingFiat.text, pinnedQuote, currency, Date.now())
    : undefined;
  useEffect(() => {
    fiatOwner.current = undefined;
    setFiatDraft(undefined);
  }, [fiatScope, xlmQuotes]);

  useEffect(() => {
    if (!pinnedQuote) return;
    const timer = setTimeout(() => {
      setFiatDraft(current => current?.quote === pinnedQuote ? { ...current, quote: undefined } : current);
    }, Math.max(0, pinnedQuote.updatedAt + XLM_QUOTE_TTL_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [pinnedQuote]);

  useEffect(() => {
    return () => {
      // Unmount or source-account context change cancels pending Continue and photo imports.
      // An in-flight photo read keeps its ticket, so the button stays disabled until that call settles.
      ingressSession.current += 1;
      continueGate.current = false;
    };
  }, [account.id, account.networkId, activeAccountId, dependencies.network.id]);

  useEffect(() => {
    let cancelled = false;
    setAssetWarning(undefined);
    loadRequestAssetChoices(dependencies, account)
      .then(nextAssets => {
        if (cancelled) return;
        setAssets(nextAssets);
        setSelectedAsset(current =>
          nextAssets.some(asset => requestAssetKey(asset) === requestAssetKey(current)) ? current : NATIVE_ASSET,
        );
      })
      .catch(() => {
        if (cancelled) return;
        setAssets([NATIVE_ASSET]);
        setSelectedAsset(NATIVE_ASSET);
        setAssetWarning(t('request.asset.warning'));
      });
    return () => {
      cancelled = true;
    };
  }, [account, dependencies, t]);

  const projection = useMemo(() => {
    try {
      const memo = memoType === 'none' ? undefined : ({ type: memoType, value: memoValue } as StellarPaymentMemo);
      const uri = buildRequestDraftUri(
        dependencies,
        account,
        {
          asset: selectedAsset,
          ...(amountEnabled ? { amount } : {}),
          ...(memo === undefined ? {} : { memo }),
          ...(message.length === 0 ? {} : { message }),
        },
        assets,
      );
      return { uri } as const;
    } catch (error) {
      return { error: requestErrorMessage(error, t) } as const;
    }
  }, [account, amount, amountEnabled, assets, dependencies, memoType, memoValue, message, selectedAsset, t]);

  const visibleUri = useRef<string | undefined>(undefined);
  visibleUri.current = editingFiat ? undefined : projection.uri;
  const linkScope = JSON.stringify([account.id, account.networkId, activeAccountId, dependencies.network.id]);
  const shownLink = foreground && !!visibleUri.current &&
    linkPreview?.uri === visibleUri.current && linkPreview.scope === linkScope;
  useEffect(() => {
    if (!foreground || !shownLink) setLinkPreview(undefined);
  }, [foreground, shownLink, linkScope]);

  const clearOutputFeedback = () => {
    setOutputError(undefined);
    setStatus(undefined);
  };

  const runOutput = async (operation: 'copy' | 'share') => {
    if (!projection.uri || visibleUri.current !== projection.uri || busy || fiatOwner.current !== undefined) return;
    setBusy(true);
    setOutputError(undefined);
    setStatus(undefined);
    try {
      if (operation === 'copy') {
        await copyRequestUri(dependencies, projection.uri);
        setStatus(t('request.status.copied'));
      } else {
        const result = await shareRequestUri(dependencies, projection.uri);
        if (result === 'shared') setStatus(t('request.status.shared'));
      }
    } catch {
      setOutputError(t(operation === 'copy' ? 'request.error.copy' : 'request.error.share'));
    } finally {
      setBusy(false);
    }
  };

  const parseIngress = useCallback(
    (carrier: RequestIngressCarrier, rawInput: string) =>
      parseRequestIngress(
        {
          currentNetwork: dependencies.network,
          isClassicAccountAddress: address => dependencies.gateway.isClassicAccountAddress(address),
        },
        carrier,
        rawInput,
      ),
    [dependencies.network, dependencies.gateway],
  );

  const closeIngress = () => {
    if (initialScan || initialPaste) {
      ingressSession.current += 1;
      onDone();
      return;
    }
    ingressSession.current += 1;
    continueGate.current = false;
    setContinueBusy(false);
    setContinueError(undefined);
    scanFrameGate.current.reset();
    setIngressCarrier(undefined);
    setIngressResult(undefined);
    setIngressPermission(undefined);
    setIngressPlatformError(undefined);
    setTorchEnabled(false);
  };

  const runPasteIngress = useCallback(async () => {
    if (!foreground || account.id !== activeAccountId) return;
    const current = captureScanSession?.('paste') ?? (() => false);
    if (!current()) {
      setIngressPlatformError('clipboard');
      return;
    }
    const session = ingressSession.current + 1;
    ingressSession.current = session;
    setIngressCarrier('paste');
    continueGate.current = false;
    setContinueBusy(false);
    setContinueError(undefined);
    setIngressResult(undefined);
    setIngressPermission(undefined);
    setIngressPlatformError(undefined);
    scanFrameGate.current.reset();
    try {
      const rawInput = await dependencies.ingress.readClipboardText();
      if (ingressSession.current !== session) return;
      if (!current()) {
        setIngressPlatformError('clipboard');
        return;
      }
      setIngressResult(parseIngress('paste', rawInput));
    } catch {
      if (ingressSession.current !== session) return;
      setIngressPlatformError('clipboard');
    }
  }, [foreground, account.id, activeAccountId, captureScanSession, dependencies.ingress, parseIngress]);

  const beginScanIngress = useCallback(async (checkOnly = false) => {
    cameraSession.current = captureScanSession?.('camera') ?? (() => !initialScan);
    const session = ingressSession.current + 1;
    ingressSession.current = session;
    setIngressCarrier('scan');
    continueGate.current = false;
    setContinueBusy(false);
    setContinueError(undefined);
    setIngressResult(undefined);
    setIngressPermission('checking');
    setIngressPlatformError(undefined);
    setTorchEnabled(false);
    scanFrameGate.current.reset();
    try {
      const permission = await (checkOnly ? dependencies.ingress.checkCameraPermission() : resolveRequestCameraAccess(dependencies.ingress));
      if (ingressSession.current !== session) return;
      setIngressPermission(permission);
    } catch {
      if (ingressSession.current !== session) return;
      setIngressPermission('error');
    }
  }, [captureScanSession, dependencies.ingress, initialScan]);

  const cameraCurrent = cameraSession.current();
  useEffect(() => {
    if (
      foreground &&
      ingressCarrier === 'scan' &&
      ingressPermission === 'granted' &&
      !photoBusy &&
      !cameraCurrent &&
      ingressResult === undefined &&
      ingressPlatformError === undefined
    ) {
      setIngressPlatformError('camera');
      setTorchEnabled(false);
    }
  }, [foreground, cameraCurrent, ingressCarrier, ingressPermission, photoBusy, ingressResult, ingressPlatformError]);

  const acceptScanInput = (rawInput: string, isCurrentRoute: () => boolean) => {
    if (!isCurrentRoute() || account.id !== activeAccountId) return;
    if (initialScan && onScannedWebsite) {
      const classified = classifyGeneralRequestScan(
        {
          currentNetwork: dependencies.network,
          isClassicAccountAddress: address => dependencies.gateway.isClassicAccountAddress(address),
        },
        rawInput,
      );
      if (classified.kind === 'website') {
        const session = ++ingressSession.current;
        onScannedWebsite(classified.url, () => ingressSession.current === session && isCurrentRoute());
      } else {
        setIngressResult(classified.ingress);
      }
      return;
    }
    setIngressResult(parseIngress('scan', rawInput));
  };

  const scanSession = ingressSession.current;
  const handleScanCode = (rawInput: string) => {
    if (
      ingressSession.current !== scanSession ||
      !cameraSession.current() ||
      ingressCarrier !== 'scan' ||
      ingressPermission !== 'granted' ||
      ingressResult !== undefined ||
      ingressPlatformError !== undefined ||
      photoBusy ||
      account.id !== activeAccountId ||
      !scanFrameGate.current.accept()
    )
      return;
    acceptScanInput(rawInput, cameraSession.current);
  };

  const handleScannerError = () => {
    if (ingressSession.current !== scanSession || !cameraSession.current() || !scanFrameGate.current.accept()) return;
    setIngressPlatformError('camera');
  };

  const pickPhoto = async () => {
    if (photoPickGate.current || ingressCarrier !== 'scan') return;
    const isCurrentPhoto = captureScanSession?.('photo') ?? (() => !initialScan);
    if (!isCurrentPhoto()) return;
    const session = ingressSession.current;
    const ticket = photoPickTicket.current + 1;
    photoPickTicket.current = ticket;
    photoPickGate.current = true;
    setPhotoBusy(true);
    try {
      const picked = await dependencies.ingress.pickPaymentQrFromPhotos();
      if (photoPickTicket.current !== ticket || ingressSession.current !== session || !isCurrentPhoto()) return;
      if (picked.status === 'cancelled') return;
      scanFrameGate.current.reset();
      scanFrameGate.current.accept();
      if (picked.status === 'empty') {
        setIngressPlatformError('photo-empty');
        return;
      }
      setIngressPlatformError(undefined);
      acceptScanInput(picked.value, isCurrentPhoto);
    } catch {
      if (photoPickTicket.current !== ticket || ingressSession.current !== session || !isCurrentPhoto()) return;
      scanFrameGate.current.reset();
      scanFrameGate.current.accept();
      setIngressPlatformError('photo');
    } finally {
      if (photoPickTicket.current === ticket) {
        photoPickGate.current = false;
        setPhotoBusy(false);
      }
    }
  };

  const retryIngress = () => {
    if (photoPickGate.current) return;
    if (ingressCarrier === 'paste') return runPasteIngress();
    return beginScanIngress();
  };

  const openCameraSettings = async () => {
    const session = ingressSession.current;
    try {
      await dependencies.ingress.openCameraSettings();
    } catch {
      if (ingressSession.current !== session) return;
      setIngressPlatformError('settings');
    }
  };

  const shownPayers =
    foreground && payerChoices?.session === ingressSession.current && payerChoices.isCurrent()
      ? payerChoices.selection
      : undefined;
  const continueToSend = async (payer?: RequestPayer) => {
    if (!foreground || continueGate.current || ingressResult?.result.status !== 'accepted') return;
    if (payer && (!shownPayers?.payers.includes(payer) || !payerChoices?.isCurrent())) return;
    const session = ingressSession.current;
    const capture = captureScanSession?.('paste') ?? (() => true);
    const requestIsCurrent = () => ingressSession.current === session && account.id === activeAccountId && capture();
    if (!requestIsCurrent()) return;
    continueGate.current = true;
    setContinueBusy(true);
    setContinueError(undefined);
    try {
      const result = await onContinueSend(ingressResult.result.intent, requestIsCurrent, payer);
      if (!requestIsCurrent()) return;
      if (result?.kind === 'ready') {
        setPayerChoices({ selection: result, session, isCurrent: requestIsCurrent });
      } else if (result?.kind === 'blocked') {
        setPayerChoices(undefined);
        setContinueError(t(`request.deepLink.blocked.${result.reason}`));
      }
    } catch {
      if (requestIsCurrent()) {
        setPayerChoices(undefined);
        setContinueError(t('request.ingress.continueBlocked'));
      }
    } finally {
      if (ingressSession.current === session) {
        continueGate.current = false;
        setContinueBusy(false);
      }
    }
  };

  // Actions explicitly starts one inbound operation. A later render must never
  // re-read the clipboard or reopen the camera without a user retry.
  useEffect(() => {
    if ((!initialScan && !initialPaste) || initialIngressStarted.current || !foreground) return;
    initialIngressStarted.current = true;
    if (initialScan) {
      // Returning from Android's permission dialog starts a new scanner
      // lifetime. Never request camera permission a second time implicitly.
      if (resumeScanPermission && resumeScanPermission !== 'granted') setIngressPermission(resumeScanPermission);
      else void beginScanIngress(resumeScanPermission === 'granted');
    } else runPasteIngress();
  }, [initialScan, initialPaste, foreground, beginScanIngress, runPasteIngress, resumeScanPermission]);

  if (ingressCarrier !== undefined) {
    return (
      <RequestIngressScreen
        carrier={ingressCarrier}
        generalScan={initialScan}
        onClose={closeIngress}
        onContinue={() => { void continueToSend(); }}
        onChoosePayer={payer => { void continueToSend(payer); }}
        payerChoices={shownPayers}
        continueBusy={continueBusy}
        continueError={continueError}
        onCode={handleScanCode}
        onOpenSettings={() => openCameraSettings()}
        onPickPhoto={() => pickPhoto()}
        onRetry={() => retryIngress()}
        onScannerError={handleScannerError}
        onToggleTorch={() => setTorchEnabled(current => !current)}
        permissionState={ingressPermission}
        photoBusy={photoBusy}
        platformError={ingressPlatformError}
        result={ingressResult}
        scannerActive={
          foreground &&
          cameraCurrent &&
          ingressCarrier === 'scan' &&
          ingressPermission === 'granted' &&
          ingressResult === undefined &&
          ingressPlatformError === undefined &&
          !photoBusy
        }
        ScannerView={ScannerView}
        torchEnabled={torchEnabled}
      />
    );
  }

  return (
    <RequestFormScreen
      embedded={embedded}
      accountAddress={account.address}
      accountLabel={account.label.trim() || t('request.accountFallback')}
      active={foreground && !account.hidden}
      amount={amount}
      amountEnabled={amountEnabled}
      assetWarning={assetWarning}
      assets={assets}
      busy={busy}
      canonicalUri={editingFiat ? undefined : projection.uri}
      linkPreviewOpen={shownLink}
      onOpenLinkPreview={() => {
        const uri = visibleUri.current;
        if (!foreground || busy || !uri) return;
        clearOutputFeedback();
        setLinkPreview({ uri, scope: linkScope });
      }}
      onCloseLinkPreview={() => {
        setLinkPreview(undefined);
        clearOutputFeedback();
      }}
      error={editingFiat ? undefined : outputError ?? projection.error}
      fiatEntry={showFiat && xlmQuotes && !editingFiat ? {
        currency,
        available: foreground && quote?.currency === currency,
        onOpen: () => {
          if (!busy && fiatOwner.current === undefined && foreground && quote?.currency === currency &&
              Date.now() < quote.updatedAt + XLM_QUOTE_TTL_MS) {
            const id = Symbol('request-fiat');
            fiatOwner.current = id;
            setFiatDraft({ id, currency, text: '', quote, source: xlmQuotes, scope: fiatScope });
            clearOutputFeedback();
          }
        },
      } : undefined}
      fiatEditor={editingFiat ? {
        currency: editingFiat.currency,
        value: editingFiat.text,
        rate: pinnedQuote?.rate,
        previewXlm,
        canUseNewQuote: foreground && quote?.currency === currency && quote !== pinnedQuote,
        onChange: text => setFiatDraft(current => current?.id === editingFiat.id ? { ...current, text } : current),
        onUseNewQuote: () => {
          if (!busy && foreground && quote?.currency === currency && quote !== pinnedQuote &&
              Date.now() < quote.updatedAt + XLM_QUOTE_TTL_MS) {
            setFiatDraft(current => current?.id === editingFiat.id ? { ...current, quote } : current);
          }
        },
        onCancel: () => {
          if (fiatOwner.current === editingFiat.id) closeFiatEditor();
        },
        onApply: () => {
          if (busy || fiatOwner.current !== editingFiat.id || !foreground || !pinnedQuote) return;
          const exact = xlmAmountFromFiat(editingFiat.text, pinnedQuote, currency, Date.now());
          if (!exact) return;
          visibleUri.current = undefined;
          setAmount(exact);
          closeFiatEditor();
          clearOutputFeedback();
        },
      } : undefined}
      memoType={memoType}
      memoValue={memoValue}
      message={message}
      onCancel={onDone}
      onChangeAmount={value => {
        setAmount(value);
        clearOutputFeedback();
      }}
      onChangeMemoValue={value => {
        setMemoValue(value);
        clearOutputFeedback();
      }}
      onChangeMessage={value => {
        setMessage(value);
        clearOutputFeedback();
      }}
      onCopy={() => runOutput('copy')}
      onSelectAsset={asset => {
        closeFiatEditor();
        setSelectedAsset(asset);
        clearOutputFeedback();
      }}
      onSelectMemoType={type => {
        setMemoType(type);
        setMemoValue('');
        clearOutputFeedback();
      }}
      onSetAmountEnabled={enabled => {
        setAmountEnabled(enabled);
        if (!enabled) {
          setAmount('');
          closeFiatEditor();
        }
        clearOutputFeedback();
      }}
      onShare={() => runOutput('share')}
      selectedAsset={selectedAsset}
      status={status}
    />
  );
}

function requestErrorMessage(error: unknown, t: (key: string) => string): string {
  const message = error instanceof Error ? error.message : '';
  switch (message) {
    case 'request-invalid-amount':
      return t('request.error.amount');
    case 'request-invalid-memo':
    case 'request-memo-hash-invalid':
      return t('request.error.memo');
    case 'request-sensitive-input':
      return t('request.error.sensitive');
    case 'request-message-too-long':
      return t('request.error.message');
    case 'request-network-mismatch':
      return t('request.error.network');
    case 'request-asset-not-receivable':
      return t('request.error.asset');
    case 'request-requires-classic-account':
      return t('request.error.account');
    default:
      return t('request.error.invalid');
  }
}
