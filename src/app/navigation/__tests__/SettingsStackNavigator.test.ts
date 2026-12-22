import { resolveOnboardingBootstrap } from '@features/onboarding/onboardingBootstrap';
import type { WatchOnlyConversion } from '@capabilities/account/watchOnlyConversion';
import { createWholeTransactionProtectionGate } from '@capabilities/application-security/wholeTransactionProtectionGate';
import { InMemoryAccountSignerRepository } from '@platform/persistence/memory/InMemoryAccountSignerRepository';
import React from 'react';
import { defaultTheme } from '@ui/theme';
import type { AppServices } from '../../createAppServices';
import type { AccountRecord } from '@capabilities/account/types';
import { SettingsStackNavigator } from '../SettingsStackNavigator';
import { CompleteAccountBackupRoute } from '../CompleteAccountBackupRoute';
import { APP_CONFIG } from '../../config/appConfig';
import { PendingMnemonicBackupScreen } from '@features/onboarding/PendingMnemonicBackupScreen';
import { SettingsHomeScreen } from '@features/settings/SettingsHomeScreen';
import { PrivacySettingsScreen } from '@features/settings/PrivacySettingsScreen';
import { AdvancedSettingsScreen } from '@features/settings/AdvancedSettingsScreen';
import { NetworkSettingsScreen } from '@features/settings/NetworkSettingsScreen';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';

jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({ Navigator: 'Navigator', Screen: 'Screen' }),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@platform/system/RequestQrScannerView', () => ({ ReactNativeRequestQrScannerView: () => null }));
jest.mock('@platform/system/requestIngress', () => ({
  reactNativeRequestIngress: {
    checkCameraPermission: jest.fn(),
    requestCameraPermission: jest.fn(),
    openCameraSettings: jest.fn(),
  },
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null, Screen: () => null }));
jest.mock('@features/accounts/AccountDetailsScreen', () => ({ AccountDetailsScreen: () => null }));
jest.mock('@features/accounts/AccountsScreen', () => ({ AccountsScreen: () => null }));
jest.mock('@features/accounts/AddAccountScreen', () => ({ AddAccountScreen: () => null }));
jest.mock('@features/security/SecuritySettingsScreen', () => ({ SecuritySettingsScreen: () => null }));
jest.mock('@features/settings/LanguageSettingsScreen', () => ({ LanguageSettingsScreen: () => null }));
type ScreenProps = {
  onOpenGeneral?: () => void;
  onOpenPrivacy?: () => void;
  onOpenAdvanced?: () => void;
  onOpenLanguage?: () => void;
  onOpenImageTheme?: () => void;
  onOpenNetwork?: () => void;
  onBack?: () => void;
  selection?: unknown;
  settings?: unknown;
  dappLogosAvailable?: boolean;
  monitor?: unknown;
  network?: unknown;
  book?: unknown;
  scanner?: unknown;
};
it('wires Settings→General→Language and Settings→Advanced→Network with the live session and back history', () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const services = {
    diagnostics: { sessionId: 'test-session' },
    themeImageSelection: { cancel: jest.fn() },
    dappCatalog: { publicMedia: { available: true } },
    networkSettings: {},
    nodeReadSession: {},
    contacts: { network: { id: 'stellar-mainnet' } },
    networkProfile: { id: 'stellar-mainnet', horizonUrl: 'https://chosen.example', isMainnet: true },
  } as unknown as AppServices;
  const root = SettingsStackNavigator({
    accounts: [],
    services,
    onAccountsChanged: jest.fn(),
    onCreatedAccountReady: jest.fn(),
    onSend: jest.fn(),
    onManageAssets: jest.fn(),
  });
  type RouteProps = {
    name: string;
    children: (context: { navigation: typeof navigation; route: { params?: undefined } }) => React.ReactElement<ScreenProps>;
  };
  const screens = React.Children.toArray(root.props.children).filter((node): node is React.ReactElement<RouteProps> =>
    React.isValidElement<RouteProps>(node),
  );
  const screen = (name: string) => {
    const route = screens.find(node => node.props.name === name);
    if (!route) throw new Error('missing route: ' + name);
    return route.props.children({ navigation, route: {} });
  };
  const addressBook = screen('address-book');
  expect(addressBook.props.book).toBe(services.contacts);
  expect(addressBook.props.scanner).toMatchObject({
    ScannerView: expect.any(Function),
    ingress: reactNativeRequestIngress,
  });
  const home = screen('settings-home');
  expect(home.type).toBe(SettingsHomeScreen);
  home.props.onOpenPrivacy?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('privacy-settings');
  const privacy = screen('privacy-settings');
  expect(privacy.type).toBe(PrivacySettingsScreen);
  expect(privacy.props.settings).toBe(services.networkSettings);
  expect(privacy.props.dappLogosAvailable).toBe(true);
  home.props.onOpenGeneral?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('general-settings');
  const theme = screen('theme-settings');
  theme.props.onOpenImageTheme?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('image-theme-settings');
  expect(screen('image-theme-settings').props.selection).toBe(services.themeImageSelection);
  const general = screen('general-settings');
  expect(general.type).toEqual(expect.any(Function));
  general.props.onOpenLanguage?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('language-settings');
  general.props.onBack?.();
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  home.props.onOpenAdvanced?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('advanced-settings');
  const advanced = screen('advanced-settings');
  expect(advanced.type).toBe(AdvancedSettingsScreen);
  expect(advanced.props.settings).toBe(services.networkSettings);
  advanced.props.onOpenNetwork?.();
  expect(navigation.navigate).toHaveBeenLastCalledWith('network-settings');
  const network = screen('network-settings');
  expect(network.type).toBe(NetworkSettingsScreen);
  expect(network.props).toMatchObject({
    settings: services.networkSettings,
    monitor: services.nodeReadSession,
    network: services.networkProfile,
  });
  network.props.onBack?.();
  expect(navigation.goBack).toHaveBeenCalledTimes(2);
  expect(screen('session-logs').props).toMatchObject({ sessionId: 'test-session', source: services.diagnostics });
  expect(screen('about').props).toMatchObject({ appVersion: APP_CONFIG.appVersion });
  expect(root.props.initialRouteName).toBe('settings-home');
});

