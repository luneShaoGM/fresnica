import type { DappContractTracking } from '@capabilities/dapp-interaction/dappContractTracking';
import { readDappNotificationTime, showDappNotification } from '../../platform/dapp-browser/dappNotification';
import React, { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { Share } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import type { NetworkId } from '@capabilities/network/networkPreferences';
import { NetworkSwitchModal } from '@features/settings/NetworkSwitchModal';
import { canMountDappWebView } from '../../platform/dapp-browser/browserAvailability';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useIsFocused } from '@react-navigation/native';
import type { LedgerReadRuntime } from '../readModels/LedgerReadRuntime';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { DappBrowserScreen } from '@features/dapps/screens/DappBrowserScreen/DappBrowserScreen';
import { SecureDappWebView } from '../../platform/dapp-browser/SecureDappWebView';
import { createDappBridgeNonce } from '../../platform/dapp-browser/secureNonce';
import type { DappPublicSelection } from '../../capabilities/dapp-interaction/freighterSession';
import type { DappPermissionStore } from '../../capabilities/dapp-interaction/dappPermissionStore';
import type { DappMessageSigner } from '../../capabilities/dapp-interaction/dappMessageSigner';
import type { DappAssetRequest } from '../../capabilities/dapp-interaction/dappAssetRequest';
import type { DappAuthorizationSigner } from '../../capabilities/dapp-interaction/dappAuthorizationSigner';
import type { DappTransactionSigner } from '../../capabilities/dapp-interaction/dappTransactionSigner';
import type { DappRecentHistory } from '../../capabilities/dapp-interaction/dappRecentHistory';
import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import { createCuratedSessionLaunch } from '../../capabilities/dapp-interaction/curatedSessionLaunch';
import { DAppsScreen } from '@features/dapps/screens/DAppsScreen';

import type { DappNetworkNavigation } from './dappNetworkResume';
import type { DAppsStackParamList } from './navigationTypes';

type CatalogDisplayLaunch = { revision: number; entry: DappCatalogEntry };
type CatalogDisplayRef = React.RefObject<CatalogDisplayLaunch | undefined>;

const Stack = createNativeStackNavigator<DAppsStackParamList>();
const FEX_WEBSITE = 'https://fex.fresnica.com';

