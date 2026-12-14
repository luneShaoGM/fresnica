import { deferSavedMnemonicAccountForSelection, type PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import { createDappContractTracking } from './createDappContractTracking';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createBottomTabNavigator, type BottomTabBarProps, type BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import { Screen, StateView } from '@ui/components';
import { useLocalization } from '../../locale';

import type { AccountRecord } from '@capabilities/account/types';
import { createHomeViewModel, type HomeBalanceState } from '@features/home/homeViewModel';
import { useBalanceDisplay } from '@features/home/useBalanceDisplay';

import type { AppServices } from '../createAppServices';
import {
  persistResolvedDefaultAccountId,
  reconcileVisibleAccountId,
  resolvePreferredVisibleAccountId,
  resolveVisibleAccount,
  selectAndPersistDefaultAccountId,
  selectPersistedAccountAndDefault,
  selectableAccountsForNetwork,
} from './accountSelection';
import { ActivityStackNavigator } from './ActivityStackNavigator';
import { TokenIconContext } from '../../features/assets/tokenIconContext';
import type { DappNetworkNavigation } from './dappNetworkResume';
import type { DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import { createCatalogBrowserLaunch } from './catalogBrowserLaunch';
import { canMountDappWebView } from '../../platform/dapp-browser/browserAvailability';
import { DAppsStackNavigator } from './DAppsStackNavigator';
import { createDappMessageSigner } from '../../capabilities/dapp-interaction/dappMessageSigner';
import { createDappAssetRequest } from './createDappAssetRequest';
import { createDappAuthorizationSigner } from './createDappAuthorizationSigner';
import { createDappTransactionSigner } from './createDappTransactionSigner';
import type { DappPublicSelection } from '../../capabilities/dapp-interaction/freighterSession';
import { HomeStackNavigator } from './HomeStackNavigator';
import { MainTabBar } from './MainTabBar';
import { bindForegroundAccountSync } from './bindForegroundAccountSync';
import { createSwapSelectionStore } from './swapSelectionStore';
import type { MainTabParamList } from './navigationTypes';
import type { ProductAction } from './productRoutes';
import { SettingsStackNavigator } from './SettingsStackNavigator';

const Tab = createBottomTabNavigator<MainTabParamList>();

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  pendingDraft?: PendingMnemonicDraft;
  deferredBackupAccountIds?: readonly string[];
  services: AppServices;
  onAccountsChanged: () => void;
  dappNetworkNavigation?: DappNetworkNavigation;
}>;

export function getActionAccountState(
  balanceState: HomeBalanceState,
): 'inactive' | 'checking' | 'unavailable' | undefined {
  if (balanceState.kind === 'loading') return 'checking';
  if (balanceState.kind === 'error') return 'unavailable';
  if (balanceState.refreshFailed) return 'unavailable';
  if (balanceState.refreshing) return 'checking';
  if (balanceState.stale) return 'checking';
  if (balanceState.snapshot.status === 'inactive') return 'inactive';
  return balanceState.snapshot.status === 'active' ? undefined : 'unavailable';
}

export function MainTabsNavigator({ accounts, pendingDraft, deferredBackupAccountIds, services, onAccountsChanged, dappNetworkNavigation }: Props) {
  const networkId = services.onboarding.networkId;
  const networkAccounts = useMemo(
    () => accounts.filter(account => account.networkId === networkId),
    [accounts, networkId],
  );
  const selectableAccounts = useMemo(() => selectableAccountsForNetwork(accounts, networkId), [accounts, networkId]);

  if (selectableAccounts.length === 0) {
    return (
      <EmptyNetworkTabs
        accounts={networkAccounts}
        pendingDraft={pendingDraft}
        deferredBackupAccountIds={deferredBackupAccountIds}
        services={services}
        onAccountsChanged={onAccountsChanged}
        dappNetworkNavigation={dappNetworkNavigation}
      />
    );
  }

  return (
    <TokenIconContext.Provider value={services.tokenIcons}>
      <MainTabsWithSelection
        accounts={accounts}
        pendingDraft={pendingDraft}
        deferredBackupAccountIds={deferredBackupAccountIds}
        dappNetworkNavigation={dappNetworkNavigation}
        networkId={networkId}
        onAccountsChanged={onAccountsChanged}
        selectableAccounts={selectableAccounts}
        services={services}
      />
    </TokenIconContext.Provider>
  );
}

function renderEmptyTabBar(props: BottomTabBarProps) {
  return <MainTabBar {...props} actionAvailability={{ send: false, swap: false, request: false }} />;
}

function EmptyNetworkTabs({ accounts, pendingDraft, deferredBackupAccountIds, services, onAccountsChanged, dappNetworkNavigation }: Props) {
  const { t } = useLocalization();
  const networkId = services.onboarding.networkId;
  const accountCreated = async (accountId: string) => {
    try {
      selectPersistedAccountAndDefault(
        services.send.repository,
        accountId,
        networkId,
        services.accountSelectionPreferences,
      );
    } catch (error) {
      services.diagnostics.warn('default-account-persistence-failed', { details: { networkId, accountId, error } });
      throw new Error('default-account-persistence-failed');
    }
    onAccountsChanged();
  };
  return (
    <Tab.Navigator
      initialRouteName={dappNetworkNavigation?.resume ? 'dapps' : 'settings'}
      backBehavior="history"
      screenOptions={{ headerShown: false }}
      tabBar={renderEmptyTabBar}
    >
      {(['home', 'activity'] as const).map(name => (
        <Tab.Screen key={name} name={name}>
          {({ navigation }) => (
            <Screen
              safeAreaEdges={['top', 'right', 'left']}
              title={t(`nav.${name}`)}
              description={t(
                services.networkProfile.isMainnet
                  ? 'networkManage.name.stellar-mainnet'
                  : 'networkManage.name.stellar-testnet',
              )}
            >
              <StateView
                kind="empty"
                title={t('nav.emptyNetworkTitle')}
                message={t('nav.emptyNetworkMessage')}
                actionLabel={t('settings.accounts')}
                onAction={() => navigation.navigate('settings', { screen: 'accounts-settings' })}
              />
            </Screen>
          )}
        </Tab.Screen>
      ))}
      <Tab.Screen name="dapps">
        {({ navigation }) => (
          <DAppsStackNavigator
            dappNetworkNavigation={dappNetworkNavigation}
            currentSelection={() => undefined}
            subscribeSelection={() => () => undefined}
            signTransaction={createDappTransactionSigner({
              sdk: services.send.sdk,
              loadMemoAccount: address => services.send.gateway.loadAccountState(address),
              loadLedgerParameters: () => services.send.gateway.loadLedgerParameters(),
              repository: services.send.repository,
            })}
            permissions={services.dappPermissions}
            catalog={services.dappCatalog}
            recentHistory={services.dappRecent}
            networkId={services.networkProfile.id}
            onManageConnections={() => navigation.navigate('settings', { screen: 'connected-dapps', initial: false })}
            openExternalUrl={services.externalUrl.open}
            runtime={services.ledgerReadRuntime}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="settings">
        {() => (
          <SettingsStackNavigator
            accounts={accounts}
            pendingDraft={pendingDraft}
            deferredBackupAccountIds={deferredBackupAccountIds}
            services={services}
            onAccountsChanged={onAccountsChanged}
            onCreatedAccountReady={accountCreated}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

type MainTabsWithSelectionProps = Props &
  Readonly<{
    networkId: string;
    selectableAccounts: readonly AccountRecord[];
  }>;

function MainTabsWithSelection({
  dappNetworkNavigation,
  accounts,
  pendingDraft,
  deferredBackupAccountIds,
  networkId,
  onAccountsChanged,
  selectableAccounts,
  services,
}: MainTabsWithSelectionProps) {
  const [selectedAccountId, setSelectedAccountId] = useState(() => {
    let preferredAccountId: string | undefined;
    try {
      preferredAccountId = services.accountSelectionPreferences.getDefaultAccountId(networkId);
    } catch (error) {
      services.diagnostics.warn('default-account-read-failed', {
        details: { networkId, error },
      });
    }
    return resolvePreferredVisibleAccountId(accounts, networkId, preferredAccountId) ?? selectableAccounts[0].id;
  });
  const previousAccountsRef = useRef(accounts);

  const effectiveSelectedAccountId = reconcileVisibleAccountId(
    accounts,
    selectedAccountId,
    previousAccountsRef.current,
    networkId,
  );
  const selectionStoreRef = useRef<ReturnType<typeof createSwapSelectionStore> | undefined>(undefined);
  if (selectionStoreRef.current === undefined) {
    selectionStoreRef.current = createSwapSelectionStore();
  }
  const swapSelectionStore = selectionStoreRef.current;
  useLayoutEffect(() => {
    // Publish only committed selection/inventory changes; never notify a
    // subscribed Swap route during another React component's render.
    swapSelectionStore.update({
      selectedAccountId: effectiveSelectedAccountId,
      accounts,
      network: services.send.network,
    });
  }, [accounts, effectiveSelectedAccountId, services.send.network, swapSelectionStore]);
  useEffect(() => () => swapSelectionStore.invalidate(), [swapSelectionStore]);
  useLayoutEffect(
    () => bindForegroundAccountSync(swapSelectionStore, services.foregroundAccountSync),
    [swapSelectionStore, services.foregroundAccountSync],
  );
  const getCurrentSwapSelection = useCallback(() => swapSelectionStore.getCurrentSelection(), [swapSelectionStore]);

  useEffect(() => {
    if (effectiveSelectedAccountId !== selectedAccountId) {
      setSelectedAccountId(effectiveSelectedAccountId);
    }
    previousAccountsRef.current = accounts;

    try {
      persistResolvedDefaultAccountId(services.accountSelectionPreferences, networkId, effectiveSelectedAccountId);
    } catch (error) {
      services.diagnostics.warn('default-account-persistence-failed', {
        details: { networkId, accountId: effectiveSelectedAccountId, error },
      });
    }
  }, [accounts, effectiveSelectedAccountId, networkId, selectedAccountId, services]);

  const selectAccount = useCallback(
    async (accountId: string) => {
      let deferred = false;
      try {
        let nextAccounts = accounts;
        if (pendingDraft?.accountId === accountId) {
          const { repository, now } = services.onboarding;
          deferSavedMnemonicAccountForSelection(repository, pendingDraft, networkId, now());
          deferred = true;
          nextAccounts = services.send.repository.listAccounts();
        }
        const persistedAccountId = selectAndPersistDefaultAccountId(
          nextAccounts,
          accountId,
          networkId,
          services.accountSelectionPreferences,
        );
        if (persistedAccountId !== swapSelectionStore.getCurrentSelection()?.selectedAccountId) {
          // Persisted selection is authoritative now, even if React has not
          // rendered the new route props yet (A→B→A in one tick).
          swapSelectionStore.update({
            selectedAccountId: persistedAccountId,
            accounts: nextAccounts,
            network: services.send.network,
          });
          setSelectedAccountId(persistedAccountId);
        }
      } catch (error) {
        services.diagnostics.warn('default-account-persistence-failed', {
          details: { networkId, accountId, error },
        });
        throw new Error('default-account-persistence-failed');
      } finally {
        if (deferred) onAccountsChanged();
      }
    },
    [accounts, networkId, onAccountsChanged, pendingDraft, services, swapSelectionStore],
  );

  const completeCreatedAccount = useCallback(
    async (accountId: string) => {
      try {
        const persistedAccountId = selectPersistedAccountAndDefault(
          services.send.repository,
          accountId,
          networkId,
          services.accountSelectionPreferences,
        );
        swapSelectionStore.update({
          selectedAccountId: persistedAccountId,
          accounts,
          network: services.send.network,
        });
        setSelectedAccountId(persistedAccountId);
      } catch (error) {
        services.diagnostics.warn('default-account-persistence-failed', {
          details: { networkId, accountId, error },
        });
        throw new Error('default-account-persistence-failed');
      }
      onAccountsChanged();
    },
    [accounts, networkId, onAccountsChanged, services, swapSelectionStore],
  );

  const dappSigner = useMemo(
    () =>
      createDappTransactionSigner({
        sdk: services.send.sdk,
        prefersBiometrics: () => services.securitySettings?.getSnapshot().biometricUnlock === true,
        loadMemoAccount: address => services.send.gateway.loadAccountState(address),
        loadLedgerParameters: () => services.send.gateway.loadLedgerParameters(),
        loadOwnedOffer: services.markets?.readOwnedOffer,
        loadCancellationSnapshot: services.dappCancellationSnapshot,
        loadClaimable: services.claimables?.current,
        loadLiquidityPool: id => services.trustline.gateway.loadLiquidityPool(id),
        repository: services.send.repository,
      }),
    [services.send, services.markets, services.dappCancellationSnapshot, services.claimables, services.trustline.gateway, services.securitySettings],
  );
  const dappAuthorizationSigner = useMemo(
    () => createDappAuthorizationSigner(services.send.sdk, services.send.repository, undefined,
      () => services.securitySettings?.getSnapshot().biometricUnlock === true),
    [services.send.sdk, services.send.repository, services.securitySettings],
  );
  const dappMessageSigner = useMemo(
    () => createDappMessageSigner(services.send.sdk, services.send.repository),
    [services.send.sdk, services.send.repository],
  );
  const currentDappSelection = useCallback((): DappPublicSelection | undefined => {
    const current = swapSelectionStore.getCurrentSelection();
    if (!current) return undefined;
    const account = current.accounts.find(
      item => item.id === current.selectedAccountId && !item.hidden && item.identityKind === 'classic',
    );
    if (!account || account.networkId !== current.network.id) return undefined;
    return Object.freeze({
      accountId: account.id,
      address: account.address,
      networkId: current.network.id,
      networkPassphrase: current.network.networkPassphrase,
      networkUrl: services.networkProfile.horizonUrl,
      revision: current.selectionRevision,
    });
  }, [swapSelectionStore, services.networkProfile.horizonUrl]);

  const addDappAsset = useMemo(() => createDappAssetRequest(services.trustline), [services.trustline]);
  const trackDappContract = useMemo(
    () =>
      services.contractAssets && createDappContractTracking(services.contractAssets, services.send.repository),
    [services.contractAssets, services.send.repository],
  );
  const catalogLaunch = useMemo(() => createCatalogBrowserLaunch(services.dappCatalog), [services.dappCatalog]);
  const prepareFeaturedLaunch = useCallback((entry: DappCatalogEntry, fresh: boolean) => {
    const now = services.ledgerReadRuntime.getSnapshot();
    return canMountDappWebView() && now.foreground && now.connectivity !== 'offline' &&
      catalogLaunch.prepare(entry, currentDappSelection, fresh, true) === 'verified';
  }, [catalogLaunch, currentDappSelection, services.ledgerReadRuntime]);
  const renderDApps = useCallback(
    ({ navigation }: BottomTabScreenProps<MainTabParamList, 'dapps'>) => (
      <DAppsStackNavigator
        dappNetworkNavigation={dappNetworkNavigation}
        catalogLaunch={catalogLaunch}
        catalog={services.dappCatalog}
        recentHistory={services.dappRecent}
        networkId={services.networkProfile.id}
        onManageConnections={() => navigation.navigate('settings', { screen: 'connected-dapps', initial: false })}
        openExternalUrl={services.externalUrl.open}
        runtime={services.ledgerReadRuntime}
        currentSelection={currentDappSelection}
        subscribeSelection={swapSelectionStore.subscribe}
        signTransaction={dappSigner}
        signMessage={dappMessageSigner}
        signAuthorization={dappAuthorizationSigner}
        addAsset={addDappAsset}
        trackContract={trackDappContract}
        permissions={services.dappPermissions}
        browserAccounts={selectableAccounts}
        isWatchOnlyAccount={services.send.repository.isWatchOnly}
        chooseBrowserAccount={selectAccount}
        browserNetworks={services.networkSettings}
      />
    ),
    [
      catalogLaunch,
      services.dappCatalog,
      services.dappRecent,
      services.networkProfile.id,
      services.externalUrl,
      services.ledgerReadRuntime,
      currentDappSelection,
      dappNetworkNavigation,
      swapSelectionStore,
      dappSigner,
      dappMessageSigner,
      dappAuthorizationSigner,
      addDappAsset,
      trackDappContract,
      services.dappPermissions,
      services.send.repository,
      selectableAccounts,
      selectAccount,
      services.networkSettings,
    ],
  );

  const selectedAccount = resolveVisibleAccount(accounts, effectiveSelectedAccountId);
  const sync = useSyncExternalStore(
    services.foregroundAccountSync.subscribe,
    services.foregroundAccountSync.getSnapshot,
    services.foregroundAccountSync.getSnapshot,
  );
  const node = useSyncExternalStore(
    services.nodeReadSession.subscribe,
    services.nodeReadSession.getSnapshot,
    services.nodeReadSession.getSnapshot,
  );
  const canSign = !services.send.repository.isWatchOnly(selectedAccount.id);
  const signerActionAvailable = selectedAccount.identityKind === 'classic' && canSign;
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
  const { state: actionBalanceState, refresh: refreshActionBalance } = useBalanceDisplay(
    selectedAccount,
    services.balance,
    readRuntime.foreground,
    invalidationRevision,
  );
  const actionModel = createHomeViewModel(selectedAccount, canSign, actionBalanceState, {
    swap: signerActionAvailable,
    request: selectedAccount.identityKind === 'classic',
  });
  const actionState = getActionAccountState(actionBalanceState);
  const actionAvailability = useMemo<Readonly<Record<ProductAction, boolean>>>(
    () => ({ send: actionModel.canSend, swap: actionModel.canSwap, request: actionModel.canRequest }),
    [actionModel.canSend, actionModel.canSwap, actionModel.canRequest],
  );
  const refreshActionBalanceIfCurrent = useCallback(() => {
    const current = swapSelectionStore.getCurrentSelection();
    if (
      current?.selectedAccountId !== selectedAccount.id ||
      current.network.id !== selectedAccount.networkId ||
      !current.accounts.some(
        candidate =>
          candidate.id === selectedAccount.id &&
          candidate.address === selectedAccount.address &&
          candidate.networkId === selectedAccount.networkId &&
          !candidate.hidden,
      )
    )
      return;
    refreshActionBalance();
  }, [refreshActionBalance, selectedAccount, swapSelectionStore]);

  return (
    <Tab.Navigator
      backBehavior="history"
      initialRouteName={dappNetworkNavigation?.resume ? 'dapps' : 'home'}
      screenOptions={{ headerShown: false }}
      tabBar={props => (
        <MainTabBar
          {...props}
          syncMode={sync.mode}
          nodePhase={node.phase}
          nodeFailure={node.failure}
          onRetryNode={services.nodeReadSession.retry}
          actionAvailability={actionAvailability}
          actionState={signerActionAvailable ? actionState : 'read-only'}
          selectedAccountId={effectiveSelectedAccountId}
          recentHistory={services.dappRecent}
          catalog={services.dappCatalog}
          prepareFeaturedLaunch={prepareFeaturedLaunch}
          foreground={readRuntime.foreground}
          online={readRuntime.connectivity !== 'offline'}
        />
      )}
    >
      <Tab.Screen name="home">
        {() => (
          <HomeStackNavigator
            accounts={accounts}
            onAccountsChanged={onAccountsChanged}
            onCreatedAccountReady={completeCreatedAccount}
            onSelectAccount={selectAccount}
            selectableAccounts={selectableAccounts}
            pendingDraft={pendingDraft}
            deferredBackupAccountIds={deferredBackupAccountIds}
            selectedAccountId={effectiveSelectedAccountId}
            swapEnabled={signerActionAvailable}
            onBalanceReload={refreshActionBalanceIfCurrent}
            getCurrentSwapSelection={getCurrentSwapSelection}
            subscribeToSwapSelection={swapSelectionStore.subscribe}
            services={services}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="activity">
        {() => (
          <ActivityStackNavigator
            accounts={accounts}
            selectedAccountId={effectiveSelectedAccountId}
            services={services}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="dapps">{renderDApps}</Tab.Screen>
      <Tab.Screen name="settings">
        {({ navigation }) => (
          <SettingsStackNavigator
            accounts={accounts}
            pendingDraft={pendingDraft}
            deferredBackupAccountIds={deferredBackupAccountIds}
            services={services}
            onAccountsChanged={onAccountsChanged}
            onCreatedAccountReady={completeCreatedAccount}
            onSend={accountId => navigation.navigate('home', { screen: 'send-form', params: { accountId } })}
            onManageAssets={accountId =>
              navigation.navigate('home', { screen: 'manage-assets', params: { accountId } })
            }
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
