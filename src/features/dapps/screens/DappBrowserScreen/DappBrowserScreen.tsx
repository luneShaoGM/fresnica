import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import { AccountAvatar } from '@features/contacts/AccountAvatar';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import { DappCatalogIcon, DappInitialsIcon } from '../../DappCatalogIcon';
import { DappDetailSheet } from '../../DappDetailSheet';
import { createStyles as createDetailStyles } from '../DAppsScreen/styles';
import type { DappContractTracking } from '@capabilities/dapp-interaction/dappContractTracking';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type RefAttributes } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StatusBar, Text, useWindowDimensions, View } from 'react-native';

import type {
  DappBrowserNavigation,
  DappMessageReplyTarget,
  DappBrowserSurfaceProps,
  DappBrowserSurfaceHandle,
  DappPageAppearance,
} from '../../../../capabilities/dapp-interaction/browserTransport';
import {
  normalizeUntrustedDappUrl,
  readPublicDappNavigation,
} from '../../../../capabilities/dapp-interaction/externalDappUrl';
import type { DappAssetRequest, ReviewedDappAsset } from '../../../../capabilities/dapp-interaction/dappAssetRequest';
import type {
  DappAuthorizationIntent,
  DappAuthorizationSigner,
} from '../../../../capabilities/dapp-interaction/dappAuthorizationSigner';
import {
  dappTransactionReviewExpiryMs,
  type DappTransactionIntent,
} from '../../../../capabilities/dapp-interaction/dappTransactionIntent';
import type { DappMessageSigner } from '../../../../capabilities/dapp-interaction/dappMessageSigner';
import type { DappTransactionSigner } from '../../../../capabilities/dapp-interaction/dappTransactionSigner';
import {
  createFreighterSession,
  type BridgeDecision,
  type BridgeResponse,
  type DappNotificationResponse,
  type DappPublicSelection,
} from '../../../../capabilities/dapp-interaction/freighterSession';
import type {
  DappGrantScope,
  DappPermissionStore,
} from '../../../../capabilities/dapp-interaction/dappPermissionStore';
import type { AccountRecord } from '@capabilities/account/types';
import { useLocalization } from '../../../../locale';
import { BottomSheet, Screen } from '../../../../ui/components';
import { NativeButton } from '../../../../ui/components/NativeButton';
import { AppThemeProvider, useAppTheme, useThemedStyles } from '../../../../ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { createDappChromeTheme } from '@ui/theme/dappChromeTheme';

import { DappConnectSheet } from './DappConnectSheet';
import { DappSignSheet } from './DappSignSheet';
import { createStyles } from './styles';

const ANDROID_BACK_SETTLE_MS = 3_000;
type AndroidHistorySnapshot = Readonly<{ navigation: DappBrowserNavigation; epoch: number }>;

type Props = Readonly<{
  url: string;
  active: boolean;
  onClose: () => void;
  subscribeAndroidEdgeNavigation?: (listener: (direction: 'back' | 'forward') => void) => (() => void) | undefined;
  onTransportUnavailable?: () => void;
  onVisit?: (url: string) => void;
  accountChoices?: readonly AccountRecord[];
  isWatchOnlyAccount?: (id: string) => boolean;
  onSwitchAccount?: (id: string, origin: string) => Promise<void>;
  onSwitchNetwork?: (target: { catalogId: string } | { origin: string }) => void;
  catalogEntry?: DappCatalogEntry;
  catalogMedia?: DappCatalogPort['publicMedia'];
  online?: boolean;
  copyWebsite?: (origin: string) => Promise<void>;
  openExternalOrigin?: (origin: string) => Promise<void>;
  shareWebsite?: (origin: string) => Promise<unknown>;
  notificationNow?: () => number;
  showNotification?: (origin: string, title: string, body: string, expiresAt: number) => boolean;
  currentSelection: () => DappPublicSelection | undefined;
  subscribeSelection: (listener: () => void) => () => void;
  createNonce: () => string;
  signTransaction: DappTransactionSigner;
  signMessage?: DappMessageSigner;
  signAuthorization?: DappAuthorizationSigner;
  addAsset?: DappAssetRequest;
  trackContract?: DappContractTracking;
  permissions: DappPermissionStore;
  // One-use proof consumed by App composition; not a route param or grant.
  requireFreshConnection?: boolean;
  trustedCatalogOrigin?: string;
  BrowserSurface: ComponentType<DappBrowserSurfaceProps & RefAttributes<DappBrowserSurfaceHandle>>;
}>;

type PendingSignature = Readonly<{
  origin: string;
  acknowledgedMemoCheck?: DappTransactionIntent['memoCheck'];
  target?: DappMessageReplyTarget;
  reviewExpiresAt?: number;
  asset?: ReviewedDappAsset;
  documentEpoch: number;
  generation: number;
  passphraseRequired: boolean;
  biometricReview?: object;
  biometricPasswordFallback?: boolean;
}> &
  (
    | Readonly<{ transactionXdrBase64: string; intent: DappTransactionIntent; authorization?: never }>
    | Readonly<{ authorization: { preimage: string; intent: DappAuthorizationIntent }; intent?: never }>
  );

type PendingContract = Extract<BridgeDecision, { kind: 'track-contract' }> & {
  generation: number;
  epoch: number;
  target: DappMessageReplyTarget;
};

type PendingMessage = Extract<BridgeDecision, { kind: 'sign-message' }> & {
  generation: number;
  epoch: number;
  target: DappMessageReplyTarget;
};

type PendingPermission = Readonly<{
  origin: string;
  documentEpoch: number;
  target?: DappMessageReplyTarget;
}>;

const lightBrowserTheme = createAppearanceTheme(false);
const darkBrowserTheme = createAppearanceTheme(true);