it.each(['native-back', 'background-gate'] as const)(
  'handles pending selection on %s without relying on blur',
  async removal => {
    const { createThemeImageSelection } =
      require('@capabilities/preferences/createThemeImageSelection') as typeof import('@capabilities/preferences/createThemeImageSelection');
    const { createGeneralPreferences } =
      require('@capabilities/preferences/generalPreferences') as typeof import('@capabilities/preferences/generalPreferences');
    const save = jest.fn(),
      cancelPalette = jest.fn();
    const preferences = createGeneralPreferences({ load: () => undefined, save });
    let foreground = true;
    let accessChanged = () => {};
    let finish!: (palette: { primary: string; secondary: string }) => void;
    const selection = createThemeImageSelection({
      preferences,
      pickPalette: () =>
        new Promise(resolve => {
          finish = resolve;
        }),
      cancelPalette,
      getAccess: () => ({ foreground, locked: false }),
      subscribeAccess: listener => {
        accessChanged = listener;
        return () => {};
      },
      assertOpen: () => {},
    });
    const root = SettingsStackNavigator({
      accounts: [],
      services: { diagnostics: { sessionId: 'fixture' }, themeImageSelection: selection } as unknown as AppServices,
      onAccountsChanged: jest.fn(),
      onCreatedAccountReady: jest.fn(),
      onSend: jest.fn(),
      onManageAssets: jest.fn(),
    });
    type Route = { name: string; listeners?: { beforeRemove(): void } };
    const route = React.Children.toArray(root.props.children).find(
      node => React.isValidElement<Route>(node) && node.props.name === 'image-theme-settings',
    ) as React.ReactElement<Route>;
    const pending = selection.start();
    // Native-stack removal emits beforeRemove even when the screen never receives blur.
    // Gate teardown removes the navigation tree without a navigation removal action.
    if (removal === 'native-back') route.props.listeners!.beforeRemove();
    else {
      foreground = false;
      accessChanged();
    }
    finish({ primary: defaultTheme.colors.primary, secondary: defaultTheme.colors.secondary });
    await pending;
    expect(save).not.toHaveBeenCalled();
    if (removal === 'background-gate') {
      expect(cancelPalette).not.toHaveBeenCalled();
      foreground = true;
      accessChanged();
      expect(save).toHaveBeenCalledTimes(1);
      expect(preferences.getSnapshot().theme).toBe('image');
    } else {
      expect(cancelPalette).toHaveBeenCalledTimes(1);
      expect(preferences.getSnapshot().theme).toBe('system');
      expect(selection.getSnapshot().busy).toBe(false);
    }
    selection.close();
  },
);

