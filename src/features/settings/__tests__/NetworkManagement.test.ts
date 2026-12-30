import React from 'react';
import { SettingsToggleRow } from '../SettingsToggleRow';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppModal, Field } from '@ui/components';
import { BottomSheet } from '@ui/components/BottomSheet';
import { NetworkNodeEditor } from '../NetworkNodeEditor';
import { NetworkNodeRow } from '../NetworkNodeRow';
import { AnchoredActionMenu } from '@ui/components/SelectField/AnchoredActionMenu';
import { NativeButton } from '@ui/components/NativeButton';
import { NetworkManagement, networkSettingsError } from '../NetworkManagement';
import { NetworkNodeConfirmationDialog } from '../NetworkNodeConfirmationDialog';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { createNetworkSettings } from '@capabilities/network/createNetworkSettings';
import { DEFAULT_NETWORK_PREFERENCES, NETWORKS } from '@capabilities/network/networkPreferences';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (fn: (theme: unknown) => unknown) => fn(actual.defaultTheme) };
});
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: jest.fn((initial: unknown) => [initial, jest.fn()]),
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: jest.fn(),
  useLayoutEffect: jest.fn(),
  useCallback: (fn: unknown) => fn,
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}));
type Props = {
  children?: React.ReactNode;
  label?: string;
  secureTextEntry?: boolean;
  onChangeText?: (text: string) => void;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  visible?: boolean;
  onRequestClose?: () => void;
  value?: boolean;
  onValueChange?: (value: boolean) => void;
  style?: StyleProp<ViewStyle>;
};
function nodes(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  const content = root.type === NetworkNodeRow ? NetworkNodeRow(root.props as React.ComponentProps<typeof NetworkNodeRow>) : undefined;
  return [root, ...React.Children.toArray(content ?? root.props.children).flatMap(nodes)];
}
function setup(developerMode = false, retainedTestnet = false) {
  const settings = createNetworkSettings({
    initial: { ...DEFAULT_NETWORK_PREFERENCES, developerMode, ...(retainedTestnet ? { retainedTestnet: true } : {}) },
    store: { load: () => undefined, save: jest.fn() },
    probe: async () => NETWORKS['stellar-mainnet'].networkPassphrase,
    assertCanSwitch: () => {},
    restart: () => {},
    isForeground: () => true,
  });
  return { settings };
}
beforeEach(() => jest.clearAllMocks());
describe('network management presentation and event wiring', () => {
  it('separates Advanced mode and node controls while keeping bootstrap controls together', () => {
    const { settings } = setup(true);
    const advanced = nodes(NetworkManagement({ settings, section: 'developer-mode' }));
    expect(advanced.some(n => n.type === SettingsToggleRow)).toBe(true);
    expect(advanced.some(n => n.type === Pressable && n.props.accessibilityLabel === 'Add node')).toBe(false);
    const network = nodes(NetworkManagement({ settings, section: 'nodes' }));
    expect(network.some(n => n.type === SettingsToggleRow)).toBe(false);
    expect(network.filter(n => n.type === Pressable && n.props.accessibilityLabel === 'Add node')).toHaveLength(2);
    const bootstrap = nodes(NetworkManagement({ settings }));
    expect(bootstrap.some(n => n.type === SettingsToggleRow)).toBe(true);
    expect(bootstrap.some(n => n.type === Pressable && n.props.accessibilityLabel === 'Add node')).toBe(true);
  });
  it('requests a warning first without changing persisted mode or authenticating', () => {
    const { settings } = setup();
    const setPrompt = jest.fn();
    jest.mocked(React.useState).mockReturnValueOnce([undefined, setPrompt]);
    const all = nodes(NetworkManagement({ settings, section: 'developer-mode' }));
    all.find(n => n.type === SettingsToggleRow)?.props.onValueChange?.(true);
    expect(setPrompt).toHaveBeenCalledWith({ kind: 'enable' });
    expect(settings.getSnapshot().preferences.developerMode).toBe(false);
  });
  it('permits cancelling the mode warning without changing preferences', () => {
    const { settings } = setup();
    const setPrompt = jest.fn();
    jest.mocked(React.useState).mockReturnValueOnce([{ kind: 'enable' }, setPrompt]);
    const all = nodes(NetworkManagement({ settings, section: 'developer-mode' }));
    all.find(n => n.type === NativeButton && n.props.label === 'Cancel')?.props.onPress?.();
    expect(setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(settings.getSnapshot().preferences.developerMode).toBe(false);
  });
  it('hides Testnet and node mutation controls while mode is disabled', () => {
    const { settings } = setup();
    const all = nodes(NetworkManagement({ settings }));
    const labels = all.filter(n => n.type === Pressable).map(n => n.props.accessibilityLabel);
    expect(all.find(n => n.type === SettingsToggleRow)?.props.value).toBe(false);
    expect(labels.filter(label => label === 'Add node')).toHaveLength(1);
    expect(labels).not.toContain('Remove node');
    expect(all.some(n => String(n.props.children).includes('Stellar Testnet'))).toBe(false);
  });
  it('shows the retained built-in Testnet partition without revealing custom-node controls', () => {
    const { settings } = setup(false, true);
    const all = nodes(NetworkManagement({ settings }));
    expect(all.some(node => String(node.props.children).includes('Stellar Testnet'))).toBe(true);
    const labels = all.filter(node => node.type === Pressable).map(node => node.props.accessibilityLabel);
    expect(
      all.some(
        n =>
          n.type === Pressable && n.props.accessibilityLabel === `Use node: ${NETWORKS['stellar-testnet'].horizonUrl}`,
      ),
    ).toBe(true);
    expect(labels.filter(label => label === 'Add node')).toHaveLength(1);
    expect(labels).not.toContain('Remove node');
    expect(settings.getSnapshot().preferences.developerMode).toBe(false);
  });
  it('opens selection in a modal and cancels without switching or writing preferences', () => {
    const { settings } = setup(true);
    const select = jest.spyOn(settings, 'selectNode');
    const setPrompt = jest.fn();
    jest.mocked(React.useState).mockReturnValueOnce([undefined, setPrompt]);
    const before = nodes(NetworkManagement({ settings, section: 'nodes' }));
    expect(before.some(n => n.type === AppModal)).toBe(false);
    before
      .find(
        n =>
          n.type === Pressable && n.props.accessibilityLabel === `Use node: ${NETWORKS['stellar-testnet'].horizonUrl}`,
      )
      ?.props.onPress?.();
    expect(setPrompt).toHaveBeenCalledWith({
      kind: 'select',
      id: 'stellar-testnet',
      endpoint: NETWORKS['stellar-testnet'].horizonUrl,
    });
    expect(select).not.toHaveBeenCalled();
    jest
      .mocked(React.useState)
      .mockReturnValueOnce([
        { kind: 'select', id: 'stellar-testnet', endpoint: NETWORKS['stellar-testnet'].horizonUrl },
        setPrompt,
      ]);
    const dialog = nodes(NetworkManagement({ settings, section: 'nodes' })).find(
      n => n.type === NetworkNodeConfirmationDialog,
    );
    expect(dialog?.props).toMatchObject({
      networkId: 'stellar-testnet',
      endpoint: NETWORKS['stellar-testnet'].horizonUrl,
      switchingNetwork: true,
    });
    const shared = NetworkNodeConfirmationDialog(
      dialog!.props as React.ComponentProps<typeof NetworkNodeConfirmationDialog>,
    );
    expect(shared.type).toBe(AppModal);
    expect(shared.props.visible).toBe(true);
    shared.props.onRequestClose();
    expect(setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(select).not.toHaveBeenCalled();
  });
  it('uses the same shared content editor for Settings add and keeps the remove confirmation separate', async () => {
    const { settings } = setup(true);
    const endpoint = 'https://horizon.example';
    const id = 'stellar-mainnet';
    const add = jest.spyOn(settings, 'addNode');
    const select = jest.spyOn(settings, 'selectNode');
    jest.mocked(React.useState).mockReturnValueOnce([{ kind: 'add', id }, jest.fn()]).mockReturnValueOnce([endpoint, jest.fn()]);
    const sheet = nodes(NetworkManagement({ settings, section: 'nodes' })).find(n => n.type === BottomSheet);
    expect(sheet?.props).toMatchObject({ variant: 'content', keyboardBackFirst: true });
    const editor = nodes(sheet).find(n => n.type === NetworkNodeEditor);
    expect(editor?.props).toMatchObject({ network: 'Stellar Mainnet', endpoint, submitLabel: 'Add node' });
    const contents = nodes(NetworkNodeEditor(editor!.props as React.ComponentProps<typeof NetworkNodeEditor>));
    expect(contents.find(n => n.type === Field)?.props).toMatchObject({ value: endpoint, editable: true, maxLength: 2048 });
    expect(contents.filter(n => n.type === NativeButton).map(n => n.props.label)).toEqual(['Add node']);
    expect(contents.some(n => n.type === View)).toBe(false); // no second card/padding around the shared editor
    await contents.find(n => n.type === NativeButton && n.props.label === 'Add node')?.props.onPress?.();
    expect(add).toHaveBeenCalledWith(id, endpoint);
    expect(select).not.toHaveBeenCalled();
    expect(settings.getSnapshot().preferences.endpoints[id]).toBe(NETWORKS[id].horizonUrl);

    jest.mocked(React.useState).mockReturnValueOnce([{ kind: 'remove', id, endpoint }, jest.fn()]);
    const dialog = nodes(NetworkManagement({ settings, section: 'nodes' })).find(n => n.type === AppModal);
    expect(dialog?.props).toMatchObject({ compactDialog: true, scrollable: true });
    expect(nodes(dialog).some(n => n.props.children === endpoint)).toBe(true);
    expect(nodes(dialog).filter(n => n.type === NativeButton).map(n => n.props.label)).toEqual(['Cancel', 'Remove node']);
    expect(nodes(dialog).some(n => n.type === Field)).toBe(false);
  });
  it('enables on a single confirmation without rendering a credential field', async () => {
    const { settings } = setup();
    const enable = jest.spyOn(settings, 'enableDeveloperMode');
    jest.mocked(React.useState).mockReturnValueOnce([{ kind: 'enable' }, jest.fn()]);
    const all = nodes(NetworkManagement({ settings, section: 'developer-mode' }));
    expect(all.some(n => n.type === Field)).toBe(false);
    expect(enable).not.toHaveBeenCalled();
    all.find(n => n.type === NativeButton && n.props.label === 'Confirm')?.props.onPress?.();
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
    expect(enable).toHaveBeenCalledWith();
    expect(enable).toHaveBeenCalledTimes(1);
    expect(settings.getSnapshot().preferences.developerMode).toBe(true);
  });
  it('exposes built-in nodes without removal controls and projects no raw exception text', () => {
    const { settings } = setup(true);
    const labels = nodes(NetworkManagement({ settings }))
      .filter(n => n.type === Pressable)
      .map(n => n.props.accessibilityLabel);
    expect(labels.filter(label => label === 'Add node')).toHaveLength(2);
    expect(labels).not.toContain('Remove node');
    expect(networkSettingsError(new Error('token=private'))).toBe('networkManage.error.failed');
    expect(networkSettingsError(new Error('pending-submission'))).toBe('networkManage.error.pending-submission');
  });
});

it('Settings keeps selected identity, live health and legal removal separated from the right-hand test action', async () => {
  const { settings } = setup(true);
  const endpoint = 'https://long-node.example:8443/stellar-mainnet';
  await settings.addNode('stellar-mainnet', endpoint);
  await settings.selectNode('stellar-mainnet', endpoint);
  await settings.testNode('stellar-mainnet', endpoint);
  const monitor: NodeHealthMonitor = { getSnapshot: () => ({ endpoint, generation: 1, phase: 'healthy' }),
    subscribe: () => () => undefined, retry: jest.fn() };
  const all = nodes(NetworkManagement({ settings, section: 'nodes', monitor }));
  const row = all.find(n => n.type === NetworkNodeRow && (n.props as React.ComponentProps<typeof NetworkNodeRow>).endpoint === endpoint) as
    React.ReactElement<React.ComponentProps<typeof NetworkNodeRow>>;
  expect(row.props).toMatchObject({ current: true, selected: true, preset: false, selectDisabled: true });
  const content = nodes(NetworkNodeRow(row.props));
  expect(content.find(n => n.type === Pressable && n.props.accessibilityLabel === 'Test node: ' + endpoint)?.props.accessibilityHint).toContain('Basic connection verified');
  expect(content.some(n => n.type === Text && n.props.accessibilityLabel === endpoint)).toBe(true);
  expect(content.some(n => n.type === Pressable && n.props.accessibilityLabel === endpoint)).toBe(false);
  expect(content.filter(n => n.type === Pressable).map(n => n.props.accessibilityLabel)).toEqual([
    'Use node: ' + endpoint, 'Test node: ' + endpoint,
  ]);
  const menu = content.find(n => n.type === AnchoredActionMenu) as React.ReactElement<React.ComponentProps<typeof AnchoredActionMenu>>;
  expect(menu.props.actions).toEqual([expect.objectContaining({ id: 'remove', accessibilityLabel: 'Remove node: ' + endpoint })]);
  expect(menu.props.actions.some(a => a.id === 'edit')).toBe(false);
});

it('uses shared horizontal rows for built-in Settings nodes without an unavailable menu', () => {
  const { settings } = setup(true);
  const rows = nodes(NetworkManagement({ settings, section: 'nodes' })).filter(n => n.type === NetworkNodeRow);
  expect(rows).toHaveLength(2);
  const main = rows.find(n => (n.props as React.ComponentProps<typeof NetworkNodeRow>).endpoint === NETWORKS['stellar-mainnet'].horizonUrl) as
    React.ReactElement<React.ComponentProps<typeof NetworkNodeRow>>;
  expect(main).toBeDefined();
  const content = nodes(NetworkNodeRow(main.props));
  expect(content.some(n => n.type === Text && n.props.accessibilityLabel === NETWORKS['stellar-mainnet'].horizonUrl)).toBe(true);
  expect(content.some(n => n.type === AnchoredActionMenu)).toBe(false);
  expect(content.filter(n => n.type === Pressable).map(n => n.props.accessibilityLabel)).toEqual([
    'Use node: ' + NETWORKS['stellar-mainnet'].horizonUrl, 'Test node: ' + NETWORKS['stellar-mainnet'].horizonUrl,
  ]);
});