export function DAppsStackNavigator({
  catalog,
  recentHistory,
  openExternalUrl,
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
  chooseBrowserAccount,
  browserNetworks,
  dappNetworkNavigation,
}: Readonly<{
  catalog: DappCatalogPort;
  recentHistory?: DappRecentHistory;
  openExternalUrl: (url: string) => Promise<void>;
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
  chooseBrowserAccount?: (id: string) => Promise<void>;
  browserNetworks?: NetworkSettings;
  dappNetworkNavigation?: DappNetworkNavigation;
}>) {
  const reads = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const launchRef = useRef<ReturnType<typeof createCuratedSessionLaunch> | undefined>(undefined);
  if (!launchRef.current) launchRef.current = createCuratedSessionLaunch();
  const trustedLaunch = launchRef.current;
  const catalogDisplay = useRef<CatalogDisplayLaunch | undefined>(undefined);
  return (
    <Stack.Navigator initialRouteName="dapps" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="dapps">
        {({ route, navigation }) => (
          <DAppsRoute
            scannedUrl={route?.params?.scannedUrl ?? (route?.params?.confirmFex ? FEX_WEBSITE : undefined)}
            shortcutUrl={route?.params?.openFex === true ? FEX_WEBSITE : undefined}
            clearShortcut={() => navigation?.setParams?.({ openFex: undefined })}
            clearScannedUrl={() => navigation?.setParams?.({ scannedUrl: undefined, confirmFex: undefined })}
            dappNetworkNavigation={dappNetworkNavigation}
            catalog={catalog}
            recentHistory={recentHistory}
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
        <Stack.Screen name="dapp-browser">
          {({ route, navigation }) => (
            <DappBrowserRoute
              url={route.params.url}
              onVisit={recentHistory?.record}
              currentSelection={currentSelection}
              subscribeSelection={subscribeSelection}
              signTransaction={signTransaction}
              signMessage={signMessage}
              signAuthorization={signAuthorization}
              addAsset={addAsset}
              trackContract={trackContract}
              permissions={permissions}
              browserAccounts={browserAccounts}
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
  dappNetworkNavigation,
  scannedUrl,
  clearScannedUrl,
  shortcutUrl,
  clearShortcut,
  catalog,
  recentHistory,
  openExternalUrl,
  foreground,
  online,
  currentSelection,
  subscribeSelection,
  trustedLaunch,
  catalogDisplay,
}: Readonly<{
  dappNetworkNavigation?: DappNetworkNavigation;
  scannedUrl?: string;
  clearScannedUrl: () => void;
  shortcutUrl?: string;
  clearShortcut: () => void;
  catalog: DappCatalogPort;
  recentHistory?: DappRecentHistory;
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
      resumeCatalogId={resume?.catalogId}
      onResumeHandled={finishResume}
      scannedUrl={scannedUrl}
      clearScannedUrl={clearScannedUrl}
      shortcutUrl={shortcutUrl}
      clearShortcut={clearShortcut}
      catalog={catalog}
      recentHistory={recentHistory}
      openExternalUrl={openExternalUrl}
      openInApp={
        canOpenInApp
          ? (url, fromShortcut) => {
              if (!hasClassicSelection()) return false;
              // Even a manual URL identical to a curated entry has no proof.
              trustedLaunch.clear();
              catalogDisplay.current = undefined;
              navigation.navigate('dapp-browser', { url, ...(fromShortcut ? { fromFexShortcut: true } : {}) });
            }
          : undefined
      }
      openCatalogInApp={
        canMountDappWebView()
          ? (entry: DappCatalogEntry, fresh: boolean) => {
              let selected: DappPublicSelection | undefined;
              let verified = false;
              try {
                selected = currentSelection();
                verified = fresh && online && catalog.isTrustedLiveEntry?.(entry) === true;
              } catch {
                // A closed/throwing selection/catalog adapter never mints trust.
              }
              if (!selected) {
                trustedLaunch.clear();
                catalogDisplay.current = undefined;
                return false;
              }
              trustedLaunch.prepare(entry.websiteUrl, selected, verified);
              catalogDisplay.current = { entry, revision: trustedLaunch.revision() };
              navigation.navigate('dapp-browser', { url: entry.websiteUrl });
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
  onVisit,
  currentSelection,
  subscribeSelection,
  signTransaction,
  signMessage,
  signAuthorization,
  addAsset,
  trackContract,
  permissions,
  browserAccounts,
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
  const [reopened, setReopened] = useState<{ origin: string; revision: number }>();
  const [networkPicker, setNetworkPicker] = useState<{ catalogId?: string }>();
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
    const origin = trustedLaunch.consume(url, selected);
    proofRef.current = { url, revision: trustedLaunch.revision(), origin, entry };
  }
  const choices = browserAccounts?.filter(account => account.identityKind === 'classic' && !account.hidden);
  const resumeAfterNodeChange = (networkId: NetworkId, change: () => Promise<void>) =>
    networkPicker?.catalogId && dappNetworkNavigation
      ? dappNetworkNavigation.select({ catalogId: networkPicker.catalogId, networkId }, change)
      : change();
  return (
    <>
      <DappBrowserScreen
        key={reopened ? 'switched:' + reopened.origin + ':' + reopened.revision : url + ':' + proofRef.current.revision}
        url={reopened?.origin ?? url}
        catalogEntry={proofRef.current.entry}
        catalogMedia={catalogMedia}
        online={online}
        accountChoices={choices}
        onSwitchAccount={
          chooseBrowserAccount
            ? async (id, origin) => {
                await chooseBrowserAccount(id);
                setReopened(previous => ({ origin, revision: (previous?.revision ?? 0) + 1 }));
              }
            : undefined
        }
        onSwitchNetwork={browserNetworks ? catalogId => setNetworkPicker({ catalogId }) : undefined}
        active={focused && foreground}
        onClose={onClose}
        onTransportUnavailable={reopened ? undefined : onTransportUnavailable}
        onVisit={onVisit}
        shareWebsite={origin => Share.share({ message: origin })}
        currentSelection={currentSelection}
        subscribeSelection={subscribeSelection}
        signTransaction={signTransaction}
        signMessage={signMessage}
        signAuthorization={signAuthorization}
        addAsset={addAsset}
        trackContract={trackContract}
        permissions={permissions}
        requireFreshConnection={reopened !== undefined}
        trustedCatalogOrigin={reopened ? undefined : proofRef.current.origin}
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