it.each([
  ['signable', 'stellar-mainnet', false, false, true, true],
  ['watch-only', 'stellar-mainnet', false, true, false, true],
  ['other network', 'stellar-testnet', false, false, false, false],
  ['hidden', 'stellar-mainnet', true, false, false, false],
] as const)('scopes account-detail entry points for %s', (_label, networkId, hidden, watchOnly, send, assets) => {
  const account = { id: 'fixture', address: 'GTEST', identityKind: 'classic' as const, networkId, hidden,
    label: 'Fixture', sortOrder: 0, createdAt: new Date(0), updatedAt: new Date(0) };
  const network = { id: 'stellar-mainnet' };
  const services = {
    send: { network },
    trustline: { network },
    onboarding: { repository: { isWatchOnly: () => watchOnly } },
  } as unknown as AppServices;
  const onSend = jest.fn();
  const onManageAssets = jest.fn();
  const onAccountsChanged = jest.fn();
  const root = SettingsStackNavigator({
    accounts: [account], services, onAccountsChanged, onCreatedAccountReady: jest.fn(), onSend, onManageAssets,
  });
  type Context = { navigation: { goBack: () => void }; route: { params: { accountId: string } } };
  type DetailProps = { onSend?: () => void; onManageAssets?: () => void; copyPublicText?: unknown };
  type Route = { name: string; children: (context: Context) => React.ReactElement<DetailProps> };
  const route = React.Children.toArray(root.props.children).find((child): child is React.ReactElement<Route> =>
    React.isValidElement<Route>(child) && child.props.name === 'account-details');
  if (!route) throw new Error('missing account details');
  const details = route.props.children({ navigation: { goBack: jest.fn() }, route: { params: { accountId: account.id } } });
  expect(typeof details.props.onSend === 'function').toBe(send);
  expect(typeof details.props.onManageAssets === 'function').toBe(assets);
  details.props.onSend?.();
  details.props.onManageAssets?.();
  expect(onSend.mock.calls).toEqual(send ? [[account.id]] : []);
  expect(onManageAssets.mock.calls).toEqual(assets ? [[account.id]] : []);
});

it('uses the shared Settings backup route and rejects stale or different-account recovery links', () => {
  const account = { id: 'pending', label: 'Fixture', address: 'GFIXTURE', identityKind: 'classic' };
  const draft = { accountId: account.id, signerId: 'fixture-signer', signerPublicKey: 'GFIXTURE' };
  const signer = {
    id: draft.signerId, publicKey: draft.signerPublicKey, kind: 'protected-software',
    recoveryKind: 'mnemonic', backupState: 'pending',
  };
  const repository = {
    getAccount: jest.fn(() => account),
    listAccounts: jest.fn(() => [account]),
    listSigners: jest.fn(() => [signer]),
    listSignersForAccount: jest.fn(() => [signer]),
  };
  const services = { onboarding: { repository } } as unknown as AppServices;
  const onAccountsChanged = jest.fn();
  const navigation = { goBack: jest.fn(), isFocused: () => true };
  const root = SettingsStackNavigator({
    accounts: [], pendingDraft: draft, services, onAccountsChanged, onCreatedAccountReady: jest.fn(),
  });
  type BackupRouteProps = React.ComponentProps<typeof CompleteAccountBackupRoute>;
  type RouteProps = {
    name: string;
    children: (input: {
      navigation: typeof navigation;
      route: { params: { accountId: string } };
    }) => React.ReactElement<BackupRouteProps>;
  };
  const route = React.Children.toArray(root.props.children)
    .find((child): child is React.ReactElement<RouteProps> =>
      React.isValidElement<RouteProps>(child) && child.props.name === 'complete-account-backup');
  if (!route) throw new Error('missing backup route');
  const open = (accountId: string) => {
    const entry = route.props.children({ navigation, route: { params: { accountId } } });
    expect(entry.type).toBe(CompleteAccountBackupRoute);
    expect(entry.props.accountId).toBe(accountId);
    return CompleteAccountBackupRoute(entry.props);
  };
  const backup = open(draft.accountId);
  expect(backup.type).toBe(PendingMnemonicBackupScreen);
  expect(backup.props.draft).toEqual(draft);
  expect(backup.props.dependencies).toBe(services.onboarding);
  expect(open('already-verified').type).not.toBe(PendingMnemonicBackupScreen);

  repository.listSigners.mockReturnValue([{ ...signer, backupState: 'confirmed' }]);
  expect(open(draft.accountId).type).not.toBe(PendingMnemonicBackupScreen);
  backup.props.onComplete();
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  expect(onAccountsChanged).toHaveBeenCalledTimes(1);
});

