import { BottomSheet, Button } from '@ui/components';
import React from 'react';
import { Text } from 'react-native';
import { SettingsToggleRow } from '../SettingsToggleRow';
import { createGeneralPreferences, DEFAULT_GENERAL_PREFERENCES, homeBalancesHidden, type GeneralPreferenceController } from '@capabilities/preferences/generalPreferences';
import { createNetworkSettings } from '../../../capabilities/network/createNetworkSettings';
import { DEFAULT_NETWORK_PREFERENCES } from '../../../capabilities/network/networkPreferences';
import { PrivacySettingsScreen } from '../PrivacySettingsScreen';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null, Screen: () => null }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const index = mockStateIndex++;
    if (!(index in mockStates)) mockStates[index] = initial;
    return [
      mockStates[index],
      (value: unknown) => {
        mockStates[index] = value;
      },
    ];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

let mockGeneralPreferences: GeneralPreferenceController | undefined;
jest.mock('../generalPreferences', () => ({
  useGeneralPreferences: () => ({
    controller: mockGeneralPreferences,
    preferences: mockGeneralPreferences?.getSnapshot() ?? {},
  }),
}));

const mockStates: unknown[] = [];
let mockStateIndex = 0;
beforeEach(() => {
  mockGeneralPreferences = undefined;
  mockStates.length = 0;
  mockStateIndex = 0;
});
function renderPrivacy(props: Parameters<typeof PrivacySettingsScreen>[0]) {
  mockStateIndex = 0;
  return PrivacySettingsScreen(props);
}

type NodeProps = Readonly<{
  children?: React.ReactNode;
  title?: string;
  subtitle?: string;
  value?: boolean;
  disabled?: boolean;
  visible?: boolean;
  label?: string;
  onPress?: () => void;
  onClose?: () => void;
  onValueChange?: (value: boolean) => void;
}>;
function elements(root: React.ReactNode, type: unknown): React.ReactElement<NodeProps>[] {
  const result: React.ReactElement<NodeProps>[] = [];
  const walk = (node: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(node)) return;
    if (node.type === type) result.push(node);
    React.Children.forEach(node.props.children, walk);
  };
  walk(root);
  return result;
}

function createSettings() {
  let saved = DEFAULT_NETWORK_PREFERENCES;
  const write = jest.fn((next: typeof DEFAULT_NETWORK_PREFERENCES) => {
    saved = next;
  });
  const settings = createNetworkSettings({
    initial: DEFAULT_NETWORK_PREFERENCES,
    store: { load: () => saved, save: write },
    probe: async () => '',
    assertCanSwitch: () => undefined,
    restart: jest.fn(),
    isForeground: () => true,
  });
  return { settings, write };
}

describe('single wallet-wide token image privacy control', () => {
  it('shows automatic external image requests and accurately explains IP, request time and opt-out', async () => {
    const { settings, write } = createSettings();
    const render = () => renderPrivacy({ settings, onBack: jest.fn() });
    const first = render();
    const input = elements(first, SettingsToggleRow)[0];
    expect(input.props.value).toBe(true);
    expect(input.props.disabled).toBe(false);
    const descriptions = elements(first, SettingsToggleRow)
      .map(element => element.props.subtitle)
      .join(' ');
    expect(descriptions).toContain('IP address');
    expect(descriptions).toContain('request time');
    expect(descriptions).toContain('both networks');
    input.props.onValueChange?.(false);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ externalTokenImagesEnabled: false }));
    expect(elements(render(), SettingsToggleRow)[0].props.value).toBe(false);
    settings.close();
  });

  it('does not show an enabled writable toggle when persistent preferences are unavailable', () => {
    const page = renderPrivacy({ settings: undefined, onBack: jest.fn() });
    const input = elements(page, SettingsToggleRow)[0];
    expect(input.props.disabled).toBe(true);
    expect(input.props.value).toBe(true);
  });
});

