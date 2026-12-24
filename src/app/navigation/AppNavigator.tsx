import { PublicQrGalleryHost } from '../../features/contacts/PublicQrGalleryHost';
import { EmbeddedPublicQrGalleryView, EmbeddedRecoveryQrGalleryView } from '@platform/system/embeddedPublicQrGallery';
import { createSelectRouteSignal, SelectRouteSignal } from '@ui/components/SelectField/SelectOverlay';
import { AccountAvatarContext } from '@features/contacts/accountAvatarContext';
import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, Text, View} from 'react-native';
import { lockFrostSurface, type LockFrostSurfaceId } from '@ui/components/Screen/lockFrostSurface';
import {DefaultTheme, NavigationContainer, type NavigationContainerRef} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {OnboardingScreen} from '@features/onboarding/OnboardingScreen';
import {PendingMnemonicBackupScreen} from '@features/onboarding/PendingMnemonicBackupScreen';
import {RequestDeepLinkScreen} from '@features/request/RequestDeepLinkScreen';
import {SendFlowScreen} from '@features/send/SendFlowScreen';
import { ReactNativeRequestQrScannerView } from '@platform/system/RequestQrScannerView';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';
import {useAppTheme, useThemedStyles, type AppTheme} from '@ui/theme';

import type { AccountRecord } from '../../capabilities/account/types';
import { recheckRequestPayer, type RequestPayer, type RequestPayerBlockedReason } from '../../capabilities/request/requestPayers';
import {useLocalization} from '../../locale';
import type {AppRuntimeState} from '../runtimeState';
import type {RequestDeepLinkResolved} from '../requestDeepLinkRouting';
import {createStyles} from './AppNavigator.styles';
import {NetworkSettingsScreen} from '@features/settings/NetworkSettingsScreen';
import { CameraPermissionResumeContext, createCameraScanHandoff, cameraPermissionInitialState, cameraPermissionScopeIsCurrent, type CameraPermissionScope, type CameraPermissionResume } from './cameraPermissionResume';
import type { DappNetworkNavigation } from './dappNetworkResume';
import {MainTabsNavigator} from './MainTabsNavigator';
import { resolvePreferredVisibleAccountId, selectPersistedAccountAndDefault } from './accountSelection';
import type {RootStackParamList} from './navigationTypes';
import { captureForegroundDestination, foregroundInitialState, type ForegroundResume } from './foregroundResume';
import { captureLockDestination, lockDestinationInitialState, type LockResume } from './lockDestination';
import { ordinarySendRouteKey, sendReviewResumeInitialState, SendReviewResumeContext, type SendReviewResume } from './sendReviewResume';
import { canMountDappWebView } from '../../platform/dapp-browser/browserAvailability';

const RootStack = createNativeStackNavigator<RootStackParamList>();

type Props = Readonly<{
  foregroundResume?: ForegroundResume;
  lockResume?: LockResume;
  sendReviewResume?: SendReviewResume;
  cameraPermissionResume?: CameraPermissionResume;
  onLockSurface?: (source?: LockFrostSurfaceId) => void;
  runtime: AppRuntimeState;
  onRefreshBootstrap: () => void;
  deepLink?: RequestDeepLinkResolved;
  dappNetworkNavigation?: DappNetworkNavigation;
  onDismissDeepLink: () => void;
  onRetryDeepLink?: () => void;
  captureDeepLinkSession?: (request: RequestDeepLinkResolved, bindReadSnapshot: boolean) => () => boolean;
}>;

