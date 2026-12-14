import React from 'react';
import { AppNavigator } from '../AppNavigator';
import type { AppRuntimeState } from '../../runtimeState';
import { selectPersistedAccountAndDefault } from '../accountSelection';
import type { RequestDeepLinkResolved } from '../../requestDeepLinkRouting';
import type { RequestPayer } from '../../../capabilities/request/requestPayers';
import type { AccountRecord } from '../../../capabilities/account/types';
import { NETWORKS } from '@capabilities/network/networkPreferences';

jest.mock('@platform/system/RequestQrScannerView', () => ({ ReactNativeRequestQrScannerView: () => null }));
jest.mock('@platform/system/requestIngress', () => ({
  reactNativeRequestIngress: {
    checkCameraPermission: jest.fn(),
    requestCameraPermission: jest.fn(),
    openCameraSettings: jest.fn(),
  },
}));

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
  useState: () => [mockContinued, (value: typeof mockContinued) => { mockContinued = value; }],
}));
jest.mock('@react-navigation/native', () => ({ NavigationContainer: 'navigation', DefaultTheme: { colors: {} } }));
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({ Navigator: 'stack', Screen: 'screen' }),
}));
jest.mock('@ui/theme', () => ({
  useAppTheme: () => jest.requireActual('../../../ui/theme/defaultTheme').defaultTheme,
  useThemedStyles: jest.fn(),
}));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@features/onboarding/OnboardingScreen', () => ({ OnboardingScreen: 'onboarding' }));
jest.mock('@features/onboarding/PendingMnemonicBackupScreen', () => ({ PendingMnemonicBackupScreen: 'backup' }));
jest.mock('@features/request/RequestDeepLinkScreen', () => ({ RequestDeepLinkScreen: 'request' }));
jest.mock('@features/send/SendFlowScreen', () => ({ SendFlowScreen: 'send' }));
jest.mock('@features/settings/NetworkSettingsScreen', () => ({ NetworkSettingsScreen: 'network' }));
jest.mock('../MainTabsNavigator', () => ({ MainTabsNavigator: 'main' }));
jest.mock('../accountSelection', () => ({ selectPersistedAccountAndDefault: jest.fn() }));

let mockContinued: Readonly<{ request: RequestDeepLinkResolved; account: AccountRecord }> | undefined;
afterEach(() => { mockContinued = undefined; });

