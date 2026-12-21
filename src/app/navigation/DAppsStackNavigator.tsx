import { readPublicDappNavigation } from '@capabilities/dapp-interaction/externalDappUrl';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';
import type { DappContractTracking } from '@capabilities/dapp-interaction/dappContractTracking';
import { readDappNotificationTime, showDappNotification } from '../../platform/dapp-browser/dappNotification';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, Share } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import type { NetworkId } from '@capabilities/network/networkPreferences';
import { NetworkSwitchModal } from '@features/settings/NetworkSwitchModal';
import { canMountDappWebView } from '../../platform/dapp-browser/browserAvailability';
import { useIsFocused, useNavigation, usePreventRemove, type NavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { LedgerReadRuntime } from '../readModels/LedgerReadRuntime';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';

import { DappBrowserScreen } from '@features/dapps/screens/DappBrowserScreen/DappBrowserScreen';
import { SecureDappWebView } from '../../platform/dapp-browser/SecureDappWebView';
import { subscribeAndroidDappEdgeNavigation } from '../../platform/dapp-browser/androidEdgeNavigation';
import { createDappBridgeNonce } from '../../platform/dapp-browser/secureNonce';
import type { DappPublicSelection } from '../../capabilities/dapp-interaction/freighterSession';
import type { DappPermissionStore } from '../../capabilities/dapp-interaction/dappPermissionStore';
import type { DappMessageSigner } from '../../capabilities/dapp-interaction/dappMessageSigner';
import type { DappAssetRequest } from '../../capabilities/dapp-interaction/dappAssetRequest';
import type { DappAuthorizationSigner } from '../../capabilities/dapp-interaction/dappAuthorizationSigner';
import type { DappTransactionSigner } from '../../capabilities/dapp-interaction/dappTransactionSigner';
import type { DappRecentHistory } from '../../capabilities/dapp-interaction/dappRecentHistory';
import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import type { createCuratedSessionLaunch } from '../../capabilities/dapp-interaction/curatedSessionLaunch';
import { DAppsScreen } from '@features/dapps/screens/DAppsScreen';

import { fexBrowserUrl, fexOrigin as FEX_WEBSITE, isFexReturnTab } from './foregroundResume';
import type { DappBrowserReturnTarget, DappNetworkNavigation } from './dappNetworkResume';
import type { DAppsStackParamList, FexReturnTab, MainTabParamList } from './navigationTypes';

import { createCatalogBrowserLaunch, type CatalogBrowserLaunch } from './catalogBrowserLaunch';

type CatalogDisplayLaunch = { revision: number; entry: DappCatalogEntry };
type CatalogDisplayRef = React.RefObject<CatalogDisplayLaunch | undefined>;

const Stack = createNativeStackNavigator<DAppsStackParamList>();

export function DAppsStackNavigator({
  catalog,
  catalogLaunch: sharedLaunch,
  recentHistory,
  networkId,
  onManageConnections,
  openExternalUrl,
  copyPublicText,
  runtime,
  currentSelection,
  subscribeSelection,
  signTransaction,
  signMessage,
  signAuthorization,
  addAsset,
  trackContract,
  permissions,
  browserAccounts,
  isWatchOnlyAccount,
  chooseBrowserAccount,
  browserNetworks,
  dappNetworkNavigation,
}: Readonly<{
  catalog: DappCatalogPort;
  catalogLaunch?: CatalogBrowserLaunch;
  recentHistory?: DappRecentHistory;
  networkId?: NetworkId;
  onManageConnections?: () => void;
  openExternalUrl: (url: string) => Promise<void>;
  copyPublicText?: (text: string) => Promise<void>;
  runtime: LedgerReadRuntime;
  currentSelection: () => DappPublicSelection | undefined;
  subscribeSelection: (listener: () => void) => () => void;
  signTransaction: DappTransactionSigner;
  signMessage?: DappMessageSigner;
  signAuthorization?: DappAuthorizationSigner;
  addAsset?: DappAssetRequest;
  trackContract?: DappContractTracking;
  permissions: DappPermissionStore;
  browserAccounts?: readonly AccountRecord[];
  isWatchOnlyAccount?: (id: string) => boolean;
  chooseBrowserAccount?: (id: string) => Promise<void>;
  browserNetworks?: NetworkSettings;
  dappNetworkNavigation?: DappNetworkNavigation;
}>) {
  const mainTabFocused = useIsFocused();
  const reads = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const localLaunch = useRef<CatalogBrowserLaunch | undefined>(undefined);
  const existing = sharedLaunch ?? localLaunch.current;
  const launch = existing?.catalog === catalog ? existing : (localLaunch.current = createCatalogBrowserLaunch(catalog));
  const { trustedLaunch, catalogDisplay } = launch;
  return (
    <Stack.Navigator initialRouteName="dapps" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="dapps">
        {({ route, navigation }) => (
          <DAppsRoute
            mainTabFocused={mainTabFocused}
            catalogLaunch={launch}
            scannedUrl={route?.params?.scannedUrl ?? (route?.params?.confirmFex ? FEX_WEBSITE : undefined)}
            shortcutUrl={route?.params?.openFex === true ? FEX_WEBSITE : undefined}
            fexReturnTab={route?.params?.fexReturnTab}
            clearShortcut={() => navigation?.setParams?.({ openFex: undefined, fexReturnTab: undefined })}
            clearScannedUrl={() => navigation?.setParams?.({ scannedUrl: undefined, confirmFex: undefined })}
            dappNetworkNavigation={dappNetworkNavigation}
            catalog={catalog}
            recentHistory={recentHistory}
            networkId={networkId}
            onManageConnections={onManageConnections}
            openExternalUrl={openExternalUrl}
            foreground={reads.foreground}
            online={reads.connectivity !== 'offline'}
            currentSelection={currentSelection}
            subscribeSelection={subscribeSelection}
            trustedLaunch={trustedLaunch}
            catalogDisplay={catalogDisplay}
          />
        )}
      </Stack.Screen>
      {canMountDappWebView() ? (
        <Stack.Screen name="dapp-browser" options={({ route }) => (route.params?.resumed ? { animation: 'none' } : {})}>
          {({ route, navigation }) => (
            <DappBrowserRoute
              url={route.params.url}
              resumed={route.params.resumed}
              fexReturnTab={route.params.fexReturnTab}
              fromFexShortcut={route.params.fromFexShortcut}
              browserNavigation={navigation}
              onVisit={recentHistory?.record}
              openExternalOrigin={openExternalUrl}
              copyPublicText={copyPublicText}
              currentSelection={currentSelection}
              subscribeSelection={subscribeSelection}
              signTransaction={signTransaction}
              signMessage={signMessage}
              signAuthorization={signAuthorization}
              addAsset={addAsset}
              trackContract={trackContract}
              permissions={permissions}
              browserAccounts={browserAccounts}
              isWatchOnlyAccount={isWatchOnlyAccount}
              chooseBrowserAccount={chooseBrowserAccount}
              browserNetworks={browserNetworks}
              dappNetworkNavigation={dappNetworkNavigation}
              foreground={reads.foreground}
              onClose={() => navigation.goBack()}
              onTransportUnavailable={
                route.params.fromFexShortcut
                  ? () => navigation.popTo('dapps', { confirmFex: true }, { merge: true })
                  : undefined
              }
              trustedLaunch={trustedLaunch}
              catalogDisplay={catalogDisplay}
              catalogMedia={catalog.publicMedia}
              online={reads.connectivity !== 'offline'}
            />
          )}
        </Stack.Screen>
      ) : null}
    </Stack.Navigator>
  );
}

function DAppsRoute({
  mainTabFocused,
  catalogLaunch,
  dappNetworkNavigation,
  scannedUrl,
  clearScannedUrl,
  shortcutUrl,
  fexReturnTab,
  clearShortcut,
  catalog,
  recentHistory,
  networkId,
  onManageConnections,
  openExternalUrl,
  foreground,
  online,
  currentSelection,
  subscribeSelection,
  trustedLaunch,
  catalogDisplay,
}: Readonly<{
  mainTabFocused: boolean;
  catalogLaunch: CatalogBrowserLaunch;
  dappNetworkNavigation?: DappNetworkNavigation;
  scannedUrl?: string;
  clearScannedUrl: () => void;
  shortcutUrl?: string;
  fexReturnTab?: FexReturnTab;
  clearShortcut: () => void;
  catalog: DappCatalogPort;
  recentHistory?: DappRecentHistory;
  networkId?: NetworkId;
  onManageConnections?: () => void;
  openExternalUrl: (url: string) => Promise<void>;
  foreground: boolean;
  online: boolean;
  currentSelection: () => DappPublicSelection | undefined;
  subscribeSelection: (listener: () => void) => () => void;
  trustedLaunch: ReturnType<typeof createCuratedSessionLaunch>;
  catalogDisplay: CatalogDisplayRef;
}>) {
  const focused = useIsFocused();
  const navigation = useNavigation<NavigationProp<DAppsStackParamList>>();
  const hasClassicSelection = useCallback(() => {
    try {
      return currentSelection() !== undefined;
    } catch {
      return false;
    }
  }, [currentSelection]);
  const resume = dappNetworkNavigation?.resume;
  const consumeResume = dappNetworkNavigation?.consume;
  const finishResume = useCallback(() => {
    if (resume) consumeResume?.(resume);
  }, [resume, consumeResume]);
  const canOpenInApp = useSyncExternalStore(subscribeSelection, hasClassicSelection) && canMountDappWebView();
  return (
    <DAppsScreen
      readClipboardText={reactNativeRequestIngress.readClipboardText}
      mainTabFocused={mainTabFocused}
      resumeCatalogId={resume && 'catalogId' in resume ? resume.catalogId : undefined}
      resumeOrigin={resume && 'origin' in resume ? resume.origin : undefined}
      onResumeHandled={finishResume}
      scannedUrl={scannedUrl}
      clearScannedUrl={clearScannedUrl}
      shortcutUrl={shortcutUrl}
      clearShortcut={clearShortcut}
      catalog={catalog}
      recentHistory={recentHistory}
      networkId={networkId}
      onManageConnections={onManageConnections}
      openExternalUrl={openExternalUrl}
      openInApp={
        canOpenInApp
          ? (url, fromShortcut, resumed) => {
              let selected: DappPublicSelection | undefined;
              try {
                selected = currentSelection();
              } catch {
                // No readable selection means no wallet browser or proof.
              }
              // Only the explicit built-in FEX entry can mint this read-only
              // proof here. Identical manual/Recent URLs remain untrusted.
              const fixedShortcut = fromShortcut === true &&
                shortcutUrl === FEX_WEBSITE &&
                url === fexBrowserUrl &&
                !resumed;
              trustedLaunch.prepare(url, selected, fixedShortcut && focused && foreground && online);
              catalogDisplay.current = undefined;
              if (!selected) return false;
              navigation.navigate('dapp-browser', {
                url,
                ...(fixedShortcut ? { fromFexShortcut: true } : {}),
                ...(resumed ? { resumed: true } : {}),
                ...(fixedShortcut && fexReturnTab ? { fexReturnTab } : {}),
              });
            }
          : undefined
      }
      openCatalogInApp={
        canMountDappWebView()
          ? (entry: DappCatalogEntry, fresh: boolean, resumed?: true) => {
              if (!catalogLaunch.prepare(entry, currentSelection, !resumed && fresh && focused && foreground && online))
                return false;
              navigation.navigate('dapp-browser', { url: entry.websiteUrl, ...(resumed ? { resumed: true } : {}) });
            }
          : undefined
      }
      inAppUnavailable={!canMountDappWebView()}
      active={focused && foreground}
      online={online}
      focused={focused}
    />
  );
}

function DappBrowserRoute({
  url,
  resumed,
  fexReturnTab,
  fromFexShortcut,
  browserNavigation,
  onVisit,
  openExternalOrigin,
  copyPublicText,
  currentSelection,
  subscribeSelection,
  signTransaction,
  signMessage,
  signAuthorization,
  addAsset,
  trackContract,
  permissions,
  browserAccounts,
  isWatchOnlyAccount,
  chooseBrowserAccount,
  browserNetworks,
  dappNetworkNavigation,
  foreground,
  onClose,
  onTransportUnavailable,
  trustedLaunch,
  catalogDisplay,
  catalogMedia,
  online,
}: Readonly<{
  url: string;
  resumed?: true;
  fexReturnTab?: FexReturnTab;
  fromFexShortcut?: true;
  browserNavigation: NativeStackNavigationProp<DAppsStackParamList, 'dapp-browser'>;
  openExternalOrigin: (url: string) => Promise<void>;
  copyPublicText?: (text: string) => Promise<void>;
  onVisit?: (url: string) => void;
  currentSelection: () => DappPublicSelection | undefined;
  subscribeSelection: (listener: () => void) => () => void;
  signTransaction: DappTransactionSigner;
  signMessage?: DappMessageSigner;
  signAuthorization?: DappAuthorizationSigner;
  addAsset?: DappAssetRequest;
  trackContract?: DappContractTracking;
  permissions: DappPermissionStore;
  browserAccounts?: readonly AccountRecord[];
  isWatchOnlyAccount?: (id: string) => boolean;
  chooseBrowserAccount?: (id: string) => Promise<void>;
  browserNetworks?: NetworkSettings;
  dappNetworkNavigation?: DappNetworkNavigation;
  foreground: boolean;
  onClose: () => void;
  onTransportUnavailable?: () => void;
  trustedLaunch: ReturnType<typeof createCuratedSessionLaunch>;
  catalogDisplay: CatalogDisplayRef;
  catalogMedia?: DappCatalogPort['publicMedia'];
  online: boolean;
}>) {
  const focused = useIsFocused();
  const isFexRoute = url === fexBrowserUrl;
  const returnTab = isFexRoute && (fromFexShortcut || resumed) && isFexReturnTab(fexReturnTab)
    ? fexReturnTab : undefined;
  // Both the toolbar close and native Back remove this route. Only a Back
  // from the fixed shortcut should also restore its source tab; resets and
  // the external-only transport fallback must keep their requested destination.
  usePreventRemove(focused && returnTab !== undefined, ({ data: { action } }) => {
    const tabs = returnTab && (action.type === 'GO_BACK' || action.type === 'POP')
      ? browserNavigation.getParent<BottomTabNavigationProp<MainTabParamList> | undefined>()
      : undefined;
    browserNavigation.dispatch(action);
    if (returnTab) tabs?.navigate(returnTab);
  });
  const [reopened, setReopened] = useState<{ origin: string; revision: number }>();
  const [networkPicker, setNetworkPicker] = useState<DappBrowserReturnTarget>();
  const iosShare = useRef<{ origin: string; interrupted: boolean } | undefined>(undefined);
  const cancelShareReturn = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const share = iosShare.current;
    if (!focused) {
      cancelShareReturn.current?.();
      iosShare.current = undefined;
      return;
    }
    if (!share) return;
    if (!foreground) {
      share.interrupted = true;
    } else if (share.interrupted) {
      iosShare.current = undefined;
      setReopened(previous => ({ origin: share.origin, revision: (previous?.revision ?? 0) + 1 }));
    }
  }, [focused, foreground]);
  const closeNetworkPicker = useCallback(() => {
    setNetworkPicker(undefined);
  }, []);
  const proofRef = useRef<{ url: string; revision: number; origin?: string; entry?: DappCatalogEntry } | undefined>(
    undefined,
  );
  if (!proofRef.current || proofRef.current.url !== url || proofRef.current.revision !== trustedLaunch.revision()) {
    let selected: DappPublicSelection | undefined;
    try {
      selected = currentSelection();
    } catch {
      // A missing account fails closed, including before first route render.
    }
    const display = catalogDisplay.current;
    const entry =
      display?.revision === trustedLaunch.revision() && display.entry.websiteUrl === url ? display.entry : undefined;
    catalogDisplay.current = undefined;
    const origin = trustedLaunch.consume(url, focused && foreground && online ? selected : undefined);
    proofRef.current = { url, revision: trustedLaunch.revision(), origin, entry };
  }
  const choices = browserAccounts?.filter(account => account.identityKind === 'classic' && !account.hidden);
  const resumeAfterNodeChange = (networkId: NetworkId, change: () => Promise<void>) =>
    networkPicker && dappNetworkNavigation
      ? dappNetworkNavigation.select({ ...networkPicker, networkId }, change)
      : change();
  return (
    <>
      <DappBrowserScreen
        subscribeAndroidEdgeNavigation={subscribeAndroidDappEdgeNavigation}
        key={reopened ? 'switched:' + reopened.origin + ':' + reopened.revision : url + ':' + proofRef.current.revision}
        url={reopened?.origin ?? url}
        catalogEntry={proofRef.current.entry}
        catalogMedia={catalogMedia}
        online={online}
        accountChoices={choices}
        isWatchOnlyAccount={isWatchOnlyAccount}
        onSwitchAccount={
          chooseBrowserAccount
            ? async (id, origin) => {
                await chooseBrowserAccount(id);
                setReopened(previous => ({ origin, revision: (previous?.revision ?? 0) + 1 }));
              }
            : undefined
        }
        onSwitchNetwork={browserNetworks ? setNetworkPicker : undefined}
        active={focused && foreground}
        onClose={() => {
          cancelShareReturn.current?.();
          onClose();
        }}
        onTransportUnavailable={reopened ? undefined : onTransportUnavailable}
        onVisit={onVisit}
        copyWebsite={copyPublicText ? async origin => {
          if (readPublicDappNavigation(origin)?.origin !== origin) throw new Error('dapp-invalid-copy-origin');
          await copyPublicText(origin);
        } : undefined}
        openExternalOrigin={async origin => {
          if (readPublicDappNavigation(origin)?.origin !== origin) throw new Error('dapp-invalid-external-origin');
          await openExternalOrigin(origin);
        }}
        shareWebsite={async origin => {
          const share = { origin, interrupted: false };
          if (Platform.OS === 'ios') iosShare.current = share;
          // The fixed FEX root already has its own fresh-session destination.
          // Keep the in-place iOS interruption handling in either case.
          const cancel = isFexRoute ? undefined : dappNetworkNavigation?.stageShareReturn?.(origin);
          cancelShareReturn.current = cancel;
          try {
            await Share.share({ message: origin });
          } catch (error) {
            cancel?.();
            throw error;
          } finally {
            if (Platform.OS === 'ios') cancel?.();
            if (iosShare.current === share && !share.interrupted) iosShare.current = undefined;
          }
        }}
        currentSelection={currentSelection}
        subscribeSelection={subscribeSelection}
        signTransaction={signTransaction}
        signMessage={signMessage}
        signAuthorization={signAuthorization}
        addAsset={addAsset}
        trackContract={trackContract}
        permissions={permissions}
        requireFreshConnection={reopened !== undefined || resumed === true}
        trustedCatalogOrigin={reopened || resumed ? undefined : proofRef.current.origin}
        createNonce={createDappBridgeNonce}
        showNotification={showDappNotification}
        notificationNow={readDappNotificationTime}
        BrowserSurface={SecureDappWebView}
      />
      {networkPicker && browserNetworks ? (
        <NetworkSwitchModal
          settings={browserNetworks}
          onClose={closeNetworkPicker}
          onSelectNode={(networkId, endpoint) =>
            resumeAfterNodeChange(networkId, () => browserNetworks.selectNode(networkId, endpoint))
          }
          onRemoveNode={(networkId, endpoint) => {
            const { preferences } = browserNetworks.getSnapshot();
            const remove = () => browserNetworks.removeNode(networkId, endpoint);
            // Removing the active endpoint falls back to the built-in node
            // and retires the session, even though the network ID stays the same.
            return preferences.networkId === networkId && preferences.endpoints[networkId] === endpoint
              ? resumeAfterNodeChange(networkId, remove)
              : remove();
          }}
        />
      ) : null}
    </>
  );
}