export function AppNavigator({
  runtime,
  onLockSurface,
  foregroundResume,
  lockResume,
  sendReviewResume,
  cameraPermissionResume,
  onRefreshBootstrap,
  deepLink,
  onDismissDeepLink,
  onRetryDeepLink,
  captureDeepLinkSession,
  dappNetworkNavigation,
}: Props) {
  const selectRouteSignal = useMemo(createSelectRouteSignal, []);
  const navigation = useRef<NavigationContainerRef<RootStackParamList>>(null);
  const sendRouteKey = useRef<string | undefined>(undefined);
  // Freeze only the initial draft for this navigator. A restored payload is
  // attached exclusively to its synthesized route with the explicit resume flag.
  const sendDraft = useRef(sendReviewResume?.destination).current;
  const permissionReturn = useRef(cameraPermissionResume?.returned).current;
  const cameraHandoff = useMemo(() => createCameraScanHandoff(permissionReturn), [permissionReturn]);
  const updateLockSurface = () => {
    const route = navigation.current?.getCurrentRoute()?.name;
    onLockSurface?.(route && Object.prototype.hasOwnProperty.call(lockFrostSurface, route)
      ? lockFrostSurface[route as keyof typeof lockFrostSurface]
      : undefined);
  };
  const appTheme = useAppTheme();
  const navigationTheme = useMemo(() => createNavigationTheme(appTheme), [appTheme]);
  const [continuedDeepLink, setContinuedDeepLink] =
    useState<Readonly<{ request: RequestDeepLinkResolved; account: AccountRecord }>>();
  const dismissDeepLink = () => {
    setContinuedDeepLink(undefined);
    onDismissDeepLink();
  };

  const canResume = runtime.kind === 'ready' && runtime.bootstrap.kind === 'ready' &&
    runtime.services.networkSettings?.getSnapshot().preferences.selectionConfirmed !== false &&
    deepLink === undefined && !dappNetworkNavigation?.resume;
  const captureLock = lockResume?.capture;
  useLayoutEffect(() => {
    if (!canResume) captureLock?.(undefined);
  }, [canResume, captureLock]);
  // Do not reconcile a new network through the native stack that is being detached.
  if (runtime.kind !== 'ready') return <BootstrapScreen runtime={runtime} />;

  const destination = canResume ? foregroundResume?.destination : undefined;
  const lockDestination = canResume ? lockResume?.destination : undefined;
  const sendDestination = canResume ? sendDraft : undefined;
  const sendAccount = sendDestination && runtime.bootstrap.kind === 'ready' &&
    sendDestination.networkId === runtime.services.send.network.id &&
    runtime.bootstrap.accounts.find(account => account.id === sendDestination.routeAccountId &&
      account.networkId === sendDestination.networkId && !account.hidden && account.identityKind === 'classic');
  const cameraInitialState = canResume && permissionReturn && runtime.bootstrap.kind === 'ready' &&
    validCameraPermissionScope(runtime, permissionReturn.scope)
      ? cameraPermissionInitialState(permissionReturn)
      : undefined;
  const initialState = cameraInitialState
    ? cameraInitialState
    : sendAccount
    ? sendReviewResumeInitialState(sendAccount.id)
    : destination && (destination.kind !== 'fex' || canMountDappWebView())
    ? foregroundInitialState(destination)
    : lockDestination ? lockDestinationInitialState(lockDestination) : undefined;

  const routes = (
    <AccountAvatarContext.Provider value={runtime.services.accountAvatars}>
      <NavigationContainer
        ref={navigation}
        theme={navigationTheme}
        initialState={initialState}
        onReady={() => {
          if (permissionReturn) cameraPermissionResume?.retire();
          updateLockSurface();
          captureLock?.(canResume ? captureLockDestination(navigation.current?.getRootState()) : undefined);
          // A higher-priority route or unavailable WebView can replace a saved
          // destination without an initial state-change event.
          if (!initialState) foregroundResume?.capture(undefined);
          if (sendReviewResume) {
            sendRouteKey.current = canResume ? ordinarySendRouteKey(navigation.current?.getRootState()) : undefined;
            sendReviewResume.capture(undefined);
          }
        }}
        onStateChange={state => {
          cameraHandoff.retire();
          selectRouteSignal.dismiss();
          if (sendReviewResume) {
            const next = canResume ? ordinarySendRouteKey(state) : undefined;
            if (next === undefined || next !== sendRouteKey.current) sendReviewResume.capture(undefined);
            sendRouteKey.current = next;
          }
          updateLockSurface();
          foregroundResume?.capture(canResume ? captureForegroundDestination(state) : undefined);
          captureLock?.(canResume ? captureLockDestination(state) : undefined);
        }}
      >
        <RootStack.Navigator screenOptions={{headerShown: false, animation: 'none'}}>
          {renderRootScreen(
            runtime,
            onRefreshBootstrap,
            deepLink,
            dismissDeepLink,
            async payer => {
              if (deepLink?.kind !== 'ready' || !deepLink.payers.includes(payer)) return;
              const isCurrent = captureDeepLinkSession?.(deepLink, true);
              if (!isCurrent?.()) return;
              const result = await recheckRequestPayer(runtime.services.send, deepLink.intent, payer, isCurrent);
              if (!isCurrent()) return;
              if (result?.kind === 'blocked') return result.reason;
              if (result?.kind === 'ready') setContinuedDeepLink({ request: deepLink, account: result.account });
            },
            onRetryDeepLink ?? (() => undefined),
            continuedDeepLink?.request === deepLink ? continuedDeepLink?.account : undefined,
            captureDeepLinkSession,
            dappNetworkNavigation,
          )}
          <RootStack.Screen name="locked" component={LockedPlaceholderScreen} />
        </RootStack.Navigator>
      </NavigationContainer>
    </AccountAvatarContext.Provider>
  );
  return (
    <SelectRouteSignal.Provider value={selectRouteSignal}>
      <SendReviewResumeContext.Provider value={sendReviewResume ? {
        ...sendReviewResume, destination: sendAccount ? sendDestination : undefined,
      } : undefined}>
        <CameraPermissionResumeContext.Provider value={cameraPermissionResume && {
          ...cameraPermissionResume,
          claimScan: cameraInitialState ? cameraHandoff.claim : undefined,
        }}>
          {EmbeddedPublicQrGalleryView ? (
            <PublicQrGalleryHost GalleryView={EmbeddedPublicQrGalleryView} RecoveryView={EmbeddedRecoveryQrGalleryView}>{routes}</PublicQrGalleryHost>
          ) : routes}
        </CameraPermissionResumeContext.Provider>
      </SendReviewResumeContext.Provider>
    </SelectRouteSignal.Provider>
  );
}

