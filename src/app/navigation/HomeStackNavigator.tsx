import { businessSheetGeometry } from '@ui/components/AppModal/styles';
import { SendReviewResumeContext } from './sendReviewResume';
import { useScopedCameraIngress, type CameraPermissionScope } from './cameraPermissionResume';
import { AddAccountCameraPermissionRoute } from './AddAccountCameraPermissionRoute';
import { MarketsScreen } from '@features/markets/MarketsScreen';
import { NetworkSwitchModal } from '@features/settings/NetworkSwitchModal';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, View } from 'react-native';
import { homeBalancesHidden, setHomeAddressesHidden } from '@capabilities/preferences/generalPreferences';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';

import { AppModal, Screen, StateView } from '@ui/components';
import { useAppTheme } from '@ui/theme';
import { useLocalization } from '../../locale';
import type { AccountRecord } from '@capabilities/account/types';
import type { PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import { isRequestPayerSupported, recheckRequestPayer, resolveRequestPayers } from '../../capabilities/request/requestPayers';
import { createRequestRouteFocusLifetime, resolveRequestIfCurrent } from './requestContinueRouting';
import { createRequestScanLifetime } from './requestScanLifetime';
import {
  captureAccountRouteSession,
  captureAccountSelectionSession,
  captureSwapCurrentSession,
  type SwapCurrentSelection,
} from './swapCurrentSession';
import { ContractAssetsPanel } from '@features/assets/ContractAssetsPanel';
import { AssetDetailsWithFavorites } from './AssetDetailsWithFavorites';
import { favoriteAssetKeysForAccount } from '@capabilities/preferences/assetFavorites';
import { HomeScreen } from '@features/home/HomeScreen';
import { ClaimableScreen } from '@features/claimable/ClaimableScreen';
import { AssetCategoryDialog, type HomeAssetCategory } from '@features/home/components/AssetCategoryDialog';
import {
  advanceHomeAssetCategory,
  isCurrentClaimableCategory,
  type HomeAssetCategorySelection,
} from './homeAssetCategorySession';
import { CLAIMABLE_TTL_MS, displayedClaimable } from '@capabilities/claimable/records';
import type { ClaimableState } from '@capabilities/claimable/createClaimableProduct';
import { SendFlowScreen, type SendPayerDraft } from '@features/send/SendFlowScreen';
import { ordinaryPayerAccounts } from '@features/send/sendProductFlow';
import { RequestFlowScreen } from '@features/request/RequestFlowScreen';
import { ReceiveSheet } from '@features/request/ReceiveSheet';
import { requestAvailableForAccount } from '@features/request/requestProductFlow';
import { ManageAssetsScreen } from '@features/trustlines/ManageAssetsScreen';
import type { StellarPaymentAsset } from '../../capabilities/stellar/types';
import { ActionsSwapEntry } from '@features/swap/ActionsSwapEntry';
import { SwapPreviewScreen, SwapUnavailableScreen } from '@features/swap/SwapPreviewScreen';
import { ReactNativeRequestQrScannerView } from '@platform/system/RequestQrScannerView';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';
import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';
import { sharePublicText } from '@platform/system/requestOutput';

import type { AppServices } from '../createAppServices';
import { resolveVisibleAccount } from './accountSelection';
import type { HomeStackParamList, MainTabParamList } from './navigationTypes';

const Stack = createNativeStackNavigator<HomeStackParamList>();
const sendRecipientScanner = { ScannerView: ReactNativeRequestQrScannerView, ingress: reactNativeRequestIngress };

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  selectedAccountId: string;
  selectableAccounts: readonly AccountRecord[];
  pendingDraft?: PendingMnemonicDraft;
  deferredBackupAccountIds?: readonly string[];
  swapEnabled: boolean;
  onBalanceReload?: () => void;
  services: AppServices;
  onAccountsChanged: () => void;
  onCreatedAccountReady: (accountId: string) => void | Promise<void>;
  onSelectAccount: (accountId: string) => void | Promise<void>;
  getCurrentSwapSelection: () => SwapCurrentSelection | undefined;
  subscribeToSwapSelection: (listener: () => void) => () => void;
}>;