it('opens the bound upgrade from Account Details and returns without changing default selection', () => {
  const watch: AccountRecord = {
    id: 'watch', address: 'G' + 'A'.repeat(55), identityKind: 'classic', networkId: 'stellar-mainnet',
    label: 'Observed', sortOrder: 0, hidden: false, createdAt: new Date(0), updatedAt: new Date(0),
  };
  let readOnly = true;
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const onCreatedAccountReady = jest.fn();
  const onAccountsChanged = jest.fn();
  const services = {
    onboarding: { networkId: watch.networkId, repository: { getAccount: () => watch, isWatchOnly: () => readOnly } },
  } as unknown as AppServices;
  const root = SettingsStackNavigator({
    accounts: [watch], services, onAccountsChanged, onCreatedAccountReady,
  });
  const target = { id: watch.id, address: watch.address, networkId: watch.networkId };
  type Routes = {
    name: string;
    children: (context: { navigation: typeof navigation; route: { params: object } }) => React.ReactElement<{
      onUpgradeWatchOnly?: () => void;
      onCreatedAccountReady?: (id: string) => void;
      onAccountPersisted?: () => void;
      watchOnlyUpgradeTarget?: object;
    }>;
  };
  const render = (name: string, params: object) => {
    const screen = React.Children.toArray(root.props.children).find(
      node => React.isValidElement<Routes>(node) && node.props.name === name,
    );
    if (!React.isValidElement<Routes>(screen)) throw new Error('missing route');
    return screen.props.children({ navigation, route: { params } });
  };
  const details = render('account-details', { accountId: watch.id });
  expect(details.props.onUpgradeWatchOnly).toBeDefined();
  details.props.onUpgradeWatchOnly?.();
  expect(navigation.navigate).toHaveBeenCalledWith('upgrade-watch-only', target);
  const upgrade = render('upgrade-watch-only', target);
  expect(upgrade.props.watchOnlyUpgradeTarget).toEqual(target);
  expect(upgrade.props.onAccountPersisted).toBe(onAccountsChanged);
  upgrade.props.onCreatedAccountReady?.(watch.id);
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  expect(onCreatedAccountReady).not.toHaveBeenCalled();
  readOnly = false;
  expect(render('account-details', { accountId: watch.id }).props.onUpgradeWatchOnly).toBeUndefined();
});

it('converts through the account-detail action and immediately changes Send to Add signing key', async () => {
  const target: AccountRecord = {
    id: 'owned', address: 'G' + 'A'.repeat(55), identityKind: 'classic', networkId: 'stellar-mainnet', label: 'Owned', hidden: false,
    sortOrder: 3, createdAt: new Date(0), updatedAt: new Date(0),
  };
  const repository = new InMemoryAccountSignerRepository();
  repository.createAccountWithSigner({
    account: target, attachedAt: target.createdAt, signer: {
      id: 'key', kind: 'protected-software', publicKey: target.address, envelopeJson: 'opaque',
      recoveryKind: 'mnemonic', backupState: 'confirmed', createdAt: target.createdAt, updatedAt: target.updatedAt,
    },
  });
  const revokeAccount = jest.fn();
  const onAccountsChanged = jest.fn();
  const network = { id: target.networkId };
  const services = {
    send: { network }, trustline: { network },
    onboarding: { networkId: target.networkId, repository },
    accountManagement: { dappPermissions: { revokeAccount } },
    recoveryManagement: {
      repository, assertCurrent: jest.fn(), hasUnresolvedSubmission: () => false,
      wholeTransactionProtection: createWholeTransactionProtectionGate(),
      sdk: { hasSystemAuthDomain: async () => false, verifyProtectedSignerPassphrase: async () => true },
    },
  } as unknown as AppServices;
  const root = SettingsStackNavigator({
    accounts: [target], services, onAccountsChanged, onCreatedAccountReady: jest.fn(), onSend: jest.fn(),
  });
  type DetailProps = { prepareWatchOnlyConversion?: () => WatchOnlyConversion; readOnly?: boolean;
    onConverted?(): void; onSend?(): void; onUpgradeWatchOnly?(): void };
  type Route = { name: string; children: (context: object) => React.ReactElement<DetailProps> };
  const route = React.Children.toArray(root.props.children).find((child): child is React.ReactElement<Route> =>
    React.isValidElement<Route>(child) && child.props.name === 'account-details');
  if (!route) throw new Error('missing account details');
  const render = () => route.props.children({ navigation: { goBack: jest.fn() }, route: { params: { accountId: target.id } } });
  const original = render().props;
  expect(original.onSend).toBeDefined();
  const convert = original.prepareWatchOnlyConversion?.();
  expect(convert).toBeDefined();
  await convert?.({ passphrase: 'fixture-only', backupAcknowledged: true, signal: new AbortController().signal });
  original.onConverted?.();
  expect(revokeAccount).toHaveBeenCalledWith(target.id);
  expect(onAccountsChanged).toHaveBeenCalledTimes(1);
  const observed = render().props;
  expect(observed.prepareWatchOnlyConversion).toBeUndefined();
  expect(observed.readOnly).toBe(true);
  expect(observed.onSend).toBeUndefined();
  expect(observed.onUpgradeWatchOnly).toBeDefined();
  expect(repository.getAccount(target.id)).toEqual(target);
});