type Props = {
  children?: React.ReactNode | (() => React.ReactElement);
  name?: string;
  onComplete?: () => void;
  showBack?: boolean;
};
function elements(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  return [
    root,
    ...(typeof root.props.children === 'function' ? [] : React.Children.toArray(root.props.children).flatMap(elements)),
  ];
}
function state(confirmed: boolean): AppRuntimeState {
  return {
    kind: 'ready',
    bootstrap: { kind: 'ready', accounts: [] },
    services: {
      networkSettings: { getSnapshot: () => ({ preferences: { selectionConfirmed: confirmed } }) },
      networkProfile: NETWORKS['stellar-mainnet'],
      nodeReadSession: {},
      onboarding: {
        networkId: 'stellar-mainnet',
        repository: { getAccount: () => ({ networkId: 'stellar-testnet' }) },
      },
      accountSelectionPreferences: {},
      security: {},
    },
  } as unknown as AppRuntimeState;
}
describe('legacy-wallet network choice routing', () => {
  it('blocks the wallet and deep-link route until an explicit network choice', () => {
    const root = AppNavigator({
      runtime: state(false),
      onRefreshBootstrap: jest.fn(),
      onDismissDeepLink: jest.fn(),
      deepLink: { kind: 'blocked', reason: 'account-ineligible' },
    });
    const screens = elements(root);
    expect(screens.some(node => node.props.name === 'request-deep-link')).toBe(false);
    const route = screens.find(node => node.props.name === 'network-setup');
    expect(route).toBeDefined();
    const content = route?.props.children;
    expect(typeof content === 'function' ? (content().props as Props).showBack : undefined).toBe(false);
  });
  it('enters the normal wallet after confirmed preferences are loaded', () => {
    const root = AppNavigator({ runtime: state(true), onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn() });
    expect(elements(root).some(node => node.props.name === 'main')).toBe(true);
    expect(elements(root).some(node => node.props.name === 'network-setup')).toBe(false);
  });
  it('completes an existing pending backup against its original account network before setup', () => {
    const runtime = state(false);
    if (runtime.kind !== 'ready') throw new Error('fixture');
    const pending = {
      ...runtime,
      bootstrap: {
        kind: 'pending-mnemonic-backup' as const,
        accountId: 'old-account',
        signerId: 's',
        signerPublicKey: 'GS',
      },
    };
    const refresh = jest.fn();
    const root = AppNavigator({ runtime: pending, onRefreshBootstrap: refresh, onDismissDeepLink: jest.fn() });
    const route = elements(root).find(node => node.props.name === 'onboarding');
    const child = route?.props.children;
    if (typeof child !== 'function') throw new Error('backup-route-missing');
    (child().props as Props).onComplete?.();
    expect(selectPersistedAccountAndDefault).toHaveBeenCalledWith(
      runtime.services.onboarding.repository,
      'old-account',
      'stellar-testnet',
      runtime.services.accountSelectionPreferences,
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

it('unmounts the native navigation tree during session loading or failure instead of pushing a bootstrap route', () => {
  for (const runtime of [{ kind: 'loading' }, { kind: 'error', message: 'test failure' }] as const) {
    const root = AppNavigator({ runtime, onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn() });
    expect(elements(root).some(n => n.type === ('navigation' as unknown))).toBe(false);
    expect(elements(root).some(n => n.type === ('stack' as unknown))).toBe(false);
    expect(root.props.runtime).toEqual(runtime);
  }
});

it('enters Send for the deliberate system-link payer, preserving the original intent and retiring stale attempts', async () => {
  const base = state(true);
  if (base.kind !== 'ready') throw new Error('fixture');
  const payer: AccountRecord = {
    id: 'alternate', address: 'GPAYER', label: 'Alternate', networkId: 'stellar-mainnet', identityKind: 'classic',
    hidden: false, sortOrder: 1, createdAt: new Date(0), updatedAt: new Date(0),
  };
  const { id, address, label } = payer;
  const choice = { id, address, label };
  const dependencyNetwork = NETWORKS['stellar-mainnet'];
  const deepLink: RequestDeepLinkResolved = {
    kind: 'ready',
    payers: [choice],
    incomplete: false,
    intent: {
      syntax: 'sep7-pay', networkId: payer.networkId, networkPassphrase: dependencyNetwork.networkPassphrase,
      destination: 'GDESTINATION', amount: '2', memo: { type: 'id', value: '5' },
      asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    },
  };
  let current = true;
  const lookup = jest.fn(async () => ({
    status: 'active',
    account: {
      address, subentryCount: 1, numSponsoring: 0, numSponsored: 0,
      balances: [
        { kind: 'native', balance: '100', sellingLiabilities: '0' },
        { kind: 'credit', code: 'USD', issuer: 'GISSUER', balance: '3', sellingLiabilities: '0', isAuthorized: true },
      ],
    },
  }));
  const runtime = {
    ...base,
    bootstrap: { kind: 'ready', accounts: [payer] },
    services: {
      ...base.services,
      send: {
        network: dependencyNetwork,
        repository: {
          getAccount: () => payer,
          listSignersForAccount: () => [{ kind: 'protected-software', envelopeJson: 'fixture' }],
        },
        gateway: {
          isClassicAccountAddress: (value: string) => value.startsWith('G'),
          loadLedgerParameters: () => ({ baseReserveStroops: 5_000_000, baseFeeStroops: 100 }),
          loadAccountState: lookup,
        },
      },
      externalUrl: { open: jest.fn() },
    },
  } as unknown as AppRuntimeState;
  function renderRequest() {
    const root = AppNavigator({
      runtime, deepLink, onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(),
      captureDeepLinkSession: () => () => current,
    });
    const content = elements(root).find(node => node.props.name === 'request-deep-link')?.props.children;
    if (typeof content !== 'function') throw new Error('fixture');
    return content() as React.ReactElement<{
      onContinue?: (chosen: RequestPayer) => Promise<void>;
      account?: AccountRecord;
      requestIntent?: unknown;
      captureSession?: () => () => boolean;
    }>;
  }
  const prompt = renderRequest();
  expect(prompt.type).toBe('request');
  expect(lookup).not.toHaveBeenCalled();
  expect(prompt.props.onContinue).toBeDefined();
  await prompt.props.onContinue?.({ ...choice, address: 'GFORGED' });
  expect(lookup).not.toHaveBeenCalled();
  const realLookup = lookup.getMockImplementation()!;
  lookup.mockImplementationOnce(async () => {
    current = false;
    return realLookup();
  });
  await prompt.props.onContinue?.(choice);
  expect(renderRequest().type).toBe('request');
  current = true;
  await renderRequest().props.onContinue?.(choice);
  const send = renderRequest();
  expect(send.type).toBe('send');
  expect(send.props.account).toBe(payer);
  expect(send.props.requestIntent).toBe(deepLink.intent);
  const currentSend = send.props.captureSession?.();
  expect(currentSend?.()).toBe(true);
  current = false;
  expect(currentSend?.()).toBe(false);
});

it('exposes only the active ordinary surface to the lock and clears it for protected routes', () => {
  const onLockSurface = jest.fn();
  const root = AppNavigator({
    runtime: state(true), onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(), onLockSurface,
  });
  const container = elements(root).find(node => node.type === 'navigation')!;
  const { ref, onReady, onStateChange } = container.props as {
    ref: { current: { getCurrentRoute(): { name: string } | undefined } };
    onReady(): void;
    onStateChange(): void;
  };
  let route: string | undefined = 'settings-home';
  ref.current = { getCurrentRoute: () => route ? { name: route } : undefined };
  onReady();
  expect(onLockSurface).toHaveBeenLastCalledWith('fresnica-frost-settings-home');
  for (route of ['recovery-material', 'change-passphrase', 'dapp-browser', 'send-form', 'request-deep-link', undefined]) {
    onStateChange();
    expect(onLockSurface).toHaveBeenLastCalledWith(undefined);
  }
  route = 'home';
  onStateChange();
  expect(onLockSurface).toHaveBeenLastCalledWith('fresnica-frost-home');
});