function validCameraPermissionScope(
  runtime: Extract<AppRuntimeState, { kind: 'ready' }>,
  scope: CameraPermissionScope,
) {
  if (runtime.bootstrap.kind !== 'ready') return false;
  const { accounts } = runtime.bootstrap;
  const networkId = runtime.services.send.network.id;
  try {
    const preferred = 'accountId' in scope ? runtime.services.accountSelectionPreferences.getDefaultAccountId(networkId) : undefined;
    return cameraPermissionScopeIsCurrent(scope, {
      networkId, accounts, selectedAccountId: resolvePreferredVisibleAccountId(accounts, networkId, preferred),
      isWatchOnly: id => runtime.services.send.repository.isWatchOnly(id),
    });
  } catch {
    return false;
  }
}

function createNavigationTheme(theme: AppTheme) {
  return {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      primary: theme.colors.actionPrimary,
      background: theme.colors.background,
      card: theme.colors.surface,
      text: theme.colors.textPrimary,
      border: theme.colors.border,
      notification: theme.colors.negative,
    },
  };
}

function renderRootScreen(
  runtime: AppRuntimeState,
  onRefreshBootstrap: () => void,
  deepLink: RequestDeepLinkResolved | undefined,
  onDismissDeepLink: () => void,
  onContinueDeepLink: (payer: RequestPayer) => Promise<RequestPayerBlockedReason | undefined>,
  onRetryDeepLink: () => void,
  continuedAccount: AccountRecord | undefined,
  captureDeepLinkSession: Props['captureDeepLinkSession'],
  dappNetworkNavigation?: DappNetworkNavigation,
) {
  if (runtime.kind !== 'ready') {
    return (
      <RootStack.Screen name="bootstrap">
        {() => <BootstrapScreen runtime={runtime} />}
      </RootStack.Screen>
    );
  }

  const settings = runtime.services.networkSettings;
  const needsNetworkSetup = settings?.getSnapshot().preferences.selectionConfirmed === false;
  const bootstrap = needsNetworkSetup && runtime.bootstrap.kind === 'ready' && runtime.bootstrap.pendingDraft
    ? { kind: 'pending-mnemonic-backup' as const, ...runtime.bootstrap.pendingDraft }
    : runtime.bootstrap;
  if (bootstrap.kind !== 'pending-mnemonic-backup' && needsNetworkSetup && settings) {
    return (
      <RootStack.Screen name="network-setup">
        {() => <NetworkSettingsScreen network={runtime.services.networkProfile} monitor={runtime.services.nodeReadSession} settings={settings} showBack={false} onBack={() => undefined} />}
      </RootStack.Screen>
    );
  }
  if (bootstrap.kind === 'ready' && deepLink !== undefined) {
    const source = continuedAccount && bootstrap.accounts.find(
      account => account.id === continuedAccount.id && account.address === continuedAccount.address &&
        account.networkId === runtime.services.send.network.id && account.identityKind === 'classic' && !account.hidden,
    );
    return (
      <RootStack.Screen name="request-deep-link">
        {() =>
          deepLink.kind === 'ready' && source !== undefined ? (
            <SendFlowScreen
              account={source}
              dependencies={runtime.services.send}
              copyPublicText={runtime.services.copyPublicText}
              openExternalUrl={runtime.services.externalUrl.open}
              captureSession={() => {
                const accountId = source.id;
                const networkId = runtime.services.send.network.id;
                const ownsRequest = captureDeepLinkSession?.(deepLink, false);
                return () => {
                  if (!ownsRequest?.()) return false;
                  try {
                    const account = runtime.services.send.repository.getAccount(accountId);
                    return !!account && !account.hidden && account.address === source.address &&
                      account.identityKind === source.identityKind && account.networkId === networkId;
                  } catch {
                    return false;
                  }
                };
              }}
              contacts={runtime.services.contacts}
              destinationAccounts={bootstrap.accounts}
              scanner={{ ScannerView: ReactNativeRequestQrScannerView, ingress: reactNativeRequestIngress }}
              requestIntent={deepLink.intent}
              onDone={onDismissDeepLink}
            />
          ) : (
            <RequestDeepLinkScreen
              state={
                continuedAccount && deepLink.kind === 'ready'
                  ? {kind: 'blocked', reason: 'account-ineligible'}
                  : deepLink
              }
              onClose={onDismissDeepLink}
              onRetry={onRetryDeepLink}
              onContinue={onContinueDeepLink}
            />
          )
        }
      </RootStack.Screen>
    );
  }
  if (bootstrap.kind === 'onboarding') {
    return (
      <RootStack.Screen name="onboarding">
        {() => (
          <OnboardingScreen
            dependencies={runtime.services.onboarding}
            onComplete={onRefreshBootstrap}
          />
        )}
      </RootStack.Screen>
    );
  }

  if (bootstrap.kind === 'pending-mnemonic-backup') {
    return (
      <RootStack.Screen name="onboarding">
        {() => (
          <PendingMnemonicBackupScreen
            dependencies={runtime.services.onboarding}
            securityDependencies={runtime.services.security}
            signerId={bootstrap.signerId}
            draft={bootstrap}
            onDiscarded={onRefreshBootstrap}
            onComplete={() => {
              try {
                selectPersistedAccountAndDefault(
                  runtime.services.onboarding.repository,
                  bootstrap.accountId,
                  runtime.services.onboarding.repository.getAccount(bootstrap.accountId)?.networkId ??
                    runtime.services.onboarding.networkId,
                  runtime.services.accountSelectionPreferences,
                );
              } catch (error) {
                runtime.services.diagnostics.warn('default-account-persistence-failed', {
                  details: {
                    networkId: runtime.services.onboarding.networkId,
                    accountId: bootstrap.accountId,
                    error,
                  },
                });
                throw new Error('default-account-persistence-failed');
              }
              onRefreshBootstrap();
            }}
          />
        )}
      </RootStack.Screen>
    );
  }

  return (
    <RootStack.Screen name="main">
      {() => (
        <MainTabsNavigator
          accounts={bootstrap.accounts}
          pendingDraft={bootstrap.pendingDraft}
          deferredBackupAccountIds={bootstrap.deferredBackupAccountIds}
          dappNetworkNavigation={dappNetworkNavigation}
          services={runtime.services}
          onAccountsChanged={onRefreshBootstrap}
        />
      )}
    </RootStack.Screen>
  );
}

function BootstrapScreen({runtime}: Readonly<{runtime: Exclude<AppRuntimeState, {kind: 'ready'}>}>) {
  const {t} = useLocalization();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);

  if (runtime.kind === 'loading') {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.colors.actionPrimaryPressed} />
        <Text style={styles.message}>{t('app.opening')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.centered}>
      <Text style={styles.errorTitle}>{t('app.startErrorTitle')}</Text>
      <Text style={styles.message}>{runtime.message ?? t('app.unknownStartError')}</Text>
    </View>
  );
}

function LockedPlaceholderScreen() {
  const {t} = useLocalization();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.centered}>
      <Text style={styles.errorTitle}>{t('lock.title')}</Text>
      <Text style={styles.message}>{t('lock.blocked')}</Text>
    </View>
  );
}