it.each(['hide', 'delete'] as const)(
  'blocks %s of the last usable signer while a legacy draft exists, then permits it with a signer on another network',
  action => {
    const now = new Date(0);
    const record = (id: string, letter: string): AccountRecord => ({
      id, address: 'G' + letter.repeat(55), identityKind: 'classic', networkId: 'stellar-mainnet',
      label: id, hidden: false, sortOrder: 0, createdAt: now, updatedAt: now,
    });
    const owned = record('owned', 'A');
    const legacy = record('legacy', 'B');
    const watch = record('watch-only', 'C');
    const alternative = { ...record('alternative', 'D'), networkId: 'stellar-testnet' };
    const repository = new InMemoryAccountSignerRepository();
    const addSigner = (account: AccountRecord, backupState: 'pending' | 'confirmed') =>
      repository.createAccountWithSigner({
        account, attachedAt: now, signer: {
          id: account.id + '-key', kind: 'protected-software', publicKey: account.address,
          envelopeJson: 'opaque-fixture', recoveryKind: 'mnemonic', backupState, createdAt: now, updatedAt: now,
        },
      });
    addSigner(owned, 'confirmed');
    addSigner(legacy, 'pending');
    repository.createAccount(watch);
    const defaultChange = jest.fn();
    const onAccountsChanged = jest.fn();
    const revokeAccount = jest.fn();
    const clearPartition = jest.fn();
    const navigation = { goBack: jest.fn(), popToTop: jest.fn() };
    const network = { id: owned.networkId };
    const services = {
      send: { network }, trustline: { network },
      onboarding: { networkId: owned.networkId, repository },
      accountManagement: {
        repository, now: () => now, pendingSubmissions: { listUnresolved: () => [] },
        dappPermissions: { revokeAccount }, historyCache: { clearPartition }, balanceCache: { clearPartition },
        claimableCache: { clearPartition }, contractAssets: { clearPartition }, onDeleted: defaultChange,
      },
    } as unknown as AppServices;
    const render = () => {
      const boot = resolveOnboardingBootstrap(services.onboarding);
      if (boot.kind !== 'ready') throw new Error('wallet no longer starts normally');
      const root = SettingsStackNavigator({
        accounts: boot.accounts, pendingDraft: boot.pendingDraft, services,
        onAccountsChanged, onCreatedAccountReady: jest.fn(),
      });
      type DetailsRoute = { name: string; children: (context: object) => React.ReactElement<{
        canHide: boolean; protectsLegacyBackup: boolean; onToggleHidden(): void; onDelete(): void;
      }> };
      const details = React.Children.toArray(root.props.children).find(
        (child): child is React.ReactElement<DetailsRoute> =>
          React.isValidElement<DetailsRoute>(child) && child.props.name === 'account-details',
      );
      if (!details) throw new Error('missing account details');
      return details.props.children({ navigation, route: { params: { accountId: owned.id } } }).props;
    };
    const run = (props: ReturnType<typeof render>) => action === 'hide' ? props.onToggleHidden() : props.onDelete();
    const before = render();
    expect(before.canHide).toBe(true); // The visible watch-only account is not a usable signer.
    expect(before.protectsLegacyBackup).toBe(true);
    expect(() => run(before)).toThrow('account-removal-blocked-by-pending-backup');
    expect(repository.getAccount(owned.id)).toEqual(owned);
    expect(repository.getSigner('owned-key')?.backupState).toBe('confirmed');
    expect(repository.getSigner('legacy-key')?.backupState).toBe('pending');
    for (const sideEffect of [clearPartition, revokeAccount, defaultChange, onAccountsChanged, navigation.popToTop]) {
      expect(sideEffect).not.toHaveBeenCalled();
    }
    addSigner(alternative, 'confirmed');
    const withAlternative = render();
    expect(withAlternative.protectsLegacyBackup).toBe(false);
    run(withAlternative);
    expect(onAccountsChanged).toHaveBeenCalledTimes(1);
    expect(resolveOnboardingBootstrap(services.onboarding)).toMatchObject({ kind: 'ready' });
    expect(repository.getAccount(owned.id)?.hidden).toBe(action === 'hide' ? true : undefined);
    expect(repository.getSigner('legacy-key')?.backupState).toBe('pending');
  },
);