export function DappBrowserScreen({
  url,
  active,
  onClose,
  subscribeAndroidEdgeNavigation,
  onTransportUnavailable,
  onVisit,
  copyWebsite,
  openExternalOrigin,
  shareWebsite,
  catalogEntry,
  catalogMedia,
  online = true,
  accountChoices,
  isWatchOnlyAccount = () => false,
  onSwitchAccount,
  onSwitchNetwork,
  showNotification,
  notificationNow,
  currentSelection,
  subscribeSelection,
  createNonce,
  signTransaction,
  signMessage,
  signAuthorization,
  addAsset,
  trackContract,
  permissions,
  trustedCatalogOrigin,
  requireFreshConnection,
  BrowserSurface,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const walletTheme = useAppTheme();
  const [pageAppearance, setPageAppearance] = useState<DappPageAppearance>('default');
  const chromeTheme = useMemo(() => {
    if (typeof pageAppearance === 'object') {
      return createDappChromeTheme(pageAppearance.solidBackground, lightBrowserTheme, darkBrowserTheme);
    }
    if (pageAppearance === 'dark' && walletTheme.statusBarContent !== 'light') return darkBrowserTheme;
    if (pageAppearance === 'light' && walletTheme.statusBarContent !== 'dark') return lightBrowserTheme;
    return walletTheme;
  }, [pageAppearance, walletTheme]);
  const chromeStyles = useMemo(() => createStyles(chromeTheme), [chromeTheme]);
  const detailStyles = useThemedStyles(createDetailStyles);
  const live = useRef(active);
  live.current = active;
  const surface = useRef<DappBrowserSurfaceHandle>(null);
  const initial = useRef<
    | {
        url: string;
        origin: string;
        token: string;
        selection: DappPublicSelection;
        session: ReturnType<typeof createFreighterSession>;
      }
    | undefined
  >(undefined);
  const [stale, setStale] = useState(false);
  const [pendingPermission, setPendingPermission] = useState<PendingPermission>();
  const permissionRequest = useRef<PendingPermission | undefined>(undefined);
  const permissionDocumentActive = useRef(true);
  const locallyRevoking = useRef(false);
  const permissionHistoryPending = useRef(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showConnection, setShowConnection] = useState(false);
  const window = useWindowDimensions();
  const [headerSize, setHeaderSize] = useState({ width: 0, height: 0 });
  const [showAccounts, setShowAccounts] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [, setConnectionRevision] = useState(0);
  const [page, setPage] = useState<{ origin: string; title?: string; canGoBack: boolean; canGoForward: boolean }>({
    origin: '',
    canGoBack: false,
    canGoForward: false,
  });
  type NotificationRequest = Extract<BridgeDecision, { kind: 'notification' }> & {
    origin: string;
    epoch: number;
  };
  const notificationRequest = useRef<NotificationRequest | undefined>(undefined);
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pendingNotification, setPendingNotification] = useState<NotificationRequest>();
  const clearNotification = () => {
    clearTimeout(notificationTimer.current);
    notificationTimer.current = undefined;
    notificationRequest.current = undefined;
    setPendingNotification(undefined);
  };
  const [pendingSign, setPendingSign] = useState<PendingSignature>();
  const [pendingContract, setPendingContract] = useState<PendingContract>();
  const contractAbort = useRef<AbortController | undefined>(undefined);
  const clearContract = () => {
    if (contractAbort.current) {
      contractAbort.current.abort();
      contractAbort.current = undefined;
      setSigningNow(false);
    }
    setPendingContract(undefined);
  };
  const [pendingMessage, setPendingMessage] = useState<PendingMessage>();
  const [messageExpired, setMessageExpired] = useState(false);
  const [signingNow, setSigningNow] = useState(false);
  const messageReplyTarget = useRef<DappMessageReplyTarget | undefined>(undefined);
  const originChanging = useRef(false);
  const documentEpoch = useRef(0);
  const androidHistory = useRef<AndroidHistorySnapshot | undefined>(undefined);
  const androidHistoryStartingUrl = useRef<string | undefined>(undefined);
  const androidHistoryInFlight = useRef<(AndroidHistorySnapshot & { deadline: number }) | undefined>(undefined);
  const committedClose = useRef(false);
  const handleAndroidBack = useRef<() => boolean>(() => false);
  const handleAndroidForward = useRef<() => void>(() => {});
  const documentOrigin = useRef<string | undefined>(undefined);
  const signGeneration = useRef(0);
  const signing = useRef(false);
  const curatedDocument = useRef<'unconfirmed' | 'confirmed' | 'retired'>('unconfirmed');
  const hasDocumentStarted = useRef(false);
  const [signError, setSignError] = useState(false);
  const [uncertainAssetHashes, setUncertainAssetHashes] = useState<string[]>([]);
  const [permissionStorageError, setPermissionStorageError] = useState<'grant' | 'revoke'>();
  const menuLifetime = useRef({ open: false, revision: 0 });
  const handoffInFlight = useRef(false);
  const [handoffStatus, setHandoffStatus] = useState<'copied' | 'copy-failed' | 'open-failed'>();
  const dismissBrowserMenu = useCallback(() => {
    menuLifetime.current = { open: false, revision: menuLifetime.current.revision + 1 };
    setShowConnection(false);
    setHandoffStatus(undefined);
  }, []);

  const currentSession = () => live.current && !stale && !locallyRevoking.current && current?.session.isLive() === true;

  if (!initial.current) {
    try {
      const target = normalizeUntrustedDappUrl(url);
      const selection = currentSelection();
      if (selection !== undefined) {
        const token = createNonce();
        const trustedInitialOrigin = trustedCatalogOrigin === target.origin;
        documentOrigin.current = target.origin;
        const hasSavedGrant = () => {
          const origin = documentOrigin.current;
          return (
            origin !== undefined &&
            permissions.has({
              origin,
              accountId: selection.accountId,
              networkId: selection.networkId,
            })
          );
        };
        initial.current = Object.freeze({
          url: target.url,
          origin: target.origin,
          token,
          selection: Object.freeze({ ...selection }),
          session: createFreighterSession({
            origin: target.origin,
            token,
            initial: selection,
            current: () => (live.current ? currentSelection() : undefined),
            persistedAllowed: requireFreshConnection ? undefined : hasSavedGrant,
            catalogReadAllowed: () =>
              trustedInitialOrigin &&
              curatedDocument.current === 'confirmed' &&
              documentOrigin.current === target.origin,
            persistedNotificationAllowed: requireFreshConnection ? undefined : hasSavedGrant,
            notificationNow,
          }),
        });
      }
    } catch {
      // Bad route/entropy/account fails closed without initializing WebView.
    }
  }
  const current = initial.current;
  const settlePermission = useCallback(
    (approve = false) => {
      permissionRequest.current = undefined;
      setPendingPermission(undefined);
      return current?.session.resolvePermission(approve);
    },
    [current],
  );

  const retirePermissionDocument = () => {
    // An early navigation event retires consent before a new document starts.
    permissionDocumentActive.current = false;
    permissionHistoryPending.current = false;
    settlePermission();
  };

  useEffect(() => {
    if (!current) return;
    const unsubscribe = subscribeSelection(() => {
      // The owner publishes monotonic revisions. Even A->B->A revokes the
      // original dApp connection and unmounts the WebView on first change.
      current.session.revoke();
      contractAbort.current?.abort();
      setStale(true);
    });
    return () => {
      unsubscribe();
      contractAbort.current?.abort();
      clearTimeout(notificationTimer.current);
      notificationRequest.current = undefined;
      current.session.revoke();
    };
  }, [current, subscribeSelection]);

  useEffect(() => {
    if (!current) return;
    return permissions.subscribe(event => {
      if (
        event.kind === 'closed' ||
        (event.kind === 'account-revoked' && event.accountId === current.selection.accountId) ||
        (event.kind === 'revoked' &&
          !locallyRevoking.current &&
          event.scope.origin === documentOrigin.current &&
          event.scope.accountId === current.selection.accountId &&
          event.scope.networkId === current.selection.networkId)
      ) {
        current.session.revoke();
        contractAbort.current?.abort();
        signGeneration.current += 1;
        settlePermission();
        setPendingSign(undefined);
        setPendingMessage(undefined);
        setStale(true);
      }
    });
  }, [current, permissions, settlePermission]);

  useEffect(() => {
    if (!active && current) {
      current.session.revoke();
      contractAbort.current?.abort();
      setStale(true);
    }
  }, [active, current]);

  const reply = (message: BridgeResponse | DappNotificationResponse, target?: DappMessageReplyTarget) => {
    if (active && !stale && !locallyRevoking.current) {
      if (target) surface.current?.reply(message, target);
      else surface.current?.reply(message);
    }
  };

  const expireMessage = useCallback(
    (request: Pick<PendingMessage, 'generation' | 'target'>) => {
      if (
        request.generation !== signGeneration.current ||
        messageReplyTarget.current?.replyId !== request.target.replyId
      )
        return;
      signGeneration.current += 1;
      messageReplyTarget.current = undefined;
      setPendingMessage(undefined);
      setSignError(false);
      setMessageExpired(true);
      const expired = current?.session.finishSign({ status: 'failed', error: 'request-expired' });
      if (expired && live.current) surface.current?.reply(expired, request.target);
    },
    [current],
  );

  const transactionTarget = useRef<DappMessageReplyTarget | undefined>(undefined);
  const transactionDeadline = useRef(0);
  const classicPreflight = useRef<Readonly<{ target: DappMessageReplyTarget; controller: AbortController }> | undefined>(
    undefined,
  );
  const abortClassicPreflight = (target = transactionTarget.current) => {
    const preflight = classicPreflight.current;
    if (preflight && target === preflight.target) preflight.controller.abort();
  };
  const transactionExpired = (target: DappMessageReplyTarget, reviewExpiresAt = target.expiresAt) =>
    performance.now() >= transactionDeadline.current ||
    (reviewExpiresAt !== undefined && Date.now() >= reviewExpiresAt);

  const isAuthorizationDocumentCurrent = (origin: string, epoch: number) =>
    permissionDocumentActive.current &&
    !originChanging.current &&
    documentOrigin.current === origin &&
    documentEpoch.current === epoch;

  const expireTransaction = (target: DappMessageReplyTarget) => {
    if (!currentSession() || transactionTarget.current !== target) return;
    abortClassicPreflight(target);
    transactionTarget.current = undefined;
    clearContract();
    signGeneration.current += 1;
    setPendingSign(undefined);
    setSignError(false);
    const expired = current?.session.finishSign({ status: 'failed', error: 'request-expired' });
    if (expired) reply(expired, target);
  };

  const handleReplyExpired = (replyId: string, origin: string) => {
    if (!currentSession() || documentOrigin.current !== origin) return;
    if (permissionRequest.current?.target?.replyId === replyId) {
      settlePermission();
      return;
    }
    const transaction = transactionTarget.current;
    if (transaction?.replyId === replyId) {
      expireTransaction(transaction);
      return;
    }
    const target = messageReplyTarget.current;
    if (!target || target.replyId !== replyId) return;
    // The request and expiry may arrive before React commits pendingMessage.
    // These refs bind the native event to the current request synchronously.
    expireMessage({ generation: signGeneration.current, target });
  };

  useEffect(() => {
    if (!pendingMessage || pendingMessage.target.expiresAt === undefined) return;
    const request = pendingMessage;
    const expiresAt = pendingMessage.target.expiresAt;
    // Native expiry also retires this generation if wall time moves back before timer setup.
    const timer = setTimeout(() => expireMessage(request), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [pendingMessage, expireMessage]);

  useEffect(() => {
    const target = pendingSign?.target;
    if (!target) return;
    const expiresAt = pendingSign.reviewExpiresAt ?? target.expiresAt;
    const remaining = Math.min(
      transactionDeadline.current - performance.now(),
      expiresAt === undefined ? Infinity : expiresAt - Date.now(),
    );
    const timer = setTimeout(() => expireTransaction(target), Math.max(0, remaining));
    return () => clearTimeout(timer);
  });

  const handleMessage = (
    raw: string,
    messageUrl: string,
    replyId?: string,
    replyExpiresAt?: number,
    firstCommittedDocumentUrl?: string,
  ) => {
    if (!current || !active || stale || originChanging.current || locallyRevoking.current) return;
    if (curatedDocument.current !== 'retired') {
      const verified = firstCommittedDocumentUrl && readPublicDappNavigation(firstCommittedDocumentUrl);
      const status = !verified ? 'unconfirmed' : verified.url === current.url ? 'confirmed' : 'retired';
      if (status !== curatedDocument.current) {
        curatedDocument.current = status;
        if (trustedCatalogOrigin) setConnectionRevision(revision => revision + 1);
      }
    }
    const decision = current.session.receive(raw, messageUrl);
    const target = replyId
      ? { replyId, ...(replyExpiresAt === undefined ? {} : { expiresAt: replyExpiresAt }) }
      : undefined;
    if (decision.kind === 'notification') {
      const origin = documentOrigin.current;
      const remainingMs = decision.expiresAt - (notificationNow?.() ?? Number.NaN);
      if (!showNotification || !origin || notificationRequest.current || !(remainingMs > 0)) {
        reply({ source: 'FRESNICA_DAPP_MSG_RESPONSE', messagedId: decision.messageId, shown: false });
      } else {
        const request = {
          ...decision,
          origin,
          epoch: documentEpoch.current,
        };
        notificationRequest.current = request;
        setPendingNotification(request);
        notificationTimer.current = setTimeout(() => answerNotification(request, false), remainingMs);
      }
    }
    if (decision.kind === 'respond') reply(decision.response, target);
    if (decision.kind === 'permission') {
      if (!permissionDocumentActive.current) {
        settlePermission();
        return;
      }
      const request = { origin: decision.origin, documentEpoch: documentEpoch.current, target };
      permissionRequest.current = request;
      setPendingPermission(request);
    }
    if (decision.kind === 'sign-message') {
      if (!target || !signMessage) {
        const failed = current.session.finishSign({ status: 'failed', error: 'unsupported-signer' });
        if (failed && target) reply(failed, target);
        return;
      }
      signGeneration.current += 1;
      setSignError(false);
      setMessageExpired(false);
      messageReplyTarget.current = target;
      const request = { ...decision, generation: signGeneration.current, epoch: documentEpoch.current, target };
      if (target.expiresAt !== undefined && Date.now() >= target.expiresAt) expireMessage(request);
      else setPendingMessage(request);
    }
    if (decision.kind === 'track-contract') {
      if (
        !permissionDocumentActive.current ||
        !target ||
        !trackContract?.canReview(current.selection, decision.contractId)
      ) {
        const failed = current.session.finishSign({ status: 'failed', error: 'asset-failed' });
        if (failed && target) reply(failed, target);
        return;
      }
      transactionTarget.current = target;
      transactionDeadline.current = performance.now() + 120_000;
      if (transactionExpired(target)) {
        expireTransaction(target);
        return;
      }
      setPendingContract({ ...decision, generation: ++signGeneration.current, epoch: documentEpoch.current, target });
      return;
    }
    if (decision.kind === 'add-asset') {
      const generation = ++signGeneration.current;
      const epoch = documentEpoch.current;
      if (!target || !addAsset) {
        const failed = current.session.finishSign({ status: 'failed', error: 'asset-failed' });
        if (failed && target) reply(failed, target);
        return;
      }
      transactionTarget.current = target;
      transactionDeadline.current = performance.now() + 120_000;
      if (transactionExpired(target)) {
        expireTransaction(target);
        return;
      }
      void (async () => {
        let asset: ReviewedDappAsset | undefined;
        try {
          asset = await addAsset(current.selection, decision);
        } catch {
          // Do not expose wallet or upstream errors to the page.
        }
        if (!currentSession() || generation !== signGeneration.current || epoch !== documentEpoch.current) return;
        if (transactionExpired(target)) {
          expireTransaction(target);
          return;
        }
        if (!asset) {
          transactionTarget.current = undefined;
          const failed = current.session.finishSign({ status: 'failed', error: 'asset-failed' });
          if (failed) reply(failed, target);
          return;
        }
        setSignError(false);
        setPendingSign({
          origin: decision.origin,
          intent: asset.intent,
          transactionXdrBase64: '',
          documentEpoch: epoch,
          generation,
          passphraseRequired: true,
          target,
          asset,
        });
      })();
    }
    if (decision.kind === 'sign-authorization') {
      const epoch = documentEpoch.current;
      if (!target || !signAuthorization || !isAuthorizationDocumentCurrent(decision.origin, epoch)) {
        const failed = current.session.finishSign({ status: 'failed', error: 'invalid-authorization' });
        if (target && failed) reply(failed, target);
        return;
      }
      transactionTarget.current = target;
      transactionDeadline.current = performance.now() + 120_000;
      const generation = ++signGeneration.current;
      const isCurrent = () =>
        currentSession() &&
        current.session.canSignAuthorization() &&
        isAuthorizationDocumentCurrent(decision.origin, epoch) &&
        generation === signGeneration.current &&
        transactionTarget.current === target &&
        !transactionExpired(target);
      if (!isCurrent()) {
        if (transactionExpired(target)) expireTransaction(target);
        return;
      }
      const timer = setTimeout(
        () => expireTransaction(target),
        Math.max(
          0,
          Math.min(
            transactionDeadline.current - performance.now(),
            target.expiresAt === undefined ? Infinity : target.expiresAt - Date.now(),
          ),
        ),
      );
      signAuthorization
        .inspect({
          accountId: current.selection.accountId,
          accountAddress: current.selection.address,
          networkId: current.selection.networkId,
          networkPassphrase: current.selection.networkPassphrase,
          preimage: decision.preimage,
          isCurrent,
        })
        .catch(() => undefined)
        .then(intent => {
          clearTimeout(timer);
          if (!isCurrent()) {
            if (transactionExpired(target)) expireTransaction(target);
            return;
          }
          if (!intent || 'status' in intent) {
            transactionTarget.current = undefined;
            const failed = current.session.finishSign({
              status: 'failed',
              error: intent?.status === 'address-v2-required' ? 'authorization-address-v2-required' : 'invalid-authorization',
            });
            if (failed) reply(failed, target);
            return;
          }
          setSignError(false);
          setPendingSign({
            authorization: { preimage: decision.preimage, intent },
            biometricReview: intent.biometricReview,
            origin: decision.origin,
            target,
            documentEpoch: epoch,
            generation,
            passphraseRequired: !intent.biometricReview,
          });
        });
      return;
    }
    if (decision.kind === 'sign-transaction') {
      transactionTarget.current = target;
      transactionDeadline.current = performance.now() + 120_000;
      const generation = signGeneration.current + 1;
      signGeneration.current = generation;
      inspectSignature(decision, generation, target).catch(() => undefined);
    }
  };

  const answerNotification = (request: NotificationRequest, approved: boolean) => {
    if (notificationRequest.current !== request) return;
    clearNotification();
    const stillCurrent = () =>
      currentSession() && documentEpoch.current === request.epoch && documentOrigin.current === request.origin;
    if (!stillCurrent()) return;
    let shown = false;
    if (approved && current?.session.notificationAllowed() && (notificationNow?.() ?? Number.NaN) < request.expiresAt) {
      try {
        shown = showNotification?.(request.origin, request.title, request.body, request.expiresAt) === true;
      } catch {
        // An unavailable native transport reports failure to the requesting document.
      }
    }
    if (stillCurrent()) reply({ source: 'FRESNICA_DAPP_MSG_RESPONSE', messagedId: request.messageId, shown });
  };

  const inspectSignature = async (
    decision: Extract<BridgeDecision, { kind: 'sign-transaction' }>,
    generation: number,
    target?: DappMessageReplyTarget,
  ) => {
    if (!current) return;
    let inspected: Awaited<ReturnType<DappTransactionSigner>>;
    try {
      inspected = await signTransaction({
        phase: 'inspect',
        accountId: current.selection.accountId,
        accountAddress: decision.accountAddress,
        networkId: current.selection.networkId,
        networkPassphrase: decision.networkPassphrase,
        transactionXdrBase64: decision.transactionXdrBase64,
      });
    } catch {
      inspected = { status: 'invalid' };
    }
    if (!current || generation !== signGeneration.current || !currentSession()) return;
    if (target && transactionExpired(target)) {
      expireTransaction(target);
      return;
    }
    if (inspected.status === 'ready' && !target) {
      current.session.finishSign({ status: 'failed', error: 'invalid-transaction' });
      return;
    }
    if (inspected.status !== 'ready') {
      transactionTarget.current = undefined;
      const failed = current.session.finishSign({
        status: 'failed',
        error:
          inspected.status === 'unsupported-signer'
            ? 'unsupported-signer'
            : inspected.status === 'offer-preflight-failed'
              ? 'offer-preflight-failed'
              : 'invalid-transaction',
      });
      if (failed) reply(failed, target);
      return;
    }
    let reviewExpiresAt = target?.expiresAt;
    const envelopeExpiry = dappTransactionReviewExpiryMs(inspected.intent);
    if (target && envelopeExpiry !== undefined) {
      reviewExpiresAt = Math.min(envelopeExpiry, reviewExpiresAt ?? Infinity);
      // Keep the shorter review budget without changing the native reply handle.
      transactionDeadline.current = Math.min(
        transactionDeadline.current,
        performance.now() + (reviewExpiresAt - Date.now()),
      );
      if (transactionExpired(target, reviewExpiresAt)) {
        expireTransaction(target);
        return;
      }
    }
    setPendingSign({
      reviewExpiresAt,
      transactionXdrBase64: decision.transactionXdrBase64,
      origin: decision.origin,
      intent: inspected.intent,
      ...(target === undefined ? {} : { target }),
      documentEpoch: documentEpoch.current,
      generation,
      biometricReview: inspected.biometricReview,
      passphraseRequired: !inspected.biometricReview,
    });
  };

  const rejectSignature = () => {
    abortClassicPreflight();
    clearContract();
    signGeneration.current += 1;
    setPendingSign(undefined);
    setPendingMessage(undefined);
    setSignError(false);
    setMessageExpired(false);
    if (!current || !active || stale) return;
    const target = current.session.hasPendingMessage() ? messageReplyTarget.current : transactionTarget.current;
    transactionTarget.current = undefined;
    messageReplyTarget.current = undefined;
    const declined = current.session.finishSign({ status: 'declined' });
    if (declined) reply(declined, target);
  };

  const confirmContract = async (request: PendingContract) => {
    const isCurrent = () =>
      permissionDocumentActive.current &&
      currentSession() &&
      !originChanging.current &&
      request.generation === signGeneration.current &&
      request.epoch === documentEpoch.current &&
      request.origin === documentOrigin.current &&
      request.target === transactionTarget.current &&
      !transactionExpired(request.target);
    if (!current || !trackContract || !isCurrent() || contractAbort.current) return;
    const controller = new AbortController();
    contractAbort.current = controller;
    setSigningNow(true);
    let ok = false;
    try {
      ok = await trackContract.track(current.selection, request.contractId, controller.signal, isCurrent);
    } catch {
      // Do not disclose account-store or RPC errors to the page.
    } finally {
      if (contractAbort.current === controller) {
        contractAbort.current = undefined;
        setSigningNow(false);
      }
    }
    if (!isCurrent() || controller.signal.aborted) return;
    setPendingContract(undefined);
    transactionTarget.current = undefined;
    const result = current.session.finishSign(
      ok ? { status: 'asset-added', contractId: request.contractId } : { status: 'failed', error: 'asset-failed' },
    );
    if (result) reply(result, request.target);
  };

  const acknowledgeMemo = (request: PendingSignature) => {
    const memoCheck = request.intent?.memoCheck;
    if (
      !memoCheck?.unchecked.length ||
      memoCheck.required.length ||
      signing.current ||
      originChanging.current ||
      !currentSession() ||
      request.generation !== signGeneration.current ||
      request.documentEpoch !== documentEpoch.current ||
      !request.target ||
      transactionTarget.current !== request.target ||
      transactionExpired(request.target, request.reviewExpiresAt)
    )
      return;
    setPendingSign(latest => (latest === request ? { ...latest, acknowledgedMemoCheck: memoCheck } : latest));
  };

  const confirmSignature = async (appPassphrase: string) => {
    if (!current || !pendingSign || signing.current || !currentSession()) return;
    const request = pendingSign;
    const memoCheck = request.intent?.memoCheck;
    if (
      request.documentEpoch !== documentEpoch.current ||
      request.generation !== signGeneration.current ||
      memoCheck?.required.length ||
      (memoCheck?.unchecked.length && request.acknowledgedMemoCheck !== memoCheck)
    )
      return;
    if (request.target && transactionExpired(request.target, request.reviewExpiresAt)) {
      expireTransaction(request.target);
      return;
    }
    const generation = request.generation;
    const isCurrent = () =>
      transactionTarget.current === request.target &&
      !originChanging.current &&
      currentSession() &&
      generation === signGeneration.current &&
      request.documentEpoch === documentEpoch.current &&
      request.target !== undefined &&
      !transactionExpired(request.target, request.reviewExpiresAt);
    const preflight =
      request.intent?.classicCombination && request.target
        ? { target: request.target, controller: new AbortController() }
        : undefined;
    const deadlineMonotonicMs = transactionDeadline.current;
    if (preflight) classicPreflight.current = preflight;
    signing.current = true;
    setSigningNow(true);
    setSignError(false);
    try {
      if (!isCurrent()) return;
      if (request.asset) {
        if (!appPassphrase) return;
        const result = await request.asset.submit(appPassphrase, isCurrent);
        // A broadcast can outlive the website's reply, but still needs wallet recovery.
        if (result.status === 'submission-uncertain') {
          const { transactionHash } = result;
          setUncertainAssetHashes(hashes => (hashes.includes(transactionHash) ? hashes : [...hashes, transactionHash]));
        }
        if (!isCurrent()) return;
        if (result.status === 'passphrase-required') {
          setSignError(true);
          return;
        }
        transactionTarget.current = undefined;
        const completed = current.session.finishSign(
          result.status === 'added'
            ? { status: 'asset-added', contractId: request.asset.contractId }
            : { status: 'failed', error: result.status },
        );
        setPendingSign(undefined);
        if (completed) reply(completed, request.target);
        return;
      }
      if (request.authorization) {
        if ((!appPassphrase && !request.biometricReview) || !signAuthorization) return;
        const isAuthorizationCurrent = () =>
          isCurrent() &&
          isAuthorizationDocumentCurrent(request.origin, request.documentEpoch) &&
          current.session.canSignAuthorization();
        if (!isAuthorizationCurrent()) return;
        const result = await signAuthorization.sign({
          accountId: current.selection.accountId,
          accountAddress: current.selection.address,
          networkId: current.selection.networkId,
          networkPassphrase: current.selection.networkPassphrase,
          preimage: request.authorization.preimage,
          reviewedHash: request.authorization.intent.preimageHash,
          ...(request.biometricReview ? { biometricReview: request.biometricReview } : {}),
          appPassphrase,
          isCurrent: isAuthorizationCurrent,
        });
        if (!isAuthorizationCurrent()) return;
        if (result.status === 'passphrase-required') {
          if (!request.passphraseRequired) {
            const generation = ++signGeneration.current;
            setPendingSign({ ...request, generation, passphraseRequired: true, biometricPasswordFallback: true });
          } else setSignError(true);
          return;
        }
        transactionTarget.current = undefined;
        setPendingSign(undefined);
        const completed = current.session.finishSign(
          result.status === 'signed'
            ? { status: 'authorization-signed', signature: result.signature, signerAddress: result.signerAddress }
            : { status: 'failed', error: 'invalid-authorization' },
        );
        if (completed) reply(completed, request.target);
        return;
      }
      const signed = await signTransaction({
        phase: 'sign',
        accountId: current.selection.accountId,
        accountAddress: current.selection.address,
        networkId: current.selection.networkId,
        networkPassphrase: current.selection.networkPassphrase,
        transactionXdrBase64: request.transactionXdrBase64,
        reviewedHash: request.intent.hash,
        ...(request.biometricReview ? { biometricReview: request.biometricReview } : {}),
        reviewedMemoCheck: request.acknowledgedMemoCheck,
        reviewedOffer: request.intent.reviewedOffer,
        reviewedClaim: request.intent.operations.find(op => op.type === 'claim-balance'),
        reviewedClaimableReserveXlm: request.intent.operations.find(op => op.type === 'create-claimable-balance')
          ?.reserveXlm,
        reviewedClassicCombination: request.intent.classicCombination,
        ...(preflight
          ? {
              classicPreflightLifetime: {
                deadlineMonotonicMs,
                expiresAtUnixMs: request.reviewExpiresAt ?? preflight.target.expiresAt,
                signal: preflight.controller.signal,
              },
            }
          : {}),
        isCurrent,
        appPassphrase,
      });
      if (!isCurrent()) {
        if (preflight && transactionExpired(preflight.target, request.reviewExpiresAt)) {
          expireTransaction(preflight.target);
        }
        return;
      }
      if (signed.status === 'memo-review-required') {
        signGeneration.current += 1;
        setPendingSign({
          ...request,
          generation: signGeneration.current,
          acknowledgedMemoCheck: undefined,
          biometricPasswordFallback: false,
          intent: { ...request.intent, memoCheck: signed.memoCheck },
        });
        return;
      }
      if (signed.status === 'passphrase-required') {
        setSignError(request.passphraseRequired);
        if (!request.passphraseRequired) {
          signGeneration.current += 1;
          setPendingSign({
            ...request,
            generation: signGeneration.current,
            passphraseRequired: true,
            biometricPasswordFallback: true,
          });
        }
        return;
      }
      const completed = current.session.finishSign(
        signed.status === 'signed'
          ? { status: 'signed', signedTransaction: signed.signedTransaction, signerAddress: signed.signerAddress }
          : {
              status: 'failed',
              error:
                signed.status === 'unsupported-signer'
                  ? 'unsupported-signer'
                  : signed.status === 'offer-preflight-failed'
                    ? 'offer-preflight-failed'
                    : 'invalid-transaction',
            },
      );
      transactionTarget.current = undefined;
      setPendingSign(undefined);
      if (completed) reply(completed, request.target);
    } catch (error) {
      if (!isCurrent()) return;
      if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'user-cancel') {
        const declined = current.session.finishSign({ status: 'declined' });
        transactionTarget.current = undefined;
        setPendingSign(undefined);
        if (declined) reply(declined, request.target);
      } else if (request.biometricReview && !request.passphraseRequired) {
        // The attempt is spent. Only a typed availability result above may open the password step.
        const failed = current.session.finishSign({ status: 'failed', error: request.authorization ? 'invalid-authorization' : 'invalid-transaction' });
        transactionTarget.current = undefined;
        setPendingSign(undefined);
        if (failed) reply(failed, request.target);
      } else {
        setSignError(true);
      }
    } finally {
      if (preflight && classicPreflight.current === preflight) classicPreflight.current = undefined;
      signing.current = false;
      setSigningNow(false);
    }
  };

  const confirmMessage = async (request: PendingMessage, appPassphrase: string) => {
    if (request.target.expiresAt !== undefined && Date.now() >= request.target.expiresAt) {
      expireMessage(request);
      return;
    }
    if (!current || !signMessage || !appPassphrase || signing.current) return;
    const isCurrent = () =>
      currentSession() &&
      request.generation === signGeneration.current &&
      request.epoch === documentEpoch.current &&
      (request.target.expiresAt === undefined || Date.now() < request.target.expiresAt) &&
      current.session.canSignMessage();
    if (!isCurrent()) return;
    signing.current = true;
    setSigningNow(true);
    setSignError(false);
    try {
      const signature = await signMessage({
        accountId: current.selection.accountId,
        accountAddress: current.selection.address,
        networkId: current.selection.networkId,
        message: request.message,
        encoding: request.encoding,
        appPassphrase,
        isCurrent,
      });
      if (!isCurrent()) return;
      const completed = current.session.finishSign(
        signature
          ? { status: 'message-signed', signedBlob: signature, signerAddress: current.selection.address }
          : { status: 'failed', error: 'unsupported-signer' },
      );
      setPendingMessage(undefined);
      messageReplyTarget.current = undefined;
      if (completed) reply(completed, request.target);
    } catch (error) {
      if (!isCurrent()) return;
      if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'user-cancel') {
        rejectSignature();
      } else {
        setSignError(true);
      }
    } finally {
      signing.current = false;
      setSigningNow(false);
    }
  };

  const navigateBrowser = (action: 'goBack' | 'goForward' | 'reload') => {
    // Android system Back must not reuse the pre-traversal history, including
    // when the first command came from the browser toolbar.
    if (Platform.OS === 'android' && androidHistory.current) {
      androidHistoryInFlight.current = {
        ...androidHistory.current,
        deadline: performance.now() + ANDROID_BACK_SETTLE_MS,
      };
    }
    dismissBrowserMenu();
    setShowAccounts(false);
    setShowAbout(false);
    setShareFailed(false);
    curatedDocument.current = 'retired';
    const historyPending =
      action !== 'reload' && (permissionDocumentActive.current || permissionHistoryPending.current);
    retirePermissionDocument();
    permissionHistoryPending.current = historyPending;
    clearNotification();
    if (current?.session.hasPendingMessage() || pendingSign || transactionTarget.current) rejectSignature();
    surface.current?.[action]();
  };

  const choosePermission = (request: PendingPermission, decision: 'once' | 'always' | 'reject') => {
    if (!current || permissionRequest.current !== request) return;
    const { origin, target } = request;
    const isCurrentDocument = () =>
      permissionDocumentActive.current &&
      request.documentEpoch === documentEpoch.current &&
      origin === documentOrigin.current &&
      currentSession();
    if (!isCurrentDocument() || (target?.expiresAt !== undefined && Date.now() >= target.expiresAt)) {
      settlePermission();
      return;
    }
    const result = settlePermission(decision !== 'reject');
    if (result?.kind !== 'respond') return;
    if (!isCurrentDocument()) return;
    if (decision === 'always' && !result.response.error) {
      const scope: DappGrantScope = {
        origin,
        accountId: current.selection.accountId,
        networkId: current.selection.networkId,
      };
      try {
        permissions.grant(scope);
      } catch {
        reply(
          {
            source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
            messagedId: result.response.messagedId,
            error: 'permission-storage-failed',
          },
          target,
        );
        current.session.revoke();
        setPermissionStorageError('grant');
        setStale(true);
        return;
      }
    }
    reply(result.response, target);
  };

  const shouldLoad = (candidate: string) => {
    if (!current || !active || stale) return false;
    if (candidate === 'about:blank') return true;
    return readPublicDappNavigation(candidate) !== undefined;
  };

  const retireDocumentRequests = () => {
    abortClassicPreflight();
    clearContract();
    clearNotification();
    retirePermissionDocument();
    messageReplyTarget.current = undefined;
    transactionTarget.current = undefined;
    documentEpoch.current += 1;
    signGeneration.current += 1;
    setPendingSign(undefined);
    setPendingMessage(undefined);
    setSignError(false);
    setMessageExpired(false);
  };

  const retireInvalidNavigation = () => {
    // A navigation bypassing the normal URL gate must synchronously revoke
    // the bridge. Do not keep showing the previous, trusted address.
    current?.session.revoke();
    retireDocumentRequests();
    setStale(true);
  };

  const onDocumentStart = (nextUrl: string) => {
    if (!current || !currentSession()) return;
    setPageAppearance('default');
    androidHistory.current = undefined;
    if (nextUrl === 'about:blank') {
      originChanging.current = true;
      dismissBrowserMenu();
      setShowAccounts(false);
      setShowAbout(false);
      setShareFailed(false);
      retirePermissionDocument();
      if (hasDocumentStarted.current || curatedDocument.current === 'confirmed') curatedDocument.current = 'retired';
      if (current.session.hasPendingMessage() || transactionTarget.current || pendingSign) rejectSignature();
      return;
    }
    const target = readPublicDappNavigation(nextUrl);
    if (!target) {
      retireInvalidNavigation();
      return;
    }
    androidHistoryStartingUrl.current = target.url;
    dismissBrowserMenu();
    setShowAccounts(false);
    setShowAbout(false);
    setShareFailed(false);
    // A curated launch proves only its first exact main document. A reload,
    // a different path or a redirect drops implicit access forever, including
    // after navigating to another origin and back. SPA history is not a new
    // document and does not retire the first-document proof.
    if (curatedDocument.current !== 'retired') {
      curatedDocument.current = hasDocumentStarted.current || target.url !== current.url ? 'retired' : 'unconfirmed';
    }
    hasDocumentStarted.current = true;
    clearContract();
    clearNotification();
    settlePermission();
    messageReplyTarget.current = undefined;
    abortClassicPreflight();
    transactionTarget.current = undefined;
    documentEpoch.current += 1;
    originChanging.current = false;
    documentOrigin.current = target.origin;
    setPage(previous => ({ ...previous, origin: target.origin, title: undefined }));
    current.session.activateDocument(target.origin);
    permissionHistoryPending.current = false;
    permissionDocumentActive.current = true;
    if (currentSession()) onVisit?.(target.origin);
    signGeneration.current += 1;
    setPendingSign(undefined);
    setPendingMessage(undefined);
    setSignError(false);
    setMessageExpired(false);
  };

  const onNavigation = (next: DappBrowserNavigation) => {
    if (!current || !active || stale) return;
    if (next.url === 'about:blank') {
      setPageAppearance('default');
      androidHistory.current = undefined;
      retirePermissionDocument();
      return;
    }
    const target = readPublicDappNavigation(next.url);
    if (!target) {
      retireInvalidNavigation();
      return;
    }
    // Cross-origin navigation can arrive before the document-start event.
    if (target.origin !== documentOrigin.current) {
      setPageAppearance('default');
      androidHistory.current = undefined;
      originChanging.current = true;
      dismissBrowserMenu();
      setShowAccounts(false);
      setShowAbout(false);
      setShareFailed(false);
      retirePermissionDocument();
      clearNotification();
      if (current.session.hasPendingMessage() || transactionTarget.current || pendingSign) rejectSignature();
    } else if (permissionHistoryPending.current && next.sameDocumentHistory === true) {
      // Do not revive the retired approval or the directory's automatic access.
      // Only a native committed same-document history event can reopen manual consent.
      permissionHistoryPending.current = false;
      permissionDocumentActive.current = true;
    }
    if (
      Platform.OS === 'android' &&
      target.origin === documentOrigin.current &&
      !originChanging.current &&
      (!androidHistoryStartingUrl.current || androidHistoryStartingUrl.current === target.url) &&
      currentSession()
    ) {
      androidHistoryStartingUrl.current = undefined;
      const epoch = documentEpoch.current;
      const previous = androidHistoryInFlight.current;
      // Some providers report only visited history, without the stronger
      // same-document confirmation which alone may reopen manual consent.
      if (!previous || next.sameDocumentHistory || previous.epoch !== epoch ||
        previous.navigation.url !== next.url || previous.navigation.canGoBack !== next.canGoBack ||
        previous.navigation.canGoForward !== next.canGoForward) {
        androidHistoryInFlight.current = undefined;
        androidHistory.current = { navigation: next, epoch };
      }
    }
    if (target.origin !== current.origin) curatedDocument.current = 'retired';
    const title = next.title
      ?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim()
      .slice(0, 120);
    setPage({ origin: target.origin, title, canGoBack: next.canGoBack, canGoForward: next.canGoForward });
  };

  const close = () => {
    if (committedClose.current) return;
    committedClose.current = true;
    clearContract();
    current?.session.revoke();
    retirePermissionDocument();
    clearNotification();
    onClose();
  };

  const hasSettledAndroidHistory = () => {
    const pendingHistory = androidHistoryInFlight.current;
    if (!pendingHistory) return true;
    if (performance.now() < pendingHistory.deadline) return false;
    // A timeout cannot make the pre-traversal snapshot current again.
    androidHistoryInFlight.current = undefined;
    androidHistory.current = undefined;
    return true;
  };

  handleAndroidForward.current = () => {
    if (!live.current || committedClose.current || !currentSession()) return;
    // Native sheets take priority. While ownership moves to their window,
    // Forward must not dismiss a review or change the page underneath it.
    if (showAccounts || showAbout || showConnection || signing.current || signingNow ||
        permissionRequest.current || pendingSign || pendingMessage || pendingContract ||
        notificationRequest.current || menuLifetime.current.open) return;
    if (hasSettledAndroidHistory() && androidHistory.current?.navigation.canGoForward && surface.current) {
      navigateBrowser('goForward');
    }
  };

  handleAndroidBack.current = () => {
    if (!live.current) return false;
    if (committedClose.current) return true;
    if (!currentSession()) {
      close();
      return true;
    }
    // Native Modal handles Back in its own window. These checks also cover the
    // interval before a just-opened consent or review owns that window.
    if (showAccounts || showAbout || signing.current || signingNow) return true;
    if (permissionRequest.current) {
      choosePermission(permissionRequest.current, 'reject');
    } else if (pendingSign || pendingMessage || pendingContract) {
      rejectSignature();
    } else if (notificationRequest.current) {
      answerNotification(notificationRequest.current, false);
    } else if (menuLifetime.current.open) {
      dismissBrowserMenu();
    } else {
      if (!hasSettledAndroidHistory()) return true;
      if (androidHistory.current?.navigation.canGoBack && surface.current) navigateBrowser('goBack');
      else close();
    }
    return true;
  };
  useEffect(() => {
    if (Platform.OS !== 'android' || !active) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => handleAndroidBack.current());
    const removeEdge = subscribeAndroidEdgeNavigation?.(direction => {
      if (direction === 'forward') handleAndroidForward.current();
      else handleAndroidBack.current();
    });
    return () => {
      removeEdge?.();
      back.remove();
    };
  }, [active, subscribeAndroidEdgeNavigation]);

  if (!current || stale || !active) {
    return (
      <Screen>
        <NativeButton label={t('common.back')} onPress={close} variant="quiet" />
        <Text style={styles.error}>
          {switchFailed
            ? t('dapps.browser.switchFailed')
            : t(
                permissionStorageError === 'revoke'
                  ? 'dapps.browser.revokeFailed'
                  : permissionStorageError === 'grant'
                    ? 'dapps.permission.storageFailed'
                    : 'dapps.browser.unavailable',
              )}
        </Text>
      </Screen>
    );
  }

  const shownOrigin = page.origin || current.origin;
  const launchedCatalog =
    catalogEntry && readPublicDappNavigation(catalogEntry.websiteUrl)?.origin === shownOrigin
      ? catalogEntry
      : undefined;
  const siteTitle = page.title || launchedCatalog?.title;
  // Navigation lives in the menu; keep the verified origin visible beside its two controls.
  const chromeWidth = 2 * styles.header.paddingHorizontal + 2 * styles.headerControl.minWidth +
    styles.tools.gap + styles.header.gap;
  const identityMin = (launchedCatalog ? styles.appIcon.width + styles.identity.gap : 0) +
    150 * Math.max(1, window.fontScale);
  const stackHeader = (headerSize.width || window.width) < chromeWidth + identityMin;

  const panelEpoch = documentEpoch.current;
  const ownsPanel = () =>
    currentSession() &&
    permissionDocumentActive.current &&
    !originChanging.current &&
    documentEpoch.current === panelEpoch &&
    documentOrigin.current === shownOrigin;
  const networkAccounts = accountChoices?.filter(account => account.networkId === current.selection.networkId);
  const browserMenuOpen = showConnection && currentSession();
  const connectionOpen = browserMenuOpen && ownsPanel();
  const connected = ownsPanel() && current.session.isReadConnected();
  const networkName = current.selection.networkId === 'stellar-mainnet' || current.selection.networkId === 'stellar-testnet'
    ? t(`networkManage.name.${current.selection.networkId}`)
    : networkLabel(current.selection.networkId);
  const accountLabel = connected
    ? networkAccounts?.find(account => account.id === current.selection.accountId)?.label?.trim() ||
      t('accounts.defaultLabel')
    : t('accounts.defaultLabel');
  const menuIconStyles = { appIcon: styles.menuAppIcon, appArtwork: styles.menuAppArtwork, appInitials: styles.menuAppInitials };

  const menuRevision = menuLifetime.current.revision;
  const approvalRevision = signGeneration.current;
  const handoffOrigin = hasDocumentStarted.current && page.origin === shownOrigin &&
    readPublicDappNavigation(shownOrigin)?.origin === shownOrigin ? shownOrigin : undefined;
  const handoffBlocked = Boolean(pendingPermission || pendingNotification || pendingMessage || pendingSign ||
    pendingContract || signingNow);
  const ownsHandoff = () => Boolean(handoffOrigin && menuLifetime.current.open &&
    menuLifetime.current.revision === menuRevision && ownsPanel() && signGeneration.current === approvalRevision);
  const handoff = async (kind: 'copy' | 'external') => {
    const action = kind === 'copy' ? copyWebsite : openExternalOrigin;
    if (!action || !handoffOrigin || !ownsHandoff() || handoffInFlight.current || handoffBlocked ||
      permissionRequest.current || notificationRequest.current || messageReplyTarget.current ||
      transactionTarget.current || contractAbort.current || signing.current) return;
    handoffInFlight.current = true;
    setHandoffStatus(undefined);
    try {
      // Only the active, verified public origin crosses into the clipboard or system browser.
      await action(handoffOrigin);
      if (!ownsHandoff()) return;
      if (kind === 'copy') setHandoffStatus('copied');
      else dismissBrowserMenu();
    } catch {
      if (ownsHandoff()) setHandoffStatus(kind === 'copy' ? 'copy-failed' : 'open-failed');
    } finally {
      handoffInFlight.current = false;
    }
  };
  const disconnect = () => {
    if (!ownsPanel() || !current.session.isReadConnected()) return;
    const scope = {
      origin: shownOrigin,
      accountId: current.selection.accountId,
      networkId: current.selection.networkId,
    };
    // Retire document approvals before publishing the durable revoke event.
    // Keep the page mounted, but leave only the option to request fresh consent.
    locallyRevoking.current = true;
    curatedDocument.current = 'retired';
    // The page survives disconnect. Capture its one-shot reply before clearing
    // the review, but never report an in-flight asset submission as declined.
    const target = current.session.hasPendingMessage() ? messageReplyTarget.current : transactionTarget.current;
    const response = current.session.finishSign(
      signing.current && pendingSign?.asset
        ? { status: 'failed', error: 'submission-uncertain' }
        : { status: 'declined' },
    );
    current.session.disconnectAccess();
    retireDocumentRequests();
    dismissBrowserMenu();
    try {
      permissions.revoke(scope);
    } catch {
      retireInvalidNavigation();
      setPermissionStorageError('revoke');
      return;
    } finally {
      locallyRevoking.current = false;
    }
    permissionDocumentActive.current = current.session.isLive();
    if (target && response && currentSession() && documentEpoch.current === panelEpoch + 1 &&
        documentOrigin.current === shownOrigin && !originChanging.current &&
        (target.expiresAt === undefined || Date.now() < target.expiresAt)) {
      reply(response, target);
    }
    setConnectionRevision(revision => revision + 1);
  };
  const shareOrigin = async () => {
    if (!shareWebsite || !ownsPanel() || signing.current || contractAbort.current) return;
    setShareFailed(false);
    try {
      await shareWebsite(shownOrigin);
    } catch {
      if (ownsPanel()) setShareFailed(true);
    }
  };

  return (
    <Screen contentInset="none" scrollable={false} safeAreaBackgroundColor={chromeTheme.colors.surface}>
      <StatusBar barStyle={chromeTheme.statusBarContent === 'light' ? 'light-content' : 'dark-content'} />
      <View style={chromeStyles.root}>
        <AppThemeProvider theme={chromeTheme}>
          <View style={[chromeStyles.header, stackHeader && chromeStyles.headerStacked]} onLayout={({ nativeEvent: { layout } }) => {
            setHeaderSize(previous => previous.height === layout.height && previous.width === layout.width
              ? previous : { width: layout.width, height: layout.height });
          }}>
            <View style={[chromeStyles.identity, stackHeader && chromeStyles.identityStacked]}>
              {launchedCatalog ? <DappCatalogIcon entry={launchedCatalog} media={catalogMedia} styles={chromeStyles} /> : null}
              <View style={chromeStyles.identityText}>
                {launchedCatalog ? <Text numberOfLines={1} style={chromeStyles.title}>{launchedCatalog.title}</Text> : null}
                <ScrollView key={shownOrigin} style={[chromeStyles.originScroll, { maxHeight: Math.max(44, window.height / 3) }]}
                  keyboardShouldPersistTaps="handled">
                  <Text selectable style={chromeStyles.origin}>{shownOrigin}</Text>
                </ScrollView>
                {siteTitle && siteTitle !== shownOrigin && siteTitle !== launchedCatalog?.title ? (
                  <Text numberOfLines={1} style={chromeStyles.originSecondary}>{siteTitle}</Text>
                ) : null}
              </View>
            </View>
            <View style={[chromeStyles.tools, stackHeader && chromeStyles.toolsStacked]}>
              <ToolButton
                icon="ellipsis"
                networkDot={current.selection.networkId === 'stellar-testnet' ? 'testnet' : 'mainnet'}
                label={t('dapps.browser.connection')}
                onPress={() => {
                  setShowAccounts(false);
                  if (menuLifetime.current.open) {
                    dismissBrowserMenu();
                  } else if (currentSession()) {
                    menuLifetime.current = { open: true, revision: menuLifetime.current.revision + 1 };
                    setShowConnection(true);
                  }
                }}
                styles={chromeStyles}
              />
              <ToolButton icon="close" label={t('dapps.browser.close')} onPress={close} styles={chromeStyles} />
            </View>
          </View>
        </AppThemeProvider>
        {browserMenuOpen ? (
          <View style={[styles.menuOverlay, { top: headerSize.height }]} accessibilityViewIsModal>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={dismissBrowserMenu}
              style={styles.menuBackdrop}
            />
            <ScrollView style={styles.menu} contentContainerStyle={styles.menuContent}>
              <View style={styles.menuIdentity}>
                {launchedCatalog ? (
                  <DappCatalogIcon entry={launchedCatalog} media={catalogMedia} styles={menuIconStyles} />
                ) : (
                  <DappInitialsIcon title={shownOrigin.replace(/^https:\/\//, '')} styles={menuIconStyles} />
                )}
                <View style={styles.menuIdentityCopy}>
                  {launchedCatalog ? <Text numberOfLines={1} style={styles.menuName}>{launchedCatalog.title}</Text> : null}
                  <Text selectable style={styles.recoveryValue}>{shownOrigin}</Text>
                </View>
              </View>
              <View style={styles.menuNavigation}>
                <ToolButton
                  inMenu
                  disabled={!page.canGoBack}
                  icon="chevronLeft"
                  label={t('dapps.browser.back')}
                  onPress={() => navigateBrowser('goBack')}
                  styles={styles}
                />
                <ToolButton
                  inMenu
                  disabled={!page.canGoForward}
                  icon="chevronRight"
                  label={t('dapps.browser.forward')}
                  onPress={() => navigateBrowser('goForward')}
                  styles={styles}
                />
                <ToolButton
                  inMenu
                  icon="refresh"
                  label={t('dapps.browser.reload')}
                  onPress={() => navigateBrowser('reload')}
                  styles={styles}
                />
              </View>
              {connectionOpen ? (
                <>
                  <View style={styles.menuConnectionRow}>
                    <View style={[styles.networkDot, connected ? styles.mainnetDot : styles.disconnectedDot]} />
                    <Text style={styles.menuStatusText}>
                      {t(connected ? 'dapps.browser.connectedRead' : 'dapps.browser.disconnected')}
                    </Text>
                  </View>
                  <View style={styles.menuGroup}>
                    <BrowserMenuRow
                      icon="wallet"
                      label={t('dapps.browser.switchAccount')}
                      title={accountLabel}
                      identity={connected ? (
                        <AccountIdentity
                          address={current.selection.address}
                          name={accountLabel}
                          avatar={<AccountAvatar address={current.selection.address} active={false} size={compactAccountAvatarSize} />}
                          showAddress={false}
                        />
                      ) : undefined}
                      divider={!connected}
                      onPress={onSwitchAccount && networkAccounts?.some(account => account.id !== current.selection.accountId)
                        ? () => {
                            if (!ownsPanel() || signing.current || contractAbort.current) return;
                            dismissBrowserMenu();
                            setShowAccounts(true);
                          }
                        : undefined}
                      styles={styles}
                    />
                    {connected ? (
                      <View style={[styles.menuAccountAddress, styles.menuRowDivider]}>
                        <Text selectable style={styles.recoveryValue}>{current.selection.address}</Text>
                      </View>
                    ) : null}
                    <BrowserMenuRow
                      icon="globe"
                      label={t('dapps.browser.switchNetwork')}
                      title={networkName}
                      onPress={onSwitchNetwork ? () => {
                        if (!ownsPanel() || signing.current || contractAbort.current) return;
                        dismissBrowserMenu();
                        onSwitchNetwork(launchedCatalog ? { catalogId: launchedCatalog.id } : { origin: shownOrigin });
                      } : undefined}
                      styles={styles}
                    />
                  </View>
                  {launchedCatalog || copyWebsite || shareWebsite || openExternalOrigin ? (
                    <View style={styles.menuGroup}>
                      {launchedCatalog ? (
                        <BrowserMenuRow icon="info" label={t('dapps.browser.about')}
                          divider={Boolean(copyWebsite || shareWebsite || openExternalOrigin)}
                          onPress={() => {
                            if (!ownsPanel()) return;
                            dismissBrowserMenu();
                            setShowAbout(true);
                          }}
                          styles={styles} />
                      ) : null}
                      {copyWebsite ? (
                        <BrowserMenuRow icon="copy" label={t('dapps.browser.copyOrigin')}
                          disabled={!handoffOrigin || handoffBlocked} divider={Boolean(shareWebsite || openExternalOrigin)}
                          onPress={() => handoff('copy')} styles={styles} />
                      ) : null}
                      {shareWebsite ? (
                        <BrowserMenuRow icon="share" label={t('dapps.browser.shareOrigin')}
                          divider={Boolean(openExternalOrigin)} onPress={() => shareOrigin()} styles={styles} />
                      ) : null}
                      {openExternalOrigin ? (
                        <BrowserMenuRow icon="arrowUpRight" label={t('dapps.browser.openExternalOrigin')}
                          disabled={!handoffOrigin || handoffBlocked}
                          onPress={() => handoff('external')} styles={styles} />
                      ) : null}
                    </View>
                  ) : null}
                  {handoffStatus === 'copied' ? (
                    <Text accessibilityLiveRegion="polite" style={styles.recoveryValue}>{t('common.copied')}</Text>
                  ) : handoffStatus ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {t(handoffStatus === 'copy-failed' ? 'dapps.browser.copyFailed' : 'dapps.website.failed')}
                    </Text>
                  ) : null}
                  {shareFailed ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {t('dapps.browser.shareFailed')}
                    </Text>
                  ) : null}
                  {connected ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t('dapps.browser.disconnect')}
                      onPress={disconnect} style={styles.menuDisconnect}>
                      <Text style={styles.menuDisconnectLabel}>{t('dapps.browser.disconnect')}</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : null}
            </ScrollView>
          </View>
        ) : null}
        {showAbout && launchedCatalog && ownsPanel() ? (
          <DappDetailSheet
            entry={launchedCatalog}
            media={catalogMedia}
            styles={detailStyles}
            active={active}
            online={online}
            siteOrigin={shownOrigin}
            networkLabel={networkLabel(current.selection.networkId)}
            onClose={() => setShowAbout(false)}
            onShare={
              shareWebsite
                ? () => {
                    void shareOrigin();
                  }
                : undefined
            }
          />
        ) : null}
        {uncertainAssetHashes.length > 0 ? (
          <ScrollView style={styles.recovery} contentContainerStyle={styles.permission}>
            <Text accessibilityRole="alert" style={styles.heading}>
              {t('dapps.sign.assetUncertain')}
            </Text>
            <Text style={styles.recoveryValue}>
              {t('dapps.permission.network')}: {networkLabel(current.selection.networkId)}
            </Text>
            <Text style={styles.recoveryValue}>{t('dapps.sign.hash')}</Text>
            {uncertainAssetHashes.map(hash => (
              <Text key={hash} selectable style={styles.recoveryValue}>
                {hash}
              </Text>
            ))}
          </ScrollView>
        ) : null}
        {messageExpired ? <Text style={styles.error}>{t('dapps.signMessage.expired')}</Text> : null}
        {pendingNotification ? (
          <View style={styles.permission}>
            <Text style={styles.heading}>{t('dapps.notification.title')}</Text>
            <Text selectable style={styles.notice}>
              {pendingNotification.origin}
            </Text>
            <NativeButton
              label={t('dapps.notification.allow')}
              onPress={() => answerNotification(pendingNotification, true)}
            />
            <NativeButton
              label={t('common.cancel')}
              onPress={() => answerNotification(pendingNotification, false)}
              variant="quiet"
            />
          </View>
        ) : null}
        <View
          style={styles.browser}
          accessibilityElementsHidden={browserMenuOpen}
          importantForAccessibility={browserMenuOpen ? 'no-hide-descendants' : 'auto'}
        >
          <BrowserSurface
            ref={surface}
            url={current.url}
            nonce={current.token}
            onMessage={handleMessage}
            onReplyExpired={handleReplyExpired}
            onNavigation={onNavigation}
            onDocumentStart={onDocumentStart}
            onPageAppearance={(appearance, origin) => {
              if (currentSession() && hasDocumentStarted.current && !originChanging.current &&
                  origin === documentOrigin.current) {
                setPageAppearance(appearance);
              }
            }}
            onUnavailable={() => {
              const offerFallback = currentSession();
              retireInvalidNavigation();
              if (offerFallback) onTransportUnavailable?.();
            }}
            shouldLoad={shouldLoad}
          />
        </View>
        {showAccounts && ownsPanel() && onSwitchAccount && networkAccounts ? (
          <AccountPickerSheet
            accounts={networkAccounts}
            selectedAccountId={current.selection.accountId}
            isWatchOnlyAccount={isWatchOnlyAccount}
            onRequestClose={() => setShowAccounts(false)}
            onSelectAccount={async id => {
              if (id === current.selection.accountId) return;
              if (!ownsPanel() || signing.current || contractAbort.current) throw new Error('dapp-session-unavailable');
              retireInvalidNavigation();
              try {
                await onSwitchAccount(id, shownOrigin);
              } catch {
                setSwitchFailed(true);
              }
            }}
            visible
          />
        ) : null}
        {pendingPermission ? (
          <DappConnectSheet
            accountName={networkAccounts?.find(account => account.id === current.selection.accountId)?.label ||
              t('accounts.defaultLabel')}
            catalogEntry={pendingPermission.origin === shownOrigin ? launchedCatalog : undefined}
            catalogMedia={catalogMedia}
            address={current.selection.address}
            networkLabel={networkLabel(current.selection.networkId)}
            onAllowAlways={() => choosePermission(pendingPermission, 'always')}
            onAllowOnce={() => choosePermission(pendingPermission, 'once')}
            onReject={() => choosePermission(pendingPermission, 'reject')}
            origin={pendingPermission.origin}
            visible
          />
        ) : null}
        {pendingMessage ? (
          <DappSignSheet
            reviewRevision={pendingMessage.generation}
            key={pendingMessage.generation}
            message={pendingMessage.message}
            expiresAt={pendingMessage.target.expiresAt}
            onExpired={() => expireMessage(pendingMessage)}
            busy={signingNow}
            address={current.selection.address}
            network={networkLabel(current.selection.networkId)}
            origin={pendingMessage.origin}
            onConfirm={passphrase => {
              confirmMessage(pendingMessage, passphrase);
            }}
            failed={signError}
            onReject={() => {
              if (pendingMessage.generation === signGeneration.current) rejectSignature();
            }}
            passphraseRequired
            visible
          />
        ) : null}
        {pendingContract ? (
          <BottomSheet
            closeLabel={t('common.cancel')}
            onClose={() => {
              if (pendingContract.generation === signGeneration.current) rejectSignature();
            }}
            visible
          >
            <ScrollView contentContainerStyle={styles.permission}>
              <Text accessibilityRole="header" style={styles.heading}>
                {t('dapps.contract.title')}
              </Text>
              <Text selectable style={styles.recoveryValue}>
                {pendingContract.origin}
              </Text>
              <Text style={styles.recoveryValue}>
                {t('dapps.permission.network')}: {networkLabel(current.selection.networkId)}
              </Text>
              <Text selectable style={styles.recoveryValue}>
                {current.selection.address}
              </Text>
              <Text selectable style={styles.recoveryValue}>
                {pendingContract.contractId}
              </Text>
              <Text style={styles.notice}>{t('assets.contract.privacy')}</Text>
              <NativeButton
                label={t('dapps.contract.confirm')}
                disabled={signingNow}
                onPress={() => {
                  void confirmContract(pendingContract);
                }}
              />
              <NativeButton
                label={t('common.cancel')}
                variant="secondary"
                onPress={() => {
                  if (pendingContract.generation === signGeneration.current) rejectSignature();
                }}
              />
            </ScrollView>
          </BottomSheet>
        ) : null}
        {pendingSign ? (
          <DappSignSheet
            key={pendingSign.generation}
            startWithPassphrase={pendingSign.biometricPasswordFallback}
            reviewRevision={pendingSign.generation}
            {...(pendingSign.authorization
              ? { authorizationIntent: pendingSign.authorization.intent }
              : { intent: pendingSign.intent })}
            memoAcknowledged={
              pendingSign.acknowledgedMemoCheck !== undefined &&
              pendingSign.acknowledgedMemoCheck === pendingSign.intent?.memoCheck
            }
            onAcknowledgeMemo={() => acknowledgeMemo(pendingSign)}
            submitsAsset={pendingSign.asset !== undefined}
            network={networkLabel(current.selection.networkId)}
            expiresAt={pendingSign.reviewExpiresAt ?? pendingSign.target?.expiresAt}
            onExpired={() => {
              if (pendingSign.target) expireTransaction(pendingSign.target);
            }}
            busy={signingNow}
            onConfirm={passphrase => {
              confirmSignature(passphrase);
            }}
            failed={signError}
            onReject={() => {
              if (pendingSign.generation === signGeneration.current) rejectSignature();
            }}
            origin={pendingSign.origin}
            passphraseRequired={pendingSign.passphraseRequired}
            visible
          />
        ) : null}
      </View>
    </Screen>
  );
}