export function HomeStackNavigator({
  accounts,
  selectedAccountId,
  selectableAccounts,
  pendingDraft,
  deferredBackupAccountIds,
  swapEnabled,
  onBalanceReload,
  services,
  onAccountsChanged,
  onCreatedAccountReady,
  onSelectAccount,
  getCurrentSwapSelection,
  subscribeToSwapSelection,
}: Props) {
  const theme = useAppTheme();
  const [networkSwitchVisible, setNetworkSwitchVisible] = useState(false);
  const closeNetworkSwitch = useCallback(() => setNetworkSwitchVisible(false), []);
  const selectedAccount = resolveVisibleAccount(accounts, selectedAccountId);
  const pendingCandidate = pendingDraft
    ? services.onboarding.repository.getAccount(pendingDraft.accountId)
    : undefined;
  const pendingBackupAccount = pendingCandidate && !pendingCandidate.hidden &&
    pendingCandidate.networkId === selectedAccount.networkId && pendingCandidate.address === pendingDraft?.signerPublicKey
    ? pendingCandidate
    : undefined;
  const canSign = !services.onboarding.repository.isWatchOnly(selectedAccount.id);
  const readOrderFavoriteAssetKeys = useCallback(
    () => favoriteAssetKeysForAccount(
      services.generalPreferences?.getSnapshot().accountFavoriteAssetKeys, selectedAccount.id, selectedAccount.networkId,
    ),
    [services.generalPreferences, selectedAccount.id, selectedAccount.networkId],
  );
  const canReceive =
    requestAvailableForAccount(selectedAccount, services.request.network.id) &&
    services.request.gateway.isClassicAccountAddress(selectedAccount.address);
  const marketSelectionRevision = useSyncExternalStore(
    subscribeToSwapSelection,
    () => getCurrentSwapSelection()?.selectionRevision ?? 0,
    () => 0,
  );
  const captureMarketSession = (isCurrentFocusEpoch: () => boolean) =>
    services.markets
      ? captureSwapCurrentSession({
          account: selectedAccount,
          network: services.markets.network,
          getCurrentSelection: getCurrentSwapSelection,
          isCurrentFocusEpoch,
        })
      : () => false;

  const captureContractSession = (isCurrentFocusEpoch: () => boolean) =>
    services.contractAssets
      ? captureAccountSelectionSession({
          account: selectedAccount,
          network: services.contractAssets.network,
          getCurrentSelection: getCurrentSwapSelection,
          isCurrentFocusEpoch,
        })
      : () => false;

  // Async Continue callbacks must read the latest account selection, not their render's captured value.
  const selectionRef = useRef({ selectedAccountId, accounts });
  selectionRef.current = { selectedAccountId, accounts };
  const readRuntime = useSyncExternalStore(
    services.ledgerReadRuntime.subscribe,
    services.ledgerReadRuntime.getSnapshot,
    services.ledgerReadRuntime.getSnapshot,
  );
  const invalidationRevision = useSyncExternalStore(
    services.ledgerReadInvalidation.subscribe,
    () => services.ledgerReadInvalidation.getRevision(selectedAccount.networkId, selectedAccount.id),
    () => 0,
  );

  return (
    <Stack.Navigator initialRouteName="home" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="home">
        {({ navigation }) => (
          <>
            <HomeWithAssetSheets
              contacts={services.contacts}
              xlmQuotes={services.xlmQuotes}
              generalPreferences={services.generalPreferences}
              key={JSON.stringify([selectedAccount.id, selectedAccount.networkId])}
              navigation={navigation}
              trustline={services.trustline}
              captureTrustlineSession={isCurrentFocusEpoch => captureAccountRouteSession({
                account: selectedAccount,
                network: services.trustline.network,
                getCurrentSelection: getCurrentSwapSelection,
                isCurrentFocusEpoch: () => navigation.isFocused() && isCurrentFocusEpoch(),
              })}
              catalog={services.assetCatalog}
              contractAssets={services.contractAssets}
              captureContractSession={captureContractSession}
              markets={services.markets}
              marketSelectionRevision={marketSelectionRevision}
              captureMarketSession={captureMarketSession}
              claimables={services.claimables}
              claimableTransaction={services.claimableTransaction}
              isSelectedAccount={() => {
                const latest = selectionRef.current;
                return (
                  latest.selectedAccountId === selectedAccount.id &&
                  latest.accounts.some(
                    candidate =>
                      candidate.id === selectedAccount.id &&
                      candidate.networkId === selectedAccount.networkId &&
                      !candidate.hidden,
                  )
                );
              }}
              onRecover={() => services.transactionRecovery.reconcile('manual-refresh')}
              developerMode={services.networkSettings?.getSnapshot().preferences.developerMode ?? false}
              foreground={readRuntime.foreground}
              account={selectedAccount}
              selectableAccounts={selectableAccounts}
              pendingBackupAccount={pendingBackupAccount}
              deferredBackupAccountIds={deferredBackupAccountIds}
              isWatchOnlyAccount={accountId => services.onboarding.repository.isWatchOnly(accountId)}
              balanceDependencies={services.balance}
              friendbotDependencies={services.friendbot}
              canSign={canSign}
              onSelectAccount={accountId => {
                if (!navigation.isFocused() || !services.ledgerReadRuntime.getSnapshot().foreground)
                  throw new Error('account-not-selectable');
                return onSelectAccount(accountId);
              }}
              onSwitchNetwork={services.networkSettings ? () => setNetworkSwitchVisible(true) : undefined}
              onAddAccount={() => navigation.navigate('add-account')}
              onOrders={
                services.markets && selectedAccount.identityKind === 'classic'
                  ? () => navigation.navigate('orders', { accountId: selectedAccount.id })
                  : undefined
              }
              onSend={() => navigation.navigate('send-form', { accountId: selectedAccount.id })}
              onSwap={swapEnabled ? () => navigation.navigate('swap', { accountId: selectedAccount.id }) : undefined}
              receive={
                canReceive
                  ? {
                      request: services.request,
                      copyPublicText: services.copyPublicText,
                      shareAddress: async () => {
                        await sharePublicText(selectedAccount.address);
                      },
                      captureSession: () =>
                        captureAccountSelectionSession({
                          account: selectedAccount,
                          network: services.request.network,
                          getCurrentSelection: getCurrentSwapSelection,
                          isCurrentFocusEpoch: () =>
                            navigation.isFocused() && services.ledgerReadRuntime.getSnapshot().foreground,
                        }),
                    }
                  : undefined
              }
              onManualRefresh={async () => {
                const node = services.nodeReadSession;
                if (node && node.getSnapshot().phase !== 'healthy') {
                  node.retry();
                  return;
                }
                await services.transactionRecovery.reconcile('manual-refresh');
              }}
              onBalanceReload={onBalanceReload}
              invalidationRevision={invalidationRevision}
            />
            {networkSwitchVisible && services.networkSettings ? (
              <NetworkSwitchModal
                settings={services.networkSettings}
                monitor={services.nodeReadSession}
                onClose={closeNetworkSwitch}
                mode="home"
              />
            ) : null}
          </>
        )}
      </Stack.Screen>
      <Stack.Screen
        name="asset-details"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [businessSheetGeometry.detent],
          sheetGrabberVisible: true,
          sheetCornerRadius: theme.radii.lg,
          contentStyle: { backgroundColor: theme.colors.surface },
        }}
      >
        {({ navigation, route }) => {
          const account = accounts.find(candidate => candidate.id === route.params.accountId && !candidate.hidden);
          const current =
            !!account && account.id === selectedAccount.id && account.networkId === route.params.networkId;
          return (
            <AssetDetailsRoute
              foreground={readRuntime.foreground}
              current={current}
              onDiscard={() => navigation.popToTop()}
            >
              {account && current ? (
                <AssetDetailsWithFavorites
                  key={JSON.stringify([account.id, account.networkId, route.params.asset])}
                  preferences={services.generalPreferences}
                  isCurrent={() => navigation.isFocused() && selectionRef.current.selectedAccountId === account.id &&
                    services.ledgerReadRuntime.getSnapshot().foreground}
                  account={account}
                  asset={route.params.asset}
                  balanceDependencies={services.balance}
                  active={readRuntime.foreground}
                  invalidationRevision={invalidationRevision}
                  canSign={canSign}
                  copyPublicText={services.copyPublicText}
                  onClose={() => navigation.goBack()}
                  onSend={asset => {
                    if (!readRuntime.foreground || !current || !canSign) return;
                    navigation.replace('send-form', { accountId: account.id, initialAsset: asset });
                  }}
                  onRemove={asset => {
                    if (!readRuntime.foreground || !current || !canSign) return;
                    navigation.replace('manage-assets', {
                      accountId: account.id,
                      requestedAction: { action: 'remove', code: asset.code, issuer: asset.issuer },
                    });
                  }}
                />
              ) : null}
            </AssetDetailsRoute>
          );
        }}
      </Stack.Screen>
      <Stack.Screen name="add-account" options={{ gestureEnabled: false }}>
        {({ navigation, route }) => (
          <AddAccountCameraPermissionRoute
            dependencies={services.onboarding}
            cameraOrigin="home-watch-only"
            initialWatchOnly={route.params?.resumeWatchOnly === true}
            initialImportMode={route.params?.resumeImportMode}
            scanner={{
              ScannerView: ReactNativeRequestQrScannerView,
              ingress: reactNativeRequestIngress,
              isClassicAccountAddress: value => services.request.gateway.isClassicAccountAddress(value),
            }}
            onAccountPersisted={onAccountsChanged}
            onCreatedAccountReady={async accountId => {
              await onCreatedAccountReady(accountId);
              navigation.popToTop();
            }}
            onWatchOnlyComplete={() => {
              onAccountsChanged();
              navigation.popToTop();
            }}
            onCancel={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="send-form">
        {({ navigation, route }) => {
          const account = route.params.requestIntent
            ? accounts.find(candidate => candidate.id === route.params.accountId && candidate.address === route.params.requestPayerAddress && !candidate.hidden &&
                candidate.identityKind === 'classic' && candidate.networkId === services.send.network.id)
            : resolveVisibleAccount(accounts, route.params.accountId);
          if (!account) return <AssetAccountUnavailable onBack={() => navigation.popToTop()} />;
          if (
            route.params.initialAsset &&
            (account.id !== route.params.accountId || account.id !== selectedAccount.id)
          ) {
            return <AssetAccountUnavailable onBack={() => navigation.popToTop()} />;
          }
          return (
            <SendRoute
              foreground={readRuntime.foreground}
              isForeground={() => services.ledgerReadRuntime.getSnapshot().foreground}
              getCurrentSelection={getCurrentSwapSelection}
              copyPublicText={services.copyPublicText}
              openExternalUrl={services.externalUrl.open}
              account={account}
              key={JSON.stringify([account.id, account.address, account.networkId, marketSelectionRevision])}
              contacts={services.contacts}
              scanner={sendRecipientScanner}
              destinationAccounts={accounts}
              dependencies={services.send}
              requestIntent={route.params.requestIntent}
              initialAsset={route.params.initialAsset}
              resumeReview={route.params.resumeReview}
              resumeRecipient={route.params.resumeRecipient}
              selectedAccountId={selectedAccount.id}
              onDone={() => navigation.popToTop()}
            />
          );
        }}
      </Stack.Screen>
      <Stack.Screen name="orders">
        {({ navigation, route }) => {
          if (
            !services.markets ||
            selectedAccount.id !== route.params.accountId ||
            selectedAccount.networkId !== services.markets.networkId
          )
            return <AssetAccountUnavailable onBack={() => navigation.popToTop()} />;
          return (
            <MarketsScreen
              key={JSON.stringify([selectedAccount.id, selectedAccount.networkId])}
              account={selectedAccount}
              contacts={services.contacts}
              product={services.markets}
              selectionRevision={marketSelectionRevision}
              captureSession={captureMarketSession}
              kind="orders"
              readFavoriteAssetKeys={readOrderFavoriteAssetKeys}
              copyPublicText={services.copyPublicText}
              active={readRuntime.foreground}
              canSign={canSign}
              invalidationRevision={invalidationRevision}
              onBack={() => navigation.goBack()}
              onRecover={() => services.transactionRecovery.reconcile('manual-refresh')}
              isCurrentAccount={() =>
                navigation.isFocused() && selectionRef.current.selectedAccountId === route.params.accountId
              }
            />
          );
        }}
      </Stack.Screen>
      <Stack.Screen name="swap">
        {({ navigation, route }) => (
          <SwapPreviewRoute
            foreground={readRuntime.foreground}
            selectSource={route.params.selectSource === true}
            account={accounts.find(
              candidate =>
                candidate.id === route.params.accountId &&
                candidate.networkId === services.swapPreview.network.id &&
                !candidate.hidden,
            )}
            services={services}
            getCurrentSelection={getCurrentSwapSelection}
            subscribeToSelection={subscribeToSwapSelection}
            navigation={navigation}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="request">
        {({ navigation, route }) => {
          const account = accounts.find(candidate => candidate.id === route.params.accountId && !candidate.hidden);
          if (!account || account.networkId !== services.request.network.id || account.id !== selectedAccountId) {
            return <AssetAccountUnavailable onBack={() => navigation.popToTop()} />;
          }
          return <RequestRoute
            key={JSON.stringify([account.id, account.networkId, route.params.initialScan, route.params.initialPaste])}
            account={account}
            activeAccountId={selectedAccountId}
            services={services}
            navigation={navigation}
            initialScan={route.params.initialScan === true}
            initialPaste={route.params.initialPaste === true}
            resumeScanPermission={route.params.resumeScanPermission}
            getCurrentScanSelection={getCurrentSwapSelection}
            onScannedWebsite={url => {
              if (!navigation.isFocused() || selectionRef.current.selectedAccountId !== route.params.accountId) return;
              const tabs = navigation.getParent() as BottomTabNavigationProp<MainTabParamList> | undefined;
              navigation.popToTop();
              tabs?.navigate('dapps', {
                screen: 'dapps',
                params: { scannedUrl: url },
              });
            }}
          />;
        }}
      </Stack.Screen>
      <Stack.Screen name="manage-assets">
        {({ navigation, route }) => {
          const account = accounts.find(candidate => candidate.id === route.params.accountId && !candidate.hidden);
          if (
            !account ||
            account.networkId !== services.trustline.network.id ||
            (route.params.requestedAction && account.id !== selectedAccount.id)
          ) {
            return <AssetAccountUnavailable onBack={() => navigation.popToTop()} />;
          }
          return (
            <ManageAssetsScreen
              account={account}
              contacts={services.contacts}
              key={JSON.stringify([account.id, account.networkId])}
              dependencies={services.trustline}
              balanceDependencies={services.balance}
              catalog={services.assetCatalog}
              foreground={readRuntime.foreground}
              selectionRevision={marketSelectionRevision}
              captureSession={isCurrentFocusEpoch =>
                captureAccountRouteSession({
                  account,
                  network: services.trustline.network,
                  getCurrentSelection: getCurrentSwapSelection,
                  isCurrentFocusEpoch: () => navigation.isFocused() && isCurrentFocusEpoch(),
                })
              }
              invalidationRevision={invalidationRevision}
              requestedAdd={route.params.requestedAction}
              onReviewDismiss={() => navigation.goBack()}
              onDone={() => navigation.popToTop()}
            />
          );
        }}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

type SwapPreviewRouteProps = Readonly<{
  foreground: boolean;
  selectSource?: boolean;
  account: AccountRecord | undefined;
  services: AppServices;
  getCurrentSelection: () => SwapCurrentSelection | undefined;
  subscribeToSelection: (listener: () => void) => () => void;
  navigation: NativeStackNavigationProp<HomeStackParamList, 'swap'>;
}>;

function SwapPreviewRoute({
  foreground,
  selectSource,
  account,
  services,
  getCurrentSelection,
  subscribeToSelection,
  navigation,
}: SwapPreviewRouteProps) {
  const focusLifetimeRef = useRef<ReturnType<typeof createRequestRouteFocusLifetime> | undefined>(undefined);
  if (focusLifetimeRef.current === undefined) {
    focusLifetimeRef.current = createRequestRouteFocusLifetime();
  }
  const focusLifetime = focusLifetimeRef.current;
  const [focusReady, setFocusReady] = useState(false);
  useFocusEffect(
    useCallback(() => {
      focusLifetime.focus();
      setFocusReady(true);
      return () => {
        focusLifetime.blur();
        setFocusReady(false);
      };
    }, [focusLifetime]),
  );
  const active = useIsFocused();
  const selectionRevision = useSyncExternalStore(
    subscribeToSelection,
    () => getCurrentSelection()?.selectionRevision ?? 0,
    () => 0,
  );
  const actualSelectedAccountId = getCurrentSelection()?.selectedAccountId ?? '';
  const captureSession = useCallback(() => {
    const currentFocus = focusLifetime.capture();
    if (!account) return () => false;
    return captureSwapCurrentSession({
      account,
      network: services.swapPreview.network,
      getCurrentSelection,
      isCurrentFocusEpoch: () => currentFocus() && navigation.isFocused(),
    });
  }, [account, focusLifetime, getCurrentSelection, navigation, services.swapPreview.network]);
  // The child must mount only AFTER the route's focus epoch is established.
  // Passive effect ordering alone cannot guarantee that its initial balance
  // request captures a valid focus epoch.
  const readFavoriteAssetKeys = useCallback(
    () => favoriteAssetKeysForAccount(
      services.generalPreferences?.getSnapshot().accountFavoriteAssetKeys, account?.id, services.swapPreview.network.id,
    ),
    [services.generalPreferences, account?.id, services.swapPreview.network.id],
  );
  if (!active || !focusReady) return null;
  if (!account) return <SwapUnavailableScreen onDone={() => navigation.goBack()} />;
  const preview = (initialSourceAsset?: StellarPaymentAsset, historyOnly = false) => (
    <SwapPreviewScreen
      key={String(selectionRevision)}
      account={account}
      initialSourceAsset={initialSourceAsset}
      contacts={services.contacts}
      readFavoriteAssetKeys={readFavoriteAssetKeys}
      historyOnly={historyOnly}
      historyReads={services.history}
      active={active}
      foreground={foreground}
      selectedAccountId={actualSelectedAccountId}
      dependencies={services.swapPreview}
      execution={services.swapExecution}
      copyPublicText={services.copyPublicText}
      openExternalUrl={services.externalUrl.open}
      captureSession={captureSession}
      onDone={() => navigation.popToTop()}
    />
  );
  if (!selectSource) return preview();
  if (services.onboarding.repository.isWatchOnly(account.id))
    return <SwapUnavailableScreen onDone={() => navigation.popToTop()} />;
  return (
    <ActionsSwapEntry
      key={JSON.stringify([
        selectionRevision,
        account.id,
        account.address,
        account.networkId,
        services.swapPreview.network.networkPassphrase,
      ])}
      account={account}
      dependencies={services.swapPreview}
      captureSession={captureSession}
      foreground={foreground}
      onBack={() => navigation.popToTop()}
      renderRecovery={() => preview(undefined, true)}
    >
      {preview}
    </ActionsSwapEntry>
  );
}

type RequestRouteProps = Readonly<{
  account: AccountRecord;
  activeAccountId: string;
  services: AppServices;
  navigation: NativeStackNavigationProp<HomeStackParamList, 'request'>;
  initialScan?: boolean;
  initialPaste?: boolean;
  resumeScanPermission?: RequestCameraPermissionState;
  onScannedWebsite?: (url: string) => void;
  getCurrentScanSelection: () => SwapCurrentSelection | undefined;
}>;

function RequestRoute({
  account,
  activeAccountId,
  services,
  navigation,
  initialScan,
  initialPaste,
  resumeScanPermission,
  onScannedWebsite,
  getCurrentScanSelection,
}: RequestRouteProps) {
  const focusLifetimeRef = useRef<ReturnType<typeof createRequestRouteFocusLifetime> | undefined>(undefined);
  if (focusLifetimeRef.current === undefined) {
    focusLifetimeRef.current = createRequestRouteFocusLifetime();
  }
  const focusLifetime = focusLifetimeRef.current;

  const focused = useIsFocused();
  const foreground = useSyncExternalStore(
    services.ledgerReadRuntime.subscribe,
    () => services.ledgerReadRuntime.getSnapshot().foreground,
    () => false,
  );
  const scanLifetimeRef = useRef<ReturnType<typeof createRequestScanLifetime> | undefined>(undefined);
  const [focusReady, setFocusReady] = useState(false);

  useFocusEffect(
    useCallback(() => {
      focusLifetime.focus();
      const scanLifetime = createRequestScanLifetime(services.ledgerReadRuntime, retire => {
        const subscription = AppState.addEventListener('change', state => {
          // System permission dialogs may make iOS inactive without backgrounding the scanner.
          if (state === 'background') retire();
        });
        return () => subscription.remove();
      });
      scanLifetimeRef.current = scanLifetime;
      setFocusReady(true);
      return () => {
        focusLifetime.blur();
        scanLifetime.close();
      };
    }, [focusLifetime, services.ledgerReadRuntime]),
  );
  const captureScanSession = useCallback(
    (source: 'camera' | 'photo' | 'paste') => {
      const currentFocus = focusLifetime.capture();
      const isCurrentRoute = captureAccountSelectionSession({
        account,
        network: services.request.network,
        getCurrentSelection: getCurrentScanSelection,
        isCurrentFocusEpoch: () => currentFocus() && navigation.isFocused(),
      });
      return scanLifetimeRef.current?.capture(source, isCurrentRoute) ?? (() => false);
    },
    [account, focusLifetime, getCurrentScanSelection, navigation, services.request.network],
  );

  const scope = useMemo((): CameraPermissionScope | undefined => initialScan ? {
    kind: 'request-scan', accountId: account.id, accountAddress: account.address, networkId: account.networkId,
    selectedAccountId: activeAccountId,
  } : undefined, [initialScan, account.id, account.address, account.networkId, activeAccountId]);
  const ingress = useScopedCameraIngress(services.request.ingress, scope);
  const dependencies = useMemo(() => ingress === undefined || ingress === services.request.ingress
    ? services.request : { ...services.request, ingress }, [services.request, ingress]);

  // Establish the route epoch before the child's initial camera effect runs.
  if (!focusReady) return null;

  return (
    <RequestFlowScreen
      account={account}
      activeAccountId={activeAccountId}
      initialScan={initialScan}
      initialPaste={initialPaste}
      resumeScanPermission={resumeScanPermission}
      foreground={foreground && focused}
      captureScanSession={captureScanSession}
      onScannedWebsite={(url, isCurrent) => {
        scanLifetimeRef.current?.deliverWhenForeground(isCurrent, () => onScannedWebsite?.(url));
      }}
      dependencies={dependencies}
      xlmQuotes={services.xlmQuotes}
      onDone={() => navigation.popToTop()}
      onContinueSend={async (intent, isCurrent, payer) => {
        const isCurrentRoute = captureScanSession('paste');
        const current = () => isCurrent() && isCurrentRoute();
        if (!current()) return;
        if (!payer) {
          return resolveRequestPayers(
            services.send,
            intent,
            services.send.repository.listAccounts(),
            id => isRequestPayerSupported(services.send.repository, id),
            current,
          );
        }

        const selected = await resolveRequestIfCurrent({
          isCurrentAttempt: isCurrent,
          isCurrentRoute,
          read: () => recheckRequestPayer(services.send, intent, payer, current),
          onCurrentResult: result => {
            if (result?.kind !== 'ready') return;
            navigation.navigate('send-form', {
              accountId: result.account.id,
              requestPayerAddress: result.account.address,
              requestIntent: intent,
            });
          },
        });
        if (selected?.kind === 'blocked') return selected;
      }}
      ScannerView={ReactNativeRequestQrScannerView}
    />
  );
}

const subscribeWithoutPreferences = () => () => {};

function HomeWithAssetSheets({
  contacts,
  foreground,
  generalPreferences,
  navigation,
  catalog,
  trustline,
  captureTrustlineSession,
  contractAssets,
  captureContractSession,
  claimables,
  markets,
  marketSelectionRevision,
  captureMarketSession,
  claimableTransaction,
  isSelectedAccount,
  onRecover,
  onOrders,
  developerMode,
  receive,
  ...props
}: Omit<React.ComponentProps<typeof HomeScreen>, 'active' | 'onManageAssets' | 'onOpenAsset' | 'onReceive' | 'favoriteAssetKeys'> & {
  foreground: boolean;
  generalPreferences?: AppServices['generalPreferences'];
  contacts?: AppServices['contacts'];
  navigation: NativeStackNavigationProp<HomeStackParamList, 'home'>;
  trustline: AppServices['trustline'];
  captureTrustlineSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  catalog: AppServices['assetCatalog'];
  contractAssets?: AppServices['contractAssets'];
  captureContractSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  markets?: AppServices['markets'];
  marketSelectionRevision: number;
  captureMarketSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  claimables: AppServices['claimables'];
  claimableTransaction: AppServices['claimableTransaction'];
  isSelectedAccount: () => boolean;
  onRecover: () => Promise<unknown>;
  onOrders?: () => void;
  developerMode: boolean;
  receive?: Readonly<{
    request: AppServices['request'];
    copyPublicText: AppServices['copyPublicText'];
    shareAddress: () => Promise<void>;
    captureSession: () => () => boolean;
  }>;
}) {
  const focused = useIsFocused();
  const active = focused && foreground;
  const { t, displayPreferences } = useLocalization();
  const discreet = useSyncExternalStore(
    generalPreferences?.subscribe ?? subscribeWithoutPreferences,
    () => (generalPreferences?.getSnapshot() ?? displayPreferences)?.discreetHome === true,
  );
  const onToggleAddresses = generalPreferences ? () => {
    if (!active || !navigation.isFocused() || !isSelectedAccount()) return;
    try {
      setHomeAddressesHidden(generalPreferences, generalPreferences.getSnapshot().discreetHome !== true);
    } catch {
      setSheet({ kind: 'preference-error' });
    }
  } : undefined;
  const hideBalances = useSyncExternalStore(
    generalPreferences?.subscribe ?? subscribeWithoutPreferences,
    () => homeBalancesHidden(generalPreferences?.getSnapshot() ?? displayPreferences),
  );
  const onToggleBalances = generalPreferences ? () => {
    if (!active || !navigation.isFocused() || !isSelectedAccount()) return;
    const current = generalPreferences.getSnapshot();
    try {
      generalPreferences.update({ hideHomeBalances: !homeBalancesHidden(current) });
    } catch {
      // Preferences publish only after saving; leave privacy unchanged on failure.
      setSheet({ kind: 'preference-error' });
    }
  } : undefined;
  const favoriteAssetKeys = useSyncExternalStore(
    generalPreferences?.subscribe ?? subscribeWithoutPreferences,
    () => favoriteAssetKeysForAccount(
      generalPreferences?.getSnapshot().accountFavoriteAssetKeys, props.account.id, props.account.networkId,
    ),
  );
  const [categorySelection, setCategorySelection] = useState<HomeAssetCategorySelection>({
    value: 'tokens',
    epoch: 0,
  });
  const categoryRef = useRef(categorySelection);
  const assetCategory = categorySelection.value;
  const renderedCategoryEpoch = categorySelection.epoch;
  const contractFocusEpoch = useRef(0);
  useFocusEffect(
    useCallback(
      () => () => {
        contractFocusEpoch.current += 1;
      },
      [],
    ),
  );
  const renderedContractFocusEpoch = contractFocusEpoch.current;
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  const categoryPickerOpen = useRef(false);
  const closeCategoryPicker = () => {
    categoryPickerOpen.current = false;
    setCategoryPickerVisible(false);
  };
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [claimableState, setClaimableState] = useState<ClaimableState>();
  const canReadClaimable =
    props.account.identityKind === 'classic' &&
    props.account.networkId === claimables.networkId &&
    !props.account.hidden;
  const cachedClaimable = canReadClaimable ? claimables.readCached(props.account) : undefined;
  const state = claimableState ?? cachedClaimable;
  const showClaimable =
    canReadClaimable && (developerMode || !!state?.snapshot.records.length || state?.snapshot.everSeen === true);
  const isCurrentClaimable = useCallback(
    () =>
      isCurrentClaimableCategory(categoryRef.current, renderedCategoryEpoch) &&
      navigation.isFocused() &&
      isSelectedAccount(),
    [isSelectedAccount, navigation, renderedCategoryEpoch],
  );
  useEffect(() => {
    if (!active || !canReadClaimable) return;
    let retained = true;
    setClaimableState(current => (current ? { ...current, stale: true } : current));
    void claimables
      .refresh(props.account)
      .then(value => {
        if (retained) setClaimableState(value);
      })
      .catch(() => undefined);
    return () => {
      retained = false;
    };
  }, [active, canReadClaimable, claimables, props.account, props.invalidationRevision]);
  const onSnapshotUpdated = useCallback((snapshot: ClaimableState) => setClaimableState(snapshot), []);
  const chooseCategory = (next: HomeAssetCategory) => {
    if (next === 'pools' && (!markets || props.account.identityKind !== 'classic')) return;
    if (next === 'claimable' && !showClaimable) return;
    if (next === 'contracts' && (!contractAssets || props.account.identityKind !== 'classic')) return;
    // Advance the non-revivable session epoch synchronously. A fast
    // Claimable -> Assets -> Claimable sequence must never revive an
    // authorization launched by the first Claimable selection.
    const selection = advanceHomeAssetCategory(categoryRef.current, next);
    categoryRef.current = selection;
    setCategorySelection(selection);
    closeCategoryPicker();
    setSheet(undefined);
  };
  const safeClaimableNowCount =
    state &&
    !state.stale &&
    Date.now() >= state.snapshot.savedAt &&
    Date.now() - state.snapshot.savedAt < CLAIMABLE_TTL_MS
      ? state.snapshot.records.filter(record => {
          const shown = displayedClaimable(record, Math.floor(Date.now() / 1000), {
            userSpam: claimables.userSpam(props.account, record.id),
          });
          return shown.risk === 'SAFE' && shown.availability === 'claimable';
        }).length
      : 0;
  const [sheet, setSheet] = useState<{ kind: 'add' } | { kind: 'receive'; isCurrent: () => boolean } | { kind: 'preference-error' }>();
  useFocusEffect(useCallback(() => () => setSheet(undefined), []));
  useEffect(() => {
    if (!active) setSheet(current => (current?.kind === 'receive' || current?.kind === 'preference-error' ? undefined : current));
  }, [active]);
  return (
    <>
      <HomeScreen
        {...props}
        favoriteAssetKeys={favoriteAssetKeys}
        active={active}
        discreet={discreet}
        hideBalances={hideBalances}
        onToggleBalances={onToggleBalances}
        onToggleAddresses={onToggleAddresses}
        assetCategory={assetCategory}
        claimableNowCount={safeClaimableNowCount}
        onOpenAssetCategory={() => { categoryPickerOpen.current = true; setCategoryPickerVisible(true); }}
        onShowClaimable={showClaimable ? () => chooseCategory('claimable') : undefined}
        onClaimablePullRefresh={() => setRefreshSignal(value => value + 1)}
        contractsContent={
          assetCategory === 'contracts' && contractAssets && props.account.identityKind === 'classic' ? (
            <ContractAssetsPanel
              account={props.account}
              product={contractAssets}
              active={active}
              discreet={discreet}
              hideBalances={hideBalances}
              isCurrent={captureContractSession(
                () =>
                  active &&
                  contractFocusEpoch.current === renderedContractFocusEpoch &&
                  categoryRef.current.value === 'contracts' &&
                  categoryRef.current.epoch === renderedCategoryEpoch &&
                  navigation.isFocused() &&
                  isSelectedAccount(),
              )}
            />
          ) : undefined
        }
        poolsContent={
          assetCategory === 'pools' && markets ? (
            <MarketsScreen
              account={props.account}
              contacts={contacts}
              product={markets}
              selectionRevision={marketSelectionRevision}
              captureSession={captureMarketSession}
              kind="pools"
              hideListHeading
              active={active}
              discreet={discreet}
              hideBalances={hideBalances}
              canSign={props.canSign}
              invalidationRevision={props.invalidationRevision}
              refreshSignal={refreshSignal}
              onRecover={onRecover}
              isCurrentAccount={() =>
                categoryRef.current.value === 'pools' &&
                categoryRef.current.epoch === renderedCategoryEpoch &&
                navigation.isFocused() &&
                isSelectedAccount()
              }
            />
          ) : undefined
        }
        claimableContent={
          assetCategory === 'claimable' && canReadClaimable ? (
            <ClaimableScreen
              account={props.account}
              contacts={contacts}
              product={claimables}
              transaction={claimableTransaction}
              active={active}
              discreet={discreet}
              hideBalances={hideBalances}
              canSign={props.canSign}
              invalidationRevision={props.invalidationRevision}
              refreshSignal={refreshSignal}
              onSnapshotUpdated={onSnapshotUpdated}
              onRecover={onRecover}
              isCurrentAccount={isCurrentClaimable}
            />
          ) : undefined
        }
        onManageAssets={() => {
          if (active && navigation.isFocused() && isSelectedAccount() && props.canSign) setSheet({ kind: 'add' });
        }}
        onReceive={
          receive
            ? () => {
                const isCurrent = receive.captureSession();
                if (isCurrent()) setSheet({ kind: 'receive', isCurrent });
              }
            : undefined
        }
        onOpenAsset={asset => {
          if (active && isSelectedAccount())
            navigation.navigate('asset-details', {
              accountId: props.account.id,
              networkId: props.account.networkId,
              asset,
            });
        }}
      />
      <AssetCategoryDialog
        visible={active && categoryPickerVisible}
        current={assetCategory}
        showPools={!!markets && props.account.identityKind === 'classic'}
        showContracts={!!contractAssets && props.account.identityKind === 'classic'}
        showClaimable={showClaimable}
        onClose={closeCategoryPicker}
        onSelect={chooseCategory}
        onOrders={onOrders && markets?.networkId === props.account.networkId ? () => {
          if (!active || !categoryPickerOpen.current || !navigation.isFocused() || !isSelectedAccount()) return;
          closeCategoryPicker();
          setSheet(undefined);
          onOrders();
        } : undefined}
      />
      {active && props.canSign && sheet?.kind === 'add' && props.account.networkId === trustline.network.id ? (
        <ManageAssetsScreen
          contacts={contacts}
          addOnly
          dependencies={trustline}
          captureSession={captureTrustlineSession}
          selectionRevision={marketSelectionRevision}
          foreground={active}
          account={props.account}
          balanceDependencies={props.balanceDependencies}
          catalog={catalog}
          invalidationRevision={props.invalidationRevision}
          onDone={() => setSheet(undefined)}
        />
      ) : null}
      {active && sheet?.kind === 'preference-error' ? (
        <AppModal visible compactDialog scrollable closeLabel={t('common.close')} onRequestClose={() => setSheet(undefined)}>
          <View accessibilityRole="alert" accessibilityLiveRegion="assertive" accessible={false}>
            <StateView kind="error" title={t('preferences.saveError')}
              actionLabel={t('common.close')} onAction={() => setSheet(undefined)} />
          </View>
        </AppModal>
      ) : null}
      {active && sheet?.kind === 'receive' && sheet.isCurrent() && receive ? (
        <ReceiveSheet
          address={props.account.address}
          accountLabel={props.account.label}
          networkId={props.account.networkId}
          copyPublicText={async text => {
            if (!sheet.isCurrent()) throw new Error('receive-account-unavailable');
            await receive.copyPublicText(text);
          }}
          onShareAddress={async () => {
            if (!sheet.isCurrent()) throw new Error('receive-account-unavailable');
            await receive.shareAddress();
          }}
          onClose={() => setSheet(undefined)}
          renderRequest={back => !sheet.isCurrent() ? null : (
            <RequestFlowScreen
              embedded
              account={props.account}
              activeAccountId={props.account.id}
              foreground={active && sheet.isCurrent()}
              dependencies={receive.request}
              xlmQuotes={props.xlmQuotes}
              ScannerView={ReactNativeRequestQrScannerView}
              onDone={back}
              onContinueSend={async () => undefined}
            />
          )}
        />
      ) : null}
    </>
  );
}

function SendRoute({
  foreground,
  isForeground,
  getCurrentSelection,
  resumeReview,
  resumeRecipient,
  selectedAccountId,
  ...props
}: Omit<React.ComponentProps<typeof SendFlowScreen>, 'active' | 'captureSession' | 'restoredReview' | 'onCaptureReviewDraft' | 'initialRecipientStep'> & {
  foreground: boolean; isForeground: () => boolean; getCurrentSelection: () => SwapCurrentSelection | undefined;
  resumeReview?: true;
  resumeRecipient?: true;
  selectedAccountId: string;
}) {
  const resume = React.useContext(SendReviewResumeContext);
  const initialResume = useRef(resumeReview ? resume?.destination : undefined).current;
  const focused = useIsFocused();
  const focusLifetimeRef = useRef<ReturnType<typeof createRequestRouteFocusLifetime> | undefined>(undefined);
  if (!focusLifetimeRef.current) focusLifetimeRef.current = createRequestRouteFocusLifetime();
  const focusLifetime = focusLifetimeRef.current;
  useFocusEffect(useCallback(() => {
    focusLifetime.focus();
    return () => focusLifetime.blur();
  }, [focusLifetime]));
  const ordinary = !props.requestIntent && !props.initialAsset;
  const restoration = ordinary && initialResume?.routeAccountId === props.account.id &&
    initialResume.networkId === props.dependencies.network.id &&
    initialResume.selectedAccountId === selectedAccountId ? initialResume : undefined;
  const [chosen, setChosen] = useState<{ id: string; address: string; draft: SendPayerDraft; restoredReview?: typeof restoration } | undefined>(() =>
    restoration ? { id: restoration.payerId, address: restoration.payerAddress, draft: restoration.draft, restoredReview: restoration } : undefined,
  );
  const account = ordinary && chosen ? props.destinationAccounts?.find(candidate =>
    candidate.id === chosen.id && candidate.address === chosen.address && !candidate.hidden &&
    candidate.networkId === props.dependencies.network.id && candidate.identityKind === 'classic',
  ) : props.account;
  const captureReviewDraft = resume?.capture;
  const capture = useCallback((review?: React.ComponentProps<typeof SendFlowScreen>['restoredReview']) => {
    if (!ordinary || !focused || !foreground || !account) return;
    captureReviewDraft?.(review ? {
      ...review, routeAccountId: props.account.id, payerId: account.id, payerAddress: account.address,
      networkId: props.dependencies.network.id, selectedAccountId,
    } : undefined);
  }, [account, captureReviewDraft, focused, foreground, ordinary, props.account.id, props.dependencies.network.id, selectedAccountId]);
  const payerId = account?.id;
  const payerAddress = account?.address;
  const payerNetworkId = account?.networkId;
  const fromScannedRequest = props.requestIntent !== undefined;
  const pinnedAsset = props.initialAsset;
  const requestAccount = fromScannedRequest ? props.destinationAccounts?.find(candidate =>
    candidate.id === selectedAccountId && candidate.networkId === props.dependencies.network.id && !candidate.hidden,
  ) : undefined;
  const requestAddress = requestAccount?.address;
  const requestNetworkId = requestAccount?.networkId;
  const permissionScope = useMemo((): CameraPermissionScope | undefined => {
    if (fromScannedRequest) {
      // Return to a new scan, not to the old SEP-7 payment or its payer choice.
      return requestAddress && requestNetworkId ? {
        kind: 'request-scan', accountId: selectedAccountId, accountAddress: requestAddress,
        selectedAccountId, networkId: requestNetworkId,
      } : undefined;
    }
    if (!payerId || !payerAddress || !payerNetworkId) return undefined;
    const wallet = { accountId: payerId, accountAddress: payerAddress, selectedAccountId, networkId: payerNetworkId };
    if (!pinnedAsset) return { ...wallet, kind: 'send-recipient' };
    const asset = pinnedAsset.kind === 'native' ? { kind: 'native' as const } :
      { kind: 'credit' as const, code: pinnedAsset.code, issuer: pinnedAsset.issuer };
    return { ...wallet, kind: 'send-asset', asset };
  }, [fromScannedRequest, pinnedAsset, payerId, payerAddress, payerNetworkId, selectedAccountId, requestAddress, requestNetworkId]);
  const scannerIngress = useScopedCameraIngress(props.scanner?.ingress, permissionScope);
  const scanner = useMemo(() => props.scanner && scannerIngress
    ? { ...props.scanner, ingress: scannerIngress } : undefined, [props.scanner, scannerIngress]);
  if (!account || (resumeReview && !restoration)) return <AssetAccountUnavailable onBack={props.onDone} />;
  return <SendFlowScreen {...props} key={JSON.stringify([account.id, account.address])} account={account}
    scanner={scanner} initialRecipientStep={!fromScannedRequest && resumeRecipient === true}
    payerDraft={ordinary ? chosen?.draft : undefined}
    restoredReview={chosen?.restoredReview}
    onCaptureReviewDraft={captureReviewDraft ? capture : undefined}
    payerAccounts={ordinary ? ordinaryPayerAccounts(props.destinationAccounts ?? [], props.dependencies) : undefined}
    onChangePayer={ordinary ? (payer, draft) => setChosen({ id: payer.id, address: payer.address, draft }) : undefined}
    active={focused && foreground} captureSession={() => {
    const currentFocus = focusLifetime.capture();
    return captureAccountRouteSession({
      account,
      network: props.dependencies.network,
      getCurrentSelection,
      isCurrentFocusEpoch: () => currentFocus() && isForeground(),
    });
  }} />;
}

function AssetDetailsRoute({
  foreground,
  current,
  onDiscard,
  children,
}: React.PropsWithChildren<{
  foreground: boolean;
  current: boolean;
  onDiscard: () => void;
}>) {
  const focused = useIsFocused();
  const active = foreground && current && focused;
  useEffect(() => {
    if (!active) onDiscard();
  }, [active, onDiscard]);
  return active ? children : null;
}

function AssetAccountUnavailable({ onBack }: { onBack: () => void }) {
  const { t } = useLocalization();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('home.asset.accountUnavailable')}
        message={t('home.asset.accountChanged')}
        actionLabel={t('common.back')}
        onAction={onBack}
      />
    </Screen>
  );
}
