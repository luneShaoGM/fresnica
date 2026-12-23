import { ImageThemeSettingsScreen, ThemeSettingsScreen } from '@features/settings/ThemeSettingsScreen/ThemeSettingsScreen';
import { SessionLogsScreen } from '@features/settings/SessionLogsScreen/SessionLogsScreen';
import { Linking, Share } from 'react-native';
import { RecoveryMaterialScreen } from '@features/security/RecoveryManagement/RecoveryMaterialScreen';
import { ChangePassphraseScreen } from '@features/security/RecoveryManagement/ChangePassphraseScreen';
import { createSensitiveClipboard } from '@platform/system/sensitiveClipboard';
import { startRecoveryCaptureProtection } from '@platform/system/recoveryCaptureProtection';
import React, { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { canKeepLegacyMnemonicDraft, type PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import { prepareWatchOnlyConversion, watchOnlyConversionSigner } from '@capabilities/account/watchOnlyConversion';
import { canUpgradeWatchOnlyAccount } from '@capabilities/account/provisionAccount';
import { isAccountReadOnly } from '@capabilities/account/isAccountReadOnly';
import { moveAccount, orderAccounts } from '@capabilities/account/accountOrder';
import { recoverySigners } from '@capabilities/application-security/recoveryManagement';
import { setAccountHidden } from '@capabilities/account/accountVisibility';
import { deleteLocalAccount } from '@capabilities/account/deleteLocalAccount';
import { renameAccount } from '@capabilities/account/renameAccount';
import type { AccountRecord } from '@capabilities/account/types';
import { AddressBookScreen } from '@features/contacts/AddressBookScreen';
import { ReactNativeRequestQrScannerView } from '@platform/system/RequestQrScannerView';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';
import { AccountDetailsScreen } from '@features/accounts/AccountDetailsScreen';
import { AccountsScreen } from '@features/accounts/AccountsScreen';
import { AddAccountScreen } from '@features/accounts/AddAccountScreen';
import { SecuritySettingsScreen } from '@features/security/SecuritySettingsScreen';
import { TermsScreen } from '@features/settings/TermsScreen';
import { AboutScreen } from '@features/settings/AboutScreen';
import { LanguageSettingsScreen } from '@features/settings/LanguageSettingsScreen';
import { NetworkSettingsScreen } from '@features/settings/NetworkSettingsScreen';
import { SettingsHomeScreen } from '@features/settings/SettingsHomeScreen';
import { GeneralSettingsScreen } from '@features/settings/GeneralSettingsScreen';
import { PrivacySettingsScreen } from '@features/settings/PrivacySettingsScreen';
import { AdvancedSettingsScreen } from '@features/settings/AdvancedSettingsScreen';
import { ConnectedDappsScreen } from '@features/dapps/screens/ConnectedDappsScreen';


import { CompleteAccountBackupRoute } from './CompleteAccountBackupRoute';
import { APP_CONFIG } from '../config/appConfig';
import type { AppServices } from '../createAppServices';
import type { SettingsStackParamList } from './navigationTypes';

import { useScopedCameraIngress, type CameraPermissionScope } from './cameraPermissionResume';
import { AddAccountCameraPermissionRoute } from './AddAccountCameraPermissionRoute';

const Stack = createNativeStackNavigator<SettingsStackParamList>();
const contactScanner = { ScannerView: ReactNativeRequestQrScannerView, ingress: reactNativeRequestIngress };

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  pendingDraft?: PendingMnemonicDraft;
  deferredBackupAccountIds?: readonly string[];
  services: AppServices;
  onAccountsChanged: () => void;
  onCreatedAccountReady: (accountId: string) => void | Promise<void>;
  onSend?: (accountId: string) => void;
  onManageAssets?: (accountId: string) => void;
}>;

export function SettingsStackNavigator({
  accounts,
  pendingDraft,
  deferredBackupAccountIds,
  services,
  onAccountsChanged,
  onCreatedAccountReady,
  onSend,
  onManageAssets,
}: Props) {
  const visibleAccountCount = accounts.filter(account => !account.hidden).length;
  const draftAccount = pendingDraft ? services.onboarding.repository.getAccount(pendingDraft.accountId) : undefined;
  const orderedAccountList = orderAccounts(draftAccount
    ? [...accounts.filter(account => account.id !== draftAccount.id), draftAccount]
    : accounts);

  return (
    <Stack.Navigator initialRouteName="settings-home" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="settings-home">
        {({ navigation }) => (
          <SettingsHomeScreen
            accountCount={accounts.length}
            onOpenAccounts={() => navigation.navigate('accounts-settings')}
            onOpenAddressBook={() => navigation.navigate('address-book')}
            onOpenSecurity={() => navigation.navigate('security-settings')}
            onOpenPrivacy={() => navigation.navigate('privacy-settings')}
            onOpenConnectedDapps={() => navigation.navigate('connected-dapps')}
            onOpenGeneral={() => navigation.navigate('general-settings')}
            onOpenAdvanced={() => navigation.navigate('advanced-settings')}
            onOpenSupport={() => openSupportWebsite(navigation)}
            onOpenTerms={() => navigation.navigate('terms')}
            onOpenAbout={() => navigation.navigate('about')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="address-book">
        {({ navigation, route }) => (
          <AddressBookRoute
            key={services.contacts.network.id}
            book={services.contacts}
            scanner={contactScanner}
            initialAdd={route.params?.resumeAddContact === true}
            onBack={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="general-settings">
        {({ navigation }) => (
          <GeneralSettingsRoute
            quotes={services.xlmQuotes}
            onBack={() => navigation.goBack()}
            onOpenLanguage={() => navigation.navigate('language-settings')}
            onOpenTheme={() => navigation.navigate('theme-settings')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="advanced-settings">
        {({ navigation }) => (
          <AdvancedSettingsScreen
            appVersion={APP_CONFIG.appVersion}
            sessionId={services.diagnostics.sessionId}
            settings={services.networkSettings}
            onBack={() => navigation.goBack()}
            onOpenNetwork={() => navigation.navigate('network-settings')}
            onOpenLogs={() => navigation.navigate('session-logs')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="theme-settings" listeners={{ beforeRemove: () => services.themeImageSelection?.cancel() }}>
        {({ navigation }) => (
          <ThemeSettingsRoute selection={services.themeImageSelection} onBack={() => navigation.goBack()}
            onOpenImageTheme={() => navigation.navigate('image-theme-settings')} />
        )}
      </Stack.Screen>
      <Stack.Screen name="image-theme-settings" listeners={{ beforeRemove: () => services.themeImageSelection?.cancel() }}>
        {({ navigation }) => (
          <ImageThemeRoute selection={services.themeImageSelection} onBack={() => navigation.goBack()} />
        )}
      </Stack.Screen>
      <Stack.Screen name="session-logs">
        {({ navigation }) =>
          services.networkSettings ? (
            <SessionLogsRoute
              source={services.diagnostics}
              sessionId={services.diagnostics.sessionId}
              settings={services.networkSettings}
              onBack={() => navigation.goBack()}
            />
          ) : null
        }
      </Stack.Screen>
      <Stack.Screen name="accounts-settings">
        {({ navigation }) => (
          <AccountsRoute
            accounts={orderedAccountList}
            copyPublicText={services.copyPublicText}
            deferredBackupAccountIds={deferredBackupAccountIds}
            pendingBackup={draftAccount ? {
              accountId: draftAccount.id,
              onOpen: () => navigation.navigate('complete-account-backup', { accountId: draftAccount.id }),
            } : undefined}
            isWatchOnlyAccount={services.onboarding.repository.isWatchOnly}
            onBack={() => navigation.goBack()}
            onOpenAccount={accountId => navigation.navigate('account-details', { accountId })}
            onAddAccount={() => navigation.navigate('add-account')}
            onMoveAccount={(accountId, direction) => {
              moveAccount(services.accountManagement, accountId, direction);
              onAccountsChanged();
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="account-details">
        {({ navigation, route }) => {
          const account = requireAccount(accounts, route.params.accountId);
          const readOnly = () => isAccountReadOnly(account.identityKind, !services.onboarding.repository.isWatchOnly(account.id));
          const canOpenSend = () => !account.hidden && account.networkId === services.send.network.id && !readOnly();
          const recovery = services.recoveryManagement;
          const protection = recovery?.wholeTransactionProtection;
          const prepareConversion = recovery && protection && watchOnlyConversionSigner(recovery.repository, account)
            ? () => prepareWatchOnlyConversion({
              ...recovery,
              wholeTransactionProtection: protection,
              revokeDappAccess: id => services.accountManagement.dappPermissions.revokeAccount(id),
            }, account) : undefined;
          const protectsLegacyBackup = !account.hidden && !!pendingDraft &&
            !canKeepLegacyMnemonicDraft(services.onboarding.repository, account.id);
          const canOpenAssets = () => !account.hidden && account.networkId === services.trustline.network.id;
          return (
            <AccountDetailsRoute
              account={account}
              copyPublicText={services.copyPublicText}
              readOnly={readOnly()}
              prepareWatchOnlyConversion={prepareConversion}
              onConverted={onAccountsChanged}
              canHide={account.hidden || visibleAccountCount > 1}
              protectsLegacyBackup={protectsLegacyBackup}
              onCompleteBackup={deferredBackupAccountIds?.includes(account.id)
                ? () => navigation.navigate('complete-account-backup', { accountId: account.id }) : undefined}
              onOpenRecovery={services.recoveryManagement && recoverySigners(services.recoveryManagement.repository, account.id).length > 0 ? () => navigation.navigate('recovery-material', { accountId: account.id }) : undefined}
              onUpgradeWatchOnly={account.networkId === services.onboarding.networkId &&
                canUpgradeWatchOnlyAccount(services.onboarding.repository, account)
                ? () => navigation.navigate('upgrade-watch-only', {
                    id: account.id, address: account.address, networkId: account.networkId,
                  }) : undefined}
              onBack={() => navigation.goBack()}
              onRename={label => {
                renameAccount(services.accountManagement, account.id, label);
                onAccountsChanged();
              }}
              onToggleHidden={() => {
                setAccountHidden(services.accountManagement, account.id, !account.hidden);
                onAccountsChanged();
              }}
              onDelete={() => {
                deleteLocalAccount(services.accountManagement, account.id);
                navigation.popToTop();
                onAccountsChanged();
              }}
              onSend={onSend && canOpenSend() ? () => {
                if (canOpenSend()) onSend(account.id);
              } : undefined}
              onManageAssets={onManageAssets && canOpenAssets() ? () => {
                if (canOpenAssets()) onManageAssets(account.id);
              } : undefined}
            />
          );
        }}
      </Stack.Screen>
      <Stack.Screen name="complete-account-backup" options={{ gestureEnabled: false }}>
        {({ navigation, route }) => (
          <CompleteAccountBackupRoute
            accountId={route.params.accountId}
            expectedLegacy={pendingDraft}
            dependencies={services.onboarding}
            navigation={navigation}
            onAccountsChanged={onAccountsChanged}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="upgrade-watch-only" options={{ gestureEnabled: false }}>
        {({ navigation, route }) => (
          <AddAccountScreen
            dependencies={services.onboarding}
            watchOnlyUpgradeTarget={route.params}
            onAccountPersisted={onAccountsChanged}
            onCreatedAccountReady={() => navigation.goBack()}
            onWatchOnlyComplete={() => navigation.goBack()}
            onCancel={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="add-account" options={{ gestureEnabled: false }}>
        {({ navigation, route }) => (
          <AddAccountCameraPermissionRoute
            dependencies={services.onboarding}
            cameraOrigin="settings-watch-only"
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
              navigation.goBack();
            }}
            onWatchOnlyComplete={() => {
              navigation.goBack();
              onAccountsChanged();
            }}
            onCancel={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="security-settings">
        {({ navigation }) => <SecuritySettingsRoute settings={services.securitySettings} networkSettings={services.networkSettings} applicationSession={services.applicationSession} onClose={() => navigation.goBack()} onChangePassphrase={services.recoveryManagement ? () => navigation.navigate('change-passphrase') : undefined} />}
      </Stack.Screen>
      <Stack.Screen name="recovery-material">
        {({ navigation, route }) => {
          const account = requireAccount(accounts, route.params.accountId);
          return services.recoveryManagement ? (
            <RecoveryMaterialRoute
              dependencies={services.recoveryManagement}
              account={account}
              onBack={() => navigation.goBack()}
            />
          ) : null;
        }}
      </Stack.Screen>
      <Stack.Screen name="change-passphrase">
        {({ navigation }) => services.recoveryManagement ? <ChangePassphraseRoute dependencies={services.recoveryManagement} onBack={() => navigation.goBack()} onChanged={() => { if (!services.applicationSession) navigation.goBack(); }} /> : null}
      </Stack.Screen>
      <Stack.Screen name="privacy-settings">
        {({ navigation }) => (
          <PrivacySettingsScreen
            settings={services.networkSettings}
            dappLogosAvailable={services.dappCatalog.publicMedia?.available}
            onBack={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="connected-dapps">
        {({ navigation }) => (
          <ConnectedDappsScreen
            catalog={services.dappCatalog}
            permissions={services.dappPermissions}
            networkId={services.networkProfile.id}
            accounts={accounts}
            onBack={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="network-settings">
        {({ navigation }) => (
          <NetworkSettingsScreen
            monitor={services.nodeReadSession}
            settings={services.networkSettings}
            network={{
              id: services.networkProfile.id,
              horizonUrl: services.networkProfile.horizonUrl,
              isMainnet: services.networkProfile.isMainnet,
            }}
            onBack={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="language-settings">
        {({ navigation }) => <LanguageSettingsScreen onBack={() => navigation.goBack()} />}
      </Stack.Screen>
      <Stack.Screen name="terms">{({ navigation }) => <TermsScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
      <Stack.Screen name="support-unavailable">
        {({ navigation }) => <TermsScreen onBack={() => navigation.goBack()} supportError onRetrySupport={() => openSupportWebsite(navigation)} />}
      </Stack.Screen>
      <Stack.Screen name="about">
        {({ navigation }) => (
          <AboutScreen
            appName={APP_CONFIG.appName}
            appVersion={APP_CONFIG.appVersion}
            onBack={() => navigation.goBack()}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

function AccountsRoute(props: React.ComponentProps<typeof AccountsScreen>) {
  const active = useIsFocused();
  return <AccountsScreen {...props} active={active} />;
}

function AccountDetailsRoute(props: React.ComponentProps<typeof AccountDetailsScreen>) {
  const active = useIsFocused();
  return <AccountDetailsScreen {...props} active={active} />;
}

function AddressBookRoute(props: React.ComponentProps<typeof AddressBookScreen>) {
  const active = useIsFocused();
  const networkId = props.book.network.id;
  const scope = useMemo((): CameraPermissionScope => ({ kind: 'add-contact', networkId }), [networkId]);
  const ingress = useScopedCameraIngress(props.scanner?.ingress, scope);
  const addScanner = useMemo(() => props.scanner && ingress ? { ...props.scanner, ingress } : undefined,
    [props.scanner, ingress]);
  return <AddressBookScreen {...props} active={active} addScanner={addScanner} />;
}

function requireAccount(accounts: readonly AccountRecord[], accountId: string): AccountRecord {
  const account = accounts.find(candidate => candidate.id === accountId);
  if (!account) {
    throw new Error('account-not-found');
  }
  return account;
}

// A delayed browser failure must not reopen a settings route after it loses focus.
export function openSupportWebsite(
  navigation: Readonly<{
    isFocused: () => boolean;
    addListener: (event: 'blur', callback: () => void) => () => void;
    navigate: (screen: 'support-unavailable') => void;
  }>,
) {
  let active = true;
  const unsubscribe = navigation.addListener('blur', () => {
    active = false;
  });
  Linking.openURL('https://fchain.io/')
    .catch(() => {
      if (active && navigation.isFocused()) {
        navigation.navigate('support-unavailable');
      }
    })
    .finally(unsubscribe);
}

function ThemeSettingsRoute(props: Omit<React.ComponentProps<typeof ThemeSettingsScreen>, 'active'>) {
  const active = useIsFocused();
  return <ThemeSettingsScreen active={active} {...props} />;
}
function ImageThemeRoute(props: Omit<React.ComponentProps<typeof ImageThemeSettingsScreen>, 'active'>) {
  const active = useIsFocused();
  return <ImageThemeSettingsScreen active={active} {...props} />;
}
const shareSessionLogs = async (message: string) => {
  await Share.share({ message });
};
function SessionLogsRoute(props: Omit<React.ComponentProps<typeof SessionLogsScreen>, 'share' | 'active'>) {
  const active = useIsFocused();
  return <SessionLogsScreen {...props} active={active} share={shareSessionLogs} />;
}

function GeneralSettingsRoute(props: Omit<React.ComponentProps<typeof GeneralSettingsScreen>, 'active'>) {
  const active = useIsFocused();
  return <GeneralSettingsScreen {...props} active={active} />;
}

function RecoveryMaterialRoute(props: Omit<React.ComponentProps<typeof RecoveryMaterialScreen>, 'active' | 'clipboard' | 'startCaptureProtection'>) {
  const active = useIsFocused();
  const clipboard = useMemo(() => createSensitiveClipboard(), []);
  return <RecoveryMaterialScreen {...props} active={active} clipboard={clipboard} startCaptureProtection={startRecoveryCaptureProtection} />;
}
function ChangePassphraseRoute(props: Omit<React.ComponentProps<typeof ChangePassphraseScreen>, 'active'>) {
  const active = useIsFocused();
  return <ChangePassphraseScreen {...props} active={active} />;
}

const noSecuritySubscription = () => () => {};
function SecuritySettingsRoute({ networkSettings, applicationSession, ...props }: React.ComponentProps<typeof SecuritySettingsScreen> & { networkSettings?: AppServices['networkSettings']; applicationSession?: AppServices['applicationSession'] }) {
  const active = useIsFocused();
  const developerMode = useSyncExternalStore(networkSettings?.subscribe ?? noSecuritySubscription, () => networkSettings?.getSnapshot().preferences.developerMode === true);
  const passphraseChanged = useSyncExternalStore(applicationSession?.subscribe ?? noSecuritySubscription,
    () => applicationSession?.getSnapshot().passphraseChanged === true);
  useEffect(() => {
    if (!active || !passphraseChanged || !applicationSession) return;
    const timeout = setTimeout(applicationSession.clearPassphraseNotice, 5000);
    return () => clearTimeout(timeout);
  }, [active, applicationSession, passphraseChanged]);
  return <SecuritySettingsScreen {...props} active={active} developerMode={developerMode} passphraseChanged={passphraseChanged} />;
}
