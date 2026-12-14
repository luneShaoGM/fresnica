import React from 'react';
import { defaultTheme } from '@ui/theme';
import type { AppServices } from '../../createAppServices';
import { SettingsStackNavigator } from '../SettingsStackNavigator';
import { CompleteAccountBackupRoute } from '../CompleteAccountBackupRoute';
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
  onOpenNetwork?: () => void;
  onBack?: () => void;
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
    children: (context: { navigation: typeof navigation }) => React.ReactElement<ScreenProps>;
  };
  const screens = React.Children.toArray(root.props.children).filter((node): node is React.ReactElement<RouteProps> =>
    React.isValidElement<RouteProps>(node),
  );
  const screen = (name: string) => {
    const route = screens.find(node => node.props.name === name);
    if (!route) throw new Error('missing route: ' + name);
    return route.props.children({ navigation });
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
      node => React.isValidElement<Route>(node) && node.props.name === 'theme-settings',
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