function BrowserMenuRow({
  icon, label, title = label, identity, divider, disabled, onPress, styles,
}: Readonly<{
  icon: AppIconName;
  label: string;
  title?: string;
  identity?: React.ReactNode;
  divider?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  styles: ReturnType<typeof createStyles>;
}>) {
  const rowStyle = [styles.menuRow, divider && styles.menuRowDivider, disabled && styles.toolDisabled];
  const content = (
    <>
      {identity ?? (
        <>
          <AppIcon name={icon} size={18} color={styles.menuGlyph.color} />
          <View style={styles.menuRowCopy}>
            <Text style={styles.menuRowTitle}>{title}</Text>
          </View>
        </>
      )}
      {onPress ? <AppIcon name="chevronRight" size={16} color={styles.menuGlyph.color} /> : null}
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, title !== label ? title : undefined].filter(Boolean).join(', ')}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [...rowStyle, pressed && !disabled && styles.headerControlFeedback]}
    >
      {content}
    </Pressable>
  ) : <View style={rowStyle}>{content}</View>;
}

function ToolButton({
  disabled,
  inMenu = false,
  networkDot,
  icon,
  label,
  onPress,
  styles,
}: Readonly<{
  disabled?: boolean;
  inMenu?: boolean;
  networkDot?: 'testnet' | 'mainnet';
  icon: AppIconName;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}>) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.headerControl, inMenu && styles.menuNavigationButton, networkDot && styles.networkTool, disabled && styles.toolDisabled,
        pressed && !disabled && styles.headerControlFeedback]}
    >
      {networkDot ? (
        <View style={[styles.headerNetworkDot, networkDot === 'testnet' ? styles.testnetDot : styles.mainnetDot]} />
      ) : null}
      <AppIcon name={icon} size={20} />
      {inMenu ? <Text style={styles.menuNavigationLabel}>{label}</Text> : null}
    </Pressable>
  );
}

function networkLabel(networkId: string): string {
  if (networkId === 'stellar-testnet') return 'Testnet';
  if (networkId === 'stellar-mainnet') return 'Mainnet';
  return networkId;
}