it('requires independent persisted address-avatar consent and explains full address disclosure', async () => {
  const { settings, write } = createSettings();
  const render = () => renderPrivacy({ settings, onBack: jest.fn() });
  expect(elements(render(), SettingsToggleRow)[1].props.value).toBe(false);
  const text = elements(render(), SettingsToggleRow)
    .map(element => element.props.subtitle)
    .join(' ');
  expect(text).toContain('horizon.stellarcn.org');
  expect(text).toContain('full public addresses');
  expect(text).toContain('clears cached avatars');
  expect(text).not.toContain('up to seven days');
  elements(render(), SettingsToggleRow)[1].props.onValueChange?.(true);
  expect(write).not.toHaveBeenCalled();
  const prompt = elements(render(), BottomSheet)[0];
  expect(prompt.props.visible).toBe(true);
  const disclosure = elements(prompt, Text).map(node => node.props.children).join(' ');
  expect(disclosure).toContain('complete public address of any displayed account');
  expect(disclosure).toContain('cached on this device for up to seven days');
  expect(disclosure).toContain('No private keys or App Passphrase are sent');
  elements(prompt, Button)
    .find(node => node.props.label === 'I understand — enable avatars')
    ?.props.onPress?.();
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(write).toHaveBeenCalledWith(
    expect.objectContaining({
      externalAccountAvatarsEnabled: true,
      externalAccountAvatarsConsentVersion: 2,
      externalTokenImagesEnabled: true,
    }),
  );
  elements(render(), SettingsToggleRow)[0].props.onValueChange?.(false);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(elements(render(), SettingsToggleRow)[1].props.value).toBe(true);
  elements(render(), SettingsToggleRow)[1].props.onValueChange?.(false);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(settings.getSnapshot().preferences.externalAccountAvatarsEnabled).toBe(false);
  settings.close();
});

it('cancels the first disclosure without saving or enabling avatars', () => {
  const { settings, write } = createSettings();
  const render = () => renderPrivacy({ settings, onBack: jest.fn() });
  elements(render(), SettingsToggleRow)[1].props.onValueChange?.(true);
  const prompt = elements(render(), BottomSheet)[0];
  expect(prompt.props.visible).toBe(true);
  prompt.props.onClose?.();
  expect(elements(render(), BottomSheet)[0].props.visible).toBe(false);
  expect(write).not.toHaveBeenCalled();
  expect(settings.getSnapshot().preferences.externalAccountAvatarsEnabled).toBe(false);
  settings.close();
});

it('shows the shared default-on public dApp logo switch and saves opt-out', async () => {
  const { settings, write } = createSettings();
  const render = () => renderPrivacy({ settings, dappLogosAvailable: true, onBack: jest.fn() });
  const logoSwitch = () =>
    elements(render(), SettingsToggleRow).find(node => node.props.title === 'Show public dApp logos');
  expect(logoSwitch()?.props.value).toBe(true);
  logoSwitch()?.props.onValueChange?.(false);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(logoSwitch()?.props.value).toBe(false);
  expect(write).toHaveBeenCalledWith(
    expect.objectContaining({ externalDappLogosEnabled: false, externalTokenImagesEnabled: true }),
  );
  settings.close();
});

it.each([false, true])('only edits identity privacy and leaves Home balance visibility unchanged (%s)', (hidden) => {
  const { settings, write } = createSettings();
  let saved: unknown = { ...DEFAULT_GENERAL_PREFERENCES, discreetHome: false, hideHomeBalances: hidden };
  const store = { load: () => saved, save: (next: unknown) => { saved = next; } };
  mockGeneralPreferences = createGeneralPreferences(store);
  const rows = () => elements(renderPrivacy({ settings, onBack: jest.fn() }), SettingsToggleRow);
  const addresses = () => rows().find(node => node.props.title === 'Hide account addresses')!;
  expect(rows().some(node => node.props.title === 'Hide balances on Home')).toBe(false);
  expect(addresses().props.subtitle).toBeUndefined();
  expect(addresses().props.value).toBe(false);
  addresses().props.onValueChange?.(true);
  expect(addresses().props.value).toBe(true);
  expect(homeBalancesHidden(mockGeneralPreferences.getSnapshot())).toBe(hidden);
  mockGeneralPreferences.update({ hideHomeBalances: !hidden });
  expect(addresses().props.value).toBe(true);
  addresses().props.onValueChange?.(false);
  expect(createGeneralPreferences(store).getSnapshot()).toMatchObject({ discreetHome: false, hideHomeBalances: !hidden });
  expect(write).not.toHaveBeenCalled();
  settings.close();
});

it('preserves the balance state when the address switch is the first edit of a legacy preference', () => {
  let saved: unknown = { ...DEFAULT_GENERAL_PREFERENCES, discreetHome: true };
  mockGeneralPreferences = createGeneralPreferences({ load: () => saved, save: next => { saved = next; } });
  const row = elements(renderPrivacy({ onBack: jest.fn() }), SettingsToggleRow)
    .find(node => node.props.title === 'Hide account addresses')!;
  row.props.onValueChange?.(false);
  expect(saved).toMatchObject({ discreetHome: false, hideHomeBalances: true });
});
