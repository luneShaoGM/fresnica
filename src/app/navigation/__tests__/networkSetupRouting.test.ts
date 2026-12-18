import { SelectRouteSignal } from '@ui/components/SelectField/SelectOverlay';
import React from 'react';
import type { InitialState } from '@react-navigation/native';
import { canMountDappWebView } from '../../../platform/dapp-browser/browserAvailability';
import { settingsResumeInitialState } from '../foregroundResume';
import { lockDestinationInitialState } from '../lockDestination';
import { sendReviewResumeInitialState, type SendResumeDestination } from '../sendReviewResume';
import { AppNavigator } from '../AppNavigator';
import type { AppRuntimeState } from '../../runtimeState';
import { selectPersistedAccountAndDefault } from '../accountSelection';
import type { RequestDeepLinkResolved } from '../../requestDeepLinkRouting';
import type { RequestPayer } from '../../../capabilities/request/requestPayers';
import type { AccountRecord } from '../../../capabilities/account/types';
import { NETWORKS } from '@capabilities/network/networkPreferences';

jest.mock('../../../platform/dapp-browser/browserAvailability', () => ({ canMountDappWebView: jest.fn() }));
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
  useLayoutEffect: (fn: () => unknown) => fn(),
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
  initialState?: InitialState;
  onReady?: () => void;
  onStateChange?: (state: InitialState) => void;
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
  const scope = elements(root).find(node => node.type === SelectRouteSignal.Provider) as
    React.ReactElement<React.ComponentProps<typeof SelectRouteSignal.Provider>>;
  const dismissSelect = jest.fn();
  const unsubscribe = scope.props.value!.subscribe(dismissSelect);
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
  expect(dismissSelect).toHaveBeenCalledTimes(7);
  unsubscribe();
});

test('the application container hydrates the safe Settings stack without resuming another tab', () => {
  const capture = jest.fn();
  const path = ['settings-home', 'general-settings'] as const;
  const destination = { kind: 'settings', path } as const;
  const fields = { onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(), foregroundResume: { destination, capture } };
  const navigation = elements(AppNavigator({ runtime: state(true), ...fields })).find(node => node.type === 'navigation');
  expect(navigation?.props.initialState).toEqual(settingsResumeInitialState(path));
  navigation?.props.onStateChange?.(settingsResumeInitialState(path));
  expect(capture).toHaveBeenLastCalledWith(destination);
  navigation?.props.onStateChange?.({ routes: [{ name: 'main', state: { routes: [{ name: 'home' }] } }] });
  expect(capture).toHaveBeenLastCalledWith(undefined);
  const setup = elements(AppNavigator({ runtime: state(false), ...fields })).find(node => node.type === 'navigation');
  expect(setup?.props.initialState).toBeUndefined();
});

test('a deep link or dedicated dApp network handoff takes precedence over an ordinary destination', () => {
  const capture = jest.fn();
  const destination = { kind: 'settings', path: ['settings-home', 'general-settings'] } as const;
  const fields = {
    runtime: state(true), onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(),
    foregroundResume: { destination, capture },
  };
  for (const override of [
    { deepLink: { kind: 'blocked', reason: 'account-ineligible' } as const },
    { dappNetworkNavigation: {
      resume: { origin: 'https://example.org', networkId: 'stellar-mainnet' } as const,
      consume: jest.fn(), select: jest.fn(),
    } },
  ]) {
    const container = elements(AppNavigator({ ...fields, ...override })).find(node => node.type === 'navigation')!;
    expect(container.props.initialState).toBeUndefined();
    container.props.onStateChange?.(settingsResumeInitialState(destination.path));
    expect(capture).toHaveBeenLastCalledWith(undefined);
  }
});

it('drops the FEX destination rather than mounting an unavailable browser', () => {
  const capture = jest.fn();
  const fields = {
    runtime: state(true), onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(),
    foregroundResume: { destination: { kind: 'fex', returnTab: 'home' } as const, capture },
  };
  const container = () => elements(AppNavigator(fields)).find(node => node.type === 'navigation')!;
  jest.mocked(canMountDappWebView).mockReturnValueOnce(true);
  const available = container();
  expect(available.props.initialState?.routes[0].state?.routes[0].name).toBe('dapps');
  available.props.onReady?.();
  expect(capture).not.toHaveBeenCalled();
  jest.mocked(canMountDappWebView).mockReturnValueOnce(false);
  const unavailable = container();
  expect(unavailable.props.initialState).toBeUndefined();
  unavailable.props.onReady?.();
  expect(capture).toHaveBeenCalledWith(undefined);
});

it('hydrates a fresh post-lock destination and discards it when a new deep link wins', () => {
  const capture = jest.fn();
  const destination = { tab: 'dapps' } as const;
  const fields = {
    runtime: state(true), onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(),
    lockResume: { destination, capture },
  };
  const normal = elements(AppNavigator(fields)).find(node => node.type === 'navigation')!;
  expect(normal.props.initialState).toEqual(lockDestinationInitialState(destination));
  const deep = elements(AppNavigator({ ...fields, deepLink: { kind: 'blocked', reason: 'account-ineligible' } }))
    .find(node => node.type === 'navigation')!;
  expect(deep.props.initialState).toBeUndefined();
  expect(capture).toHaveBeenLastCalledWith(undefined);
});


test('rehydrates a same-network ordinary Send review route and never lets it supersede setup or a payment link', () => {
  const existing = state(true);
  if (existing.kind !== 'ready' || existing.bootstrap.kind !== 'ready') throw new Error('fixture');
  const payer: AccountRecord = {
    id: 'sender', address: 'GSENDER', label: 'Test sender', hidden: false, networkId: 'stellar-testnet',
    identityKind: 'classic', sortOrder: 0, createdAt: new Date(0), updatedAt: new Date(0),
  };
  const runtime = {
    ...existing,
    bootstrap: { ...existing.bootstrap, accounts: [payer] },
    services: { ...existing.services, send: { network: NETWORKS['stellar-testnet'] } },
  } as unknown as AppRuntimeState;
  const destination: SendResumeDestination = {
    routeAccountId: payer.id, payerId: payer.id, payerAddress: payer.address,
    selectedAccountId: payer.id, networkId: payer.networkId,
    draft: { asset: { kind: 'native', code: 'XLM' }, destination: 'GRECIPIENT', amount: '2', memoType: 'none', memoValue: '' },
  };
  const props = { onRefreshBootstrap: jest.fn(), onDismissDeepLink: jest.fn(),
    sendReviewResume: { destination, capture: jest.fn() } };
  const initialState = (override: Partial<React.ComponentProps<typeof AppNavigator>> = {}) =>
    elements(AppNavigator({ runtime, ...props, ...override })).find(node => node.type === 'navigation')?.props.initialState;
  expect(initialState()).toEqual(sendReviewResumeInitialState(payer.id));
  expect(initialState({ deepLink: { kind: 'blocked', reason: 'account-ineligible' } })).toBeUndefined();
  expect(initialState({ sendReviewResume: { ...props.sendReviewResume,
    destination: { ...destination, networkId: 'stellar-mainnet' } } })).toBeUndefined();
});
