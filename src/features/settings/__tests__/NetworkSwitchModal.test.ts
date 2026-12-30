import { BottomSheet } from '@ui/components/BottomSheet';
import React from 'react';
import { AppModal, Field } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { SelectField, type SelectFieldProps } from '@ui/components/SelectField';
import { createNetworkSettings } from '@capabilities/network/createNetworkSettings';
import {
  DEFAULT_NETWORK_PREFERENCES,
  NETWORKS,
  type NetworkPreferences,
} from '@capabilities/network/networkPreferences';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { NetworkSwitchModal } from '../NetworkSwitchModal';
import { NetworkNodeConfirmationDialog } from '../NetworkNodeConfirmationDialog';
import { NetworkNodeEditor } from '../NetworkNodeEditor';
import { NetworkNodeRow } from '../NetworkNodeRow';
import { AppIcon } from '@ui/components/AppIcon';
import { AnchoredActionMenu } from '@ui/components/SelectField/AnchoredActionMenu';
import { Pressable, Text, View } from 'react-native';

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
type Prompt =
  | { kind: 'select' | 'remove' | 'added' | 'edit'; id: 'stellar-mainnet' | 'stellar-testnet'; endpoint: string }
  | { kind: 'add'; id: 'stellar-mainnet' | 'stellar-testnet' };
type Props = {
  children?: React.ReactNode;
  label?: string;
  testID?: string;
  title?: string;
  presentation?: string;
  swipeToDismiss?: boolean;
  selectable?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean; disabled?: boolean; selected?: boolean };
  value?: string;
  editable?: boolean;
  disabled?: boolean;
  variant?: string;
  onPress?: () => Promise<void> | void;
  onRequestClose?: () => void;
};
function nodes(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  const rendered =
    root.type === NetworkNodeConfirmationDialog
      ? NetworkNodeConfirmationDialog(root.props as React.ComponentProps<typeof NetworkNodeConfirmationDialog>)
      : root.type === NetworkNodeRow
      ? NetworkNodeRow(root.props as React.ComponentProps<typeof NetworkNodeRow>)
      : root.type === NetworkNodeEditor
      ? NetworkNodeEditor(root.props as React.ComponentProps<typeof NetworkNodeEditor>)
      : root.type === SegmentedControl
      ? SegmentedControl(root.props as React.ComponentProps<typeof SegmentedControl>)
      : undefined;
  return [root, ...React.Children.toArray(rendered ?? root.props.children).flatMap(nodes)];
}
function setup(initial: Partial<NetworkPreferences> = {}, assertCanSwitch = () => {}) {
  const save = jest.fn();
  const restart = jest.fn();
  const probe = jest.fn(async (endpoint: string) =>
    endpoint.includes('testnet')
      ? (NETWORKS['stellar-testnet'].networkPassphrase as string)
      : (NETWORKS['stellar-mainnet'].networkPassphrase as string),
  );
  const settings = createNetworkSettings({
    initial: { ...DEFAULT_NETWORK_PREFERENCES, developerMode: true, ...initial },
    store: { load: () => undefined, save },
    probe,
    assertCanSwitch,
    restart,
    isForeground: () => true,
  });
  const onClose = jest.fn();
  const onOpenDeveloperMode = jest.fn();
  return { settings, save, restart, probe, onClose, onOpenDeveloperMode };
}
function render(
  deps: ReturnType<typeof setup>,
  prompt?: Prompt,
  expanded = deps.settings.getSnapshot().preferences.networkId,
  input = '',
  monitor?: NodeHealthMonitor,
  options: {
    mode?: 'home' | 'browser'; step?: 'overview' | 'manage'; error?: string;
    managedReview?: Readonly<{ id: 'stellar-mainnet' | 'stellar-testnet'; endpoint: string }>;
  } = {},
) {
  const setExpanded = jest.fn();
  const setPrompt = jest.fn();
  const setInput = jest.fn();
  const setError = jest.fn();
  const setHomeScreen = jest.fn();
  const setManagedReview = jest.fn();
  jest
    .mocked(React.useState)
    .mockReturnValueOnce([expanded, setExpanded])
    .mockReturnValueOnce([prompt, setPrompt])
    .mockReturnValueOnce([input, setInput])
    .mockReturnValueOnce([options.error, setError])
    .mockReturnValueOnce([options.step ?? 'overview', setHomeScreen])
    .mockReturnValueOnce([options.managedReview, setManagedReview]);
  const all = nodes(NetworkSwitchModal({ ...deps, monitor, mode: options.mode }));
  return { all, setExpanded, setPrompt, setInput, setError, setHomeScreen, setManagedReview };
}
function text(all: React.ReactElement<Props>[]): string {
  return all
    .map(node => node.props.children)
    .flat(2)
    .filter((child): child is string => typeof child === 'string')
    .join('\n');
}
function button(all: React.ReactElement<Props>[], label: string) {
  const found = all.find(
    node => node.props.accessibilityLabel === label || (node.type === NativeButton && node.props.label === label),
  );
  if (!found) throw new Error(`Missing action: ${label}`);
  return found.props;
}
function menuActions(all: React.ReactElement<Props>[]) {
  return all.filter(node => node.type === AnchoredActionMenu).flatMap(node =>
    (node.props as React.ComponentProps<typeof AnchoredActionMenu>).actions);
}
function menuAction(all: React.ReactElement<Props>[], label: string) {
  const found = menuActions(all).find(action => action.accessibilityLabel === label);
  if (!found) throw new Error('Missing menu command: ' + label);
  return found;
}
const testPrompt: Prompt = { kind: 'select', id: 'stellar-testnet', endpoint: NETWORKS['stellar-testnet'].horizonUrl };
beforeEach(() => jest.clearAllMocks());
describe('Browser network recovery panel', () => {
  it('shows network identity/default endpoint/radio and expanded node test/select/add controls in a bottom sheet', () => {
    const deps = setup();
    const { all, setPrompt } = render(deps);
    expect(all.find(node => node.type === BottomSheet)?.props).toMatchObject({ title: expect.any(String), avoidAndroidKeyboard: true });
    expect(button(all, 'Use network: Stellar Mainnet').accessibilityState?.checked).toBe(true);
    expect(button(all, `Use node: ${NETWORKS['stellar-mainnet'].horizonUrl}`).accessibilityState?.checked).toBe(true);
    expect(button(all, `Test node: ${NETWORKS['stellar-mainnet'].horizonUrl}`)).toBeDefined();
    expect(all.some(node => node.props.accessibilityLabel?.startsWith('Remove node:'))).toBe(false);
    expect(all.some(node => node.type === Field)).toBe(false);
    button(all, 'Add RPC URL (Horizon)').onPress?.();
    expect(setPrompt).toHaveBeenCalledWith({ kind: 'add', id: 'stellar-mainnet' });
    expect(deps.save).not.toHaveBeenCalled();
  });
  it('hides gated Testnet/custom mutation controls without retention, and opens confirmation before switching', () => {
    const gated = setup({ developerMode: false });
    const hidden = render(gated);
    expect(hidden.all.some(node => node.props.accessibilityLabel?.includes('Stellar Testnet'))).toBe(false);
    expect(hidden.all.find(node => node.type === Field)).toBeUndefined();
    const addPrompt: Prompt = { kind: 'add', id: 'stellar-mainnet' };
    const empty = render(gated, addPrompt);
    expect(button(empty.all, 'Add node').disabled).toBe(true);
    const ready = render(gated, addPrompt, 'stellar-mainnet', 'https://node.example');
    expect(button(ready.all, 'Add node').disabled).toBe(false);
    expect(ready.all.some(node => node.props.label === 'Enable custom RPC URLs')).toBe(false);
    expect(gated.save).not.toHaveBeenCalled();
    const deps = setup();
    const { all, setExpanded, setPrompt } = render(deps);
    button(all, 'Stellar Testnet').onPress?.();
    expect(setExpanded).toHaveBeenCalledWith('stellar-testnet');
    expect(setPrompt).not.toHaveBeenCalled();
    button(all, 'Use network: Stellar Testnet').onPress?.();
    expect(setPrompt).toHaveBeenCalledWith(testPrompt);
    expect(deps.probe).not.toHaveBeenCalled();
    (all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet> | undefined)?.onClose();
    expect(deps.onClose).toHaveBeenCalledTimes(1);
    expect(deps.save).not.toHaveBeenCalled();
  });
  it('fixes Work P2: retained Testnet falls back from a mode-hidden historical custom default consistently', async () => {
    const custom = 'https://testnet.example.org';
    const deps = setup({
      retainedTestnet: true,
      networkId: 'stellar-testnet',
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-testnet': [custom] },
      endpoints: { ...DEFAULT_NETWORK_PREFERENCES.endpoints, 'stellar-testnet': custom },
    });
    await deps.settings.disableDeveloperMode();
    deps.save.mockClear();
    deps.restart.mockClear();
    deps.probe.mockClear();
    const { all, setPrompt } = render(deps, undefined, 'stellar-mainnet');
    expect(all.some(node => node.props.accessibilityLabel?.includes('Stellar Testnet'))).toBe(false);
    expect(all.some(node => node.props.accessibilityLabel?.includes(custom))).toBe(false);
    expect(button(all, 'Add RPC URL (Horizon)')).toBeDefined();
    expect(setPrompt).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-testnet']).toBe(custom);
    const dialog = render(deps, testPrompt).all;
    expect(dialog.some(node => node.props.children === testPrompt.endpoint)).toBe(true);
    await button(dialog, 'Switch').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(testPrompt.endpoint, expect.any(AbortSignal));
    expect(deps.settings.getSnapshot().preferences).toMatchObject({
      developerMode: false,
      networkId: 'stellar-testnet',
      endpoints: { 'stellar-testnet': testPrompt.endpoint },
    });
  });
  it('adds a node from the shared URL editor without changing the current selection', async () => {
    const endpoint = 'https://rpc.example.org';
    const deps = setup();
    const prompt: Prompt = { kind: 'add', id: 'stellar-mainnet' };
    const draft = render(deps, prompt, 'stellar-mainnet', endpoint);
    expect(draft.all.find(node => node.type === BottomSheet)?.props).toMatchObject({ variant: 'content', keyboardBackFirst: true });
    expect(draft.all.find(node => node.type === NetworkNodeEditor)).toBeDefined();
    expect(draft.all.find(node => node.type === Field)?.props.editable).toBe(true);
    expect(deps.probe).not.toHaveBeenCalled();
    await button(draft.all, 'Add node').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(endpoint, expect.any(AbortSignal));
    expect(draft.setPrompt).toHaveBeenLastCalledWith({ kind: 'added', id: 'stellar-mainnet', endpoint });
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-mainnet']).toBe(NETWORKS['stellar-mainnet'].horizonUrl);
    expect(deps.restart).not.toHaveBeenCalled();
  });
  it('invokes the browser removal handler only after confirmation', async () => {
    const endpoint = 'https://custom.example.org';
    const deps = { ...setup(), onRemoveNode: jest.fn(async () => undefined) };
    const prompt: Prompt = { kind: 'remove', id: 'stellar-mainnet', endpoint };
    const dismissed = render(deps, prompt);
    button(dismissed.all, 'Cancel').onPress?.();
    expect(deps.onRemoveNode).not.toHaveBeenCalled();

    const confirmed = render(deps, prompt);
    await button(confirmed.all, 'Confirm').onPress?.();
    expect(deps.onRemoveNode).toHaveBeenCalledWith('stellar-mainnet', endpoint);
    expect(confirmed.setPrompt).toHaveBeenCalledWith(undefined);
    expect(deps.onClose).not.toHaveBeenCalled();
  });
  it('cancels confirmation back to the panel without changing preferences or closing the chooser', () => {
    const deps = setup();
    const { all, setPrompt } = render(deps, testPrompt);
    expect(all.find(node => node.type === AppModal)?.props.presentation).toBe('dialog');
    expect(all.find(node => node.type === AppModal)?.props.swipeToDismiss).toBe(false);
    expect(button(all, 'Network: Stellar Testnet').children).toBe('Stellar Testnet');
    expect(button(all, `HTTPS Horizon endpoint: ${testPrompt.endpoint}`).children).toBe(testPrompt.endpoint);
    button(all, 'Cancel').onPress?.();
    expect(setPrompt).toHaveBeenCalledWith(undefined);
    expect(deps.onClose).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });
  it('separates the target network and full selectable URL for a same-network node change', async () => {
    const endpoint = 'https://main.example.org/horizon';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
    const { all } = render(deps, { kind: 'select', id: 'stellar-mainnet', endpoint });
    expect(text(all)).toContain('Use this node?');
    expect(text(all)).toContain('Reads and new submissions will use this Horizon node.');
    expect(button(all, 'Network: Stellar Mainnet').children).toBe('Stellar Mainnet');
    expect(button(all, `HTTPS Horizon endpoint: ${endpoint}`)).toMatchObject({ children: endpoint, selectable: true });
    expect(deps.probe).not.toHaveBeenCalled();
    await button(all, 'Use node').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(endpoint, expect.any(AbortSignal));
    expect(deps.settings.getSnapshot().preferences).toMatchObject({
      networkId: 'stellar-mainnet',
      endpoints: { 'stellar-mainnet': endpoint },
    });
  });
  it('keeps the old network on pending rejection and allows explicit retry', async () => {
    const guard = jest.fn((): void => {
      throw new Error('pending-submission');
    });
    const deps = setup({}, guard);
    const { all, setError } = render(deps, testPrompt);
    await button(all, 'Switch').onPress?.();
    expect(setError).toHaveBeenLastCalledWith('networkManage.error.pending-submission');
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');
    guard.mockImplementation(() => {});
    await button(all, 'Switch').onPress?.();
    expect(deps.restart).toHaveBeenCalledTimes(1);
  });
  it('cancels a busy probe and ignores its late result', async () => {
    const deps = setup();
    let resolve!: (value: string) => void;
    deps.probe.mockImplementationOnce(
      () =>
        new Promise<string>(done => {
          resolve = done;
        }),
    );
    const { all } = render(deps, testPrompt);
    const pending = button(all, 'Switch').onPress?.();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    // Native back sees the latest busy snapshot after rerender.
    const cancel = render(deps, testPrompt).all;
    button(cancel, 'Cancel').onPress?.();
    resolve(NETWORKS['stellar-testnet'].networkPassphrase);
    await pending;
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    expect(deps.onClose).toHaveBeenCalledTimes(1);
  });
  it('tests nodes without activating them and offers a custom-only delete confirmation', async () => {
    const custom = 'https://main.example.org';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [custom] } });
    const { all, setPrompt } = render(deps);
    await button(all, `Test node: ${custom}`).onPress?.();
    expect(deps.settings.getSnapshot().tests[JSON.stringify(['stellar-mainnet', custom])].status).toBe('reachable');
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    menuAction(all, `Remove node: ${custom}`).onPress();
    expect(setPrompt).toHaveBeenCalledWith({ kind: 'remove', id: 'stellar-mainnet', endpoint: custom });
    const dialog = render(deps, { kind: 'remove', id: 'stellar-mainnet', endpoint: custom }).all;
    await button(dialog, 'Confirm').onPress?.();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toEqual([]);
    expect(deps.restart).not.toHaveBeenCalled();
  });
  it('validates and saves an endpoint from the dialog, then offers use-now without silently activating', async () => {
    const custom = 'https://main.example.org';
    const deps = setup();
    const { all, setPrompt } = render(deps, { kind: 'add', id: 'stellar-mainnet' }, 'stellar-mainnet', custom + '/');
    await button(all, 'Add node').onPress?.();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toContain(custom);
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-mainnet']).toBe(
      NETWORKS['stellar-mainnet'].horizonUrl,
    );
    expect(deps.restart).not.toHaveBeenCalled();
    expect(setPrompt).toHaveBeenCalledWith({ kind: 'added', id: 'stellar-mainnet', endpoint: custom });
    const notNow = render(deps, { kind: 'added', id: 'stellar-mainnet', endpoint: custom });
    button(notNow.all, 'Not now').onPress?.();
    expect(notNow.setPrompt).toHaveBeenCalledWith(undefined);
    const useNow = render(deps, { kind: 'added', id: 'stellar-mainnet', endpoint: custom });
    await button(useNow.all, 'Use now').onPress?.();
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-mainnet']).toBe(custom);
    expect(deps.restart).toHaveBeenCalledTimes(1);
  });
  it('rejects wrong-network additions while retaining the input for retry', async () => {
    const deps = setup();
    deps.probe.mockResolvedValueOnce(NETWORKS['stellar-testnet'].networkPassphrase);
    const { all, setPrompt, setInput, setError } = render(
      deps,
      { kind: 'add', id: 'stellar-mainnet' },
      'stellar-mainnet',
      'https://wrong.example.org',
    );
    await button(all, 'Add node').onPress?.();
    expect(setError).toHaveBeenLastCalledWith('networkManage.error.wrong-network');
    expect(setInput).not.toHaveBeenCalled();
    expect(setPrompt).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });
  it('marks a healthy node check as basic and does not promise working activity APIs', () => {
    const deps = setup();
    const endpoint = NETWORKS['stellar-mainnet'].horizonUrl;
    const monitor: NodeHealthMonitor = {
      getSnapshot: () => ({ endpoint, generation: 2, phase: 'healthy' }),
      subscribe: () => () => undefined,
      retry: jest.fn(),
    };
    const { all } = render(deps, undefined, 'stellar-mainnet', '', monitor);
    const visible = text(all);
    expect(visible).not.toContain('Basic connection verified');
    expect(button(all, 'Test node: ' + endpoint).accessibilityHint).toContain('Basic connection verified');
    expect(all.some(n => n.type === AppIcon && (n.props as React.ComponentProps<typeof AppIcon>).name === 'check')).toBe(true);
    expect(visible).not.toContain('Retry connection');
  });
  it('shows the live connection failure and retry after an older successful manual test', async () => {
    const deps = setup();
    const endpoint = NETWORKS['stellar-mainnet'].horizonUrl;
    await deps.settings.testNode('stellar-mainnet', endpoint);
    const retry = jest.fn();
    const monitor: NodeHealthMonitor = {
      getSnapshot: () => ({ endpoint, generation: 2, phase: 'cooldown', failure: 'unavailable' }),
      subscribe: () => () => undefined,
      retry,
    };
    const { all } = render(deps, undefined, 'stellar-mainnet', '', monitor);
    const visible = text(all);
    expect(visible).not.toContain('Last test: reachable');
    expect(button(all, 'Test node: ' + endpoint).accessibilityHint).toEqual(expect.stringContaining('Last test: reachable'));
    expect(button(all, 'Test node: ' + endpoint).accessibilityHint).toContain('Retrying connection');
    expect(menuAction(all, 'Connection details: ' + endpoint)).toMatchObject({ id: 'health-details' });
    expect(all.some(n => n.type === AppIcon && (n.props as React.ComponentProps<typeof AppIcon>).name === 'warning')).toBe(true);
    expect(retry).not.toHaveBeenCalled();
  });
});


describe('Home network picker', () => {
  const overview = { mode: 'home' } as const;
  const manage = { mode: 'home', step: 'manage' } as const;
  const toTestnet = 'Switch to Stellar Testnet';

  it('shows only a static current card and explicit switch/manage actions on the first step', () => {
    const deps = setup();
    const rendered = render(deps, undefined, undefined, '', undefined, overview);
    const { all } = rendered;
    expect(all.find(node => node.type === BottomSheet)?.props.title).toBe('Networks');
    const current = all.find(node => node.props.testID === 'home-network-current');
    expect(current).toBeDefined();
    expect(text(nodes(current))).toContain('Current network');
    expect(text(nodes(current))).toContain('Stellar Mainnet');
    expect(text(nodes(current))).toContain(NETWORKS['stellar-mainnet'].horizonUrl.replace('https://', ''));
    expect(nodes(current).some(node => node.props.onPress || node.props.accessibilityRole === 'radio')).toBe(false);
    expect(all.some(node => node.props.accessibilityRole === 'radio' || node.props.accessibilityRole === 'tab')).toBe(false);
    expect(all.some(node => node.props.accessibilityLabel?.startsWith('Test node:'))).toBe(false);

    button(all, toTestnet).onPress?.();
    expect(rendered.setPrompt).toHaveBeenCalledWith(testPrompt);
    button(all, 'Manage nodes').onPress?.();
    expect(rendered.setHomeScreen).toHaveBeenCalledWith('manage');
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('preserves Testnet gating and accurately presents a currently retained Testnet', () => {
    const mainnet = render(setup({ developerMode: false }), undefined, undefined, '', undefined, overview);
    expect(mainnet.all.some(node => node.props.label === toTestnet)).toBe(false);
    const retained = setup({ developerMode: false, retainedTestnet: true, networkId: 'stellar-testnet' });
    const { all } = render(retained, undefined, undefined, '', undefined, overview);
    expect(text(nodes(all.find(node => node.props.testID === 'home-network-current')))).toContain('Stellar Testnet');
    button(all, 'Switch to Stellar Mainnet').onPress?.();
    expect(retained.save).not.toHaveBeenCalled();
  });

  it('keeps the Home sheet and shows one accessible confirmation step before calling the existing guard', async () => {
    const endpoint = 'https://custom.testnet.example/stellar-horizon';
    const guard = jest.fn();
    const deps = setup({
      endpoints: { ...DEFAULT_NETWORK_PREFERENCES.endpoints, 'stellar-testnet': endpoint },
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-testnet': [endpoint] },
    }, guard);
    const choice = render(deps, undefined, undefined, '', undefined, overview);
    button(choice.all, toTestnet).onPress?.();
    const prompt = { ...testPrompt, endpoint };
    expect(choice.setPrompt).toHaveBeenCalledWith(prompt);

    const confirmation = render(deps, prompt, undefined, '', undefined, overview);
    const sheet = confirmation.all.filter(node => node.type === BottomSheet);
    expect(sheet).toHaveLength(1);
    expect(confirmation.all.some(node => node.type === AppModal || node.type === Field || node.props.testID === 'home-network-current')).toBe(false);
    expect(confirmation.all.some(node => node.props.testID === 'home-network-confirmation')).toBe(true);
    expect(sheet[0].props).toMatchObject({ title: toTestnet + '?', closeLabel: 'Close', backAction: { label: 'Back' } });
    expect(text(confirmation.all)).toContain('Current network');
    expect(text(confirmation.all)).toContain('Stellar Mainnet');
    expect(text(confirmation.all)).toContain('Target network');
    expect(button(confirmation.all, 'Network: Stellar Testnet').children).toBe('Stellar Testnet');
    expect(confirmation.all.find(node => node.type === SelectField)?.props).toMatchObject({
      label: 'HTTPS Horizon endpoint', value: endpoint,
    });
    expect(text(confirmation.all)).toContain('reviews');
    expect(deps.probe).not.toHaveBeenCalled();
    button(confirmation.all, 'Cancel').onPress?.();
    expect(confirmation.setPrompt).toHaveBeenCalledWith(undefined);
    expect(deps.onClose).not.toHaveBeenCalled();

    await button(confirmation.all, 'Confirm switch').onPress?.();
    expect(guard).toHaveBeenCalledWith('stellar-testnet');
    expect(deps.probe).toHaveBeenCalledWith(endpoint, expect.any(AbortSignal));
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-testnet');
    expect(deps.onClose).toHaveBeenCalledTimes(1);
  });

  it('chooses only a target-network draft; applies the exact endpoint only on confirm', async () => {
    const custom = 'https://two.testnet.example/stellar-horizon';
    const otherNetwork = 'https://mainnet.example/stellar-horizon';
    const deps = setup({ customNodes: { 'stellar-mainnet': [otherNetwork], 'stellar-testnet': [custom] } });
    const review = render(deps, testPrompt, undefined, '', undefined, overview);
    const picker = review.all.find(node => node.type === SelectField)?.props as SelectFieldProps<string>;
    expect(picker.options.map(x => x.value)).toEqual([testPrompt.endpoint, custom]);
    picker.onValueChange(otherNetwork);
    expect(review.setPrompt).not.toHaveBeenCalled();
    picker.onValueChange(custom);
    const picked = { ...testPrompt, endpoint: custom };
    expect(review.setPrompt).toHaveBeenLastCalledWith(picked);
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
    const refreshed = render(deps, picked, undefined, '', undefined, overview);
    await button(refreshed.all, 'Confirm switch').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(custom, expect.any(AbortSignal));
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-testnet']).toBe(custom);
  });

  it('opens management without applying the draft, and returns with a valid fallback after deletion', async () => {
    const custom = 'https://two.testnet.example/stellar-horizon';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-testnet': [custom] } });
    const selected = { ...testPrompt, endpoint: custom };
    const review = render(deps, selected, undefined, '', undefined, overview);
    const picker = review.all.find(node => node.type === SelectField)?.props as SelectFieldProps<string>;
    picker.menuAction?.onPress();
    const draft = { id: selected.id, endpoint: custom } as const;
    expect(review.setManagedReview).toHaveBeenCalledWith(draft);
    expect(review.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(deps.save).not.toHaveBeenCalled();

    const options = { ...overview, managedReview: draft };
    const management = render(deps, undefined, undefined, '', undefined, options);
    expect(management.all.some(node => node.type === SegmentedControl)).toBe(false);
    expect(management.all.some(node => node.props.accessibilityLabel?.startsWith('Use node:'))).toBe(false);
    (management.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>).backAction?.onPress();
    expect(management.setPrompt).toHaveBeenLastCalledWith(selected);
    expect(deps.save).not.toHaveBeenCalled();

    await deps.settings.removeNode('stellar-testnet', custom);
    deps.save.mockClear();
    const afterDeletion = render(deps, undefined, undefined, '', undefined, options);
    (afterDeletion.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>).backAction?.onPress();
    expect(afterDeletion.setPrompt).toHaveBeenLastCalledWith(testPrompt);
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('does not confirm a draft pointing to a missing node', async () => {
    const deps = setup();
    const review = render(deps, { ...testPrompt, endpoint: 'https://missing.testnet.example' }, undefined, '', undefined, overview);
    expect(button(review.all, 'Confirm switch').disabled).toBe(true);
    await button(review.all, 'Confirm switch').onPress?.();
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('keeps the target prompt on failure and allows retry without an optimistic network change', async () => {
    const guard = jest.fn(() => {
      throw new Error('pending-submission');
    });
    const deps = setup({}, guard);
    const failure = render(deps, testPrompt, undefined, '', undefined, overview);
    await button(failure.all, 'Confirm switch').onPress?.();
    expect(failure.setError).toHaveBeenLastCalledWith('networkManage.error.pending-submission');
    expect(failure.setPrompt).not.toHaveBeenCalled();
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');
    expect(deps.onClose).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();

    guard.mockImplementation(() => undefined as never);
    const retry = render(deps, testPrompt, undefined, '', undefined, {
      ...overview, error: 'networkManage.error.pending-submission',
    });
    expect(retry.all.some(node => node.props.accessibilityRole === 'alert')).toBe(true);
    await button(retry.all, 'Retry switch').onPress?.();
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-testnet');
  });

  it.each(['sheet', 'footer', 'header'])('cancels verification via %s and ignores late success', async source => {
    const deps = setup();
    let resolve!: (value: string) => void;
    deps.probe.mockImplementationOnce(() => new Promise<string>(done => { resolve = done; }));
    const selection = render(deps, testPrompt, undefined, '', undefined, overview);
    const pending = button(selection.all, 'Confirm switch').onPress?.();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const inFlight = render(deps, testPrompt, undefined, '', undefined, overview);
    expect(button(inFlight.all, 'Confirm switch')).toMatchObject({
      disabled: true, loading: true, loadingLabel: 'Checking node…',
    });
    const sheet = inFlight.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>;
    expect(deps.settings.getSnapshot().busy).toBe(true);
    await button(selection.all, 'Confirm switch').onPress?.(); // Even a stale button cannot start a second verification.
    expect(deps.probe).toHaveBeenCalledTimes(1);
    if (source === 'sheet') sheet.onClose();
    else if (source === 'header') {
      expect(sheet.backAction).toMatchObject({ label: 'Back' });
      expect(sheet.backAction?.disabled).not.toBe(true);
      sheet.backAction?.onPress();
    } else button(inFlight.all, 'Cancel').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(testPrompt.endpoint, expect.objectContaining({ aborted: true }));
    resolve(NETWORKS['stellar-testnet'].networkPassphrase);
    await pending;
    expect(inFlight.setPrompt).toHaveBeenCalledWith(undefined);
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    expect(deps.onClose).toHaveBeenCalledTimes(source === 'sheet' ? 1 : 0);
  });

  it('requires a separate review to switch to a just-added node on another network', async () => {
    const endpoint = 'https://testnet.example.org';
    const deps = setup();
    const form = render(deps, { kind: 'add', id: 'stellar-testnet' }, 'stellar-testnet', endpoint, undefined, manage);
    await button(form.all, 'Add node').onPress?.();
    const added = { kind: 'added', id: 'stellar-testnet', endpoint } as const;
    expect(form.setPrompt).toHaveBeenLastCalledWith(added);
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-testnet']).toEqual([endpoint]);
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');

    const saved = render(deps, added, 'stellar-testnet', '', undefined, manage);
    button(saved.all, 'Use now').onPress?.();
    const prompt = { ...testPrompt, endpoint };
    expect(saved.setPrompt).toHaveBeenLastCalledWith(prompt);
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.probe).toHaveBeenCalledTimes(1);
    expect(deps.restart).not.toHaveBeenCalled();

    const review = render(deps, prompt, 'stellar-testnet', '', undefined, manage);
    expect(review.all.some(node => node.type === AppModal)).toBe(false);
    (review.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>).backAction?.onPress();
    expect(review.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(review.setHomeScreen).not.toHaveBeenCalled();
    expect(deps.onClose).not.toHaveBeenCalled();
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-testnet']).toEqual([endpoint]);

    await button(review.all, 'Confirm switch').onPress?.();
    expect(deps.probe).toHaveBeenCalledTimes(2);
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-testnet');
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-testnet']).toBe(endpoint);
  });

  it('presents visible and accessible management actions and preserves the current network', async () => {
    const endpoint = 'https://stellar-mainnet.example.org';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
    const list = render(deps, undefined, undefined, '', undefined, manage);
    expect(list.all.find(node => node.type === BottomSheet)?.props.title).toBe('Manage nodes');
    expect(list.all.find(node => node.type === SegmentedControl)?.props).toMatchObject({
      optionRole: 'tab', value: 'stellar-mainnet',
    });
    expect(text(list.all)).not.toContain('Default');
    expect(text(list.all)).not.toContain('Current node');
    expect(text(list.all)).not.toContain('Preset');
    expect(button(list.all, 'Use node: ' + NETWORKS['stellar-mainnet'].horizonUrl).accessibilityHint).toContain('Built-in node');
    expect(text(list.all)).not.toContain('Custom node');
    expect(React.isValidElement<Props>(button(list.all, 'Add node').children)).toBe(true);
    expect(menuAction(list.all, 'Remove node: ' + endpoint)).toMatchObject({ icon: 'trash', danger: true });
    expect(list.all.some(node => node.type === Pressable && node.props.accessibilityLabel === 'Remove node: ' + endpoint)).toBe(false);
    expect(button(list.all, 'Stellar Mainnet').accessibilityState?.selected).toBe(true);
    button(list.all, 'Stellar Testnet').onPress?.();
    expect(list.setExpanded).toHaveBeenCalledWith('stellar-testnet');
    button(list.all, 'Add node').onPress?.();
    expect(list.setPrompt).toHaveBeenCalledWith({ kind: 'add', id: 'stellar-mainnet' });
    await button(list.all, 'Test node: ' + endpoint).onPress?.();
    expect(deps.settings.getSnapshot().tests[JSON.stringify(['stellar-mainnet', endpoint])].status).toBe('reachable');
    expect(button(render(deps, undefined, undefined, '', undefined, manage).all, 'Test node: ' + endpoint).accessibilityHint).toContain('Last test: reachable');
    menuAction(list.all, 'Edit node: ' + endpoint).onPress();
    expect(list.setPrompt).toHaveBeenCalledWith({ kind: 'edit', id: 'stellar-mainnet', endpoint });
    expect(list.setInput).toHaveBeenCalledWith(endpoint);
    menuAction(list.all, 'Remove node: ' + endpoint).onPress();
    expect(list.setPrompt).toHaveBeenCalledWith({ kind: 'remove', id: 'stellar-mainnet', endpoint });
    button(list.all, 'Use node: ' + endpoint).onPress?.();
    expect(list.setPrompt).toHaveBeenCalledWith({ kind: 'select', id: 'stellar-mainnet', endpoint });
    const shell = list.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>;
    expect(shell.backAction).toMatchObject({ label: 'Back' });
    expect(list.all.some(node => node.type === NativeButton && node.props.label === 'Back')).toBe(false);
    shell.backAction?.onPress();
    expect(list.setHomeScreen).toHaveBeenCalledWith('overview');
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
  });

  it('adds, edits, and deletes an unselected custom node through the Home sheet and real controller', async () => {
    const endpoint = 'https://one.example.org';
    const replacement = 'https://two.example.org';
    const deps = setup();
    const empty = render(deps, undefined, undefined, '', undefined, manage);
    button(empty.all, 'Add node').onPress?.();
    const add = { kind: 'add', id: 'stellar-mainnet' } as const;
    expect(empty.setPrompt).toHaveBeenLastCalledWith(add);
    const field = render(deps, add, undefined, endpoint, undefined, manage);
    expect(field.all.find(node => node.type === Field)?.props.editable).toBe(true);
    await button(field.all, 'Add node').onPress?.();
    expect(deps.probe).toHaveBeenCalledWith(endpoint, expect.any(AbortSignal));
    expect(field.setPrompt).toHaveBeenLastCalledWith({ kind: 'added', id: 'stellar-mainnet', endpoint });
    const added = render(deps, { kind: 'added', id: 'stellar-mainnet', endpoint }, undefined, '', undefined, manage);
    button(added.all, 'Not now').onPress?.();

    const list = render(deps, undefined, undefined, '', undefined, manage);
    menuAction(list.all, 'Edit node: ' + endpoint).onPress();
    const edit = { kind: 'edit', id: 'stellar-mainnet', endpoint } as const;
    expect(list.setPrompt).toHaveBeenLastCalledWith(edit);
    const change = render(deps, edit, undefined, replacement, undefined, manage);
    await button(change.all, 'Save node').onPress?.();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toEqual([replacement]);
    expect(change.setPrompt).toHaveBeenLastCalledWith(undefined);

    const updatedList = render(deps, undefined, undefined, '', undefined, manage);
    menuAction(updatedList.all, 'Remove node: ' + replacement).onPress();
    const remove = { kind: 'remove', id: 'stellar-mainnet', endpoint: replacement } as const;
    expect(updatedList.setPrompt).toHaveBeenLastCalledWith(remove);
    const confirmRemoval = render(deps, remove, undefined, '', undefined, manage);
    await button(confirmRemoval.all, 'Remove node').onPress?.();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toEqual([]);
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-mainnet']).toBe(NETWORKS['stellar-mainnet'].horizonUrl);
    expect(confirmRemoval.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(deps.save).toHaveBeenCalledTimes(3);
    expect(deps.restart).not.toHaveBeenCalled();
  });

  it('preserves the old endpoint and entered text when the new node fails validation', async () => {
    const endpoint = 'https://one.example.org';
    const replacement = 'https://testnet.example.org';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
    const prompt = { kind: 'edit', id: 'stellar-mainnet', endpoint } as const;
    const edit = render(deps, prompt, undefined, replacement, undefined, manage);
    await button(edit.all, 'Save node').onPress?.();
    expect(edit.setError).toHaveBeenLastCalledWith('networkManage.error.wrong-network');
    expect(edit.setPrompt).not.toHaveBeenCalled();
    expect(edit.setInput).not.toHaveBeenCalled();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toEqual([endpoint]);
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('marks only the saved default, protects built-in and default nodes, and guards a stale removal', async () => {
    const endpoint = 'https://selected.example.org';
    const deps = setup({
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] },
      endpoints: { ...DEFAULT_NETWORK_PREFERENCES.endpoints, 'stellar-mainnet': endpoint },
    });
    const list = render(deps, undefined, undefined, '', undefined, manage);
    expect(text(list.all)).not.toContain('Built-in nodes cannot be edited or removed.');
    expect(text(list.all)).not.toContain('Select another node before editing or removing this one.');
    expect(text(list.all).split('\n').filter(line => line === 'Default')).toHaveLength(0);
    expect(button(list.all, 'Use node: ' + endpoint).accessibilityHint).toContain('Default node');
    for (const unavailable of [endpoint, NETWORKS['stellar-mainnet'].horizonUrl]) {
      expect(menuActions(list.all).some(action => action.accessibilityLabel === 'Edit node: ' + unavailable)).toBe(false);
      expect(menuActions(list.all).some(action => action.accessibilityLabel === 'Remove node: ' + unavailable)).toBe(false);
    }
    const remove = render(deps, { kind: 'remove', id: 'stellar-mainnet', endpoint }, undefined, '', undefined, manage);
    await button(remove.all, 'Remove node').onPress?.();
    expect(remove.setError).toHaveBeenLastCalledWith('networkManage.error.selected-node-protected');
    expect(deps.settings.getSnapshot().preferences.endpoints['stellar-mainnet']).toBe(endpoint);
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
  });
});

describe('distinct network sheet Back and Close', () => {
  const shell = (result: ReturnType<typeof render>) =>
    result.all.find(node => node.type === BottomSheet)?.props as React.ComponentProps<typeof BottomSheet>;

  it('returns edit to the ordinary management list and then the same overview without saving', () => {
    const endpoint = 'https://one.example.org', changed = 'https://changed.example.org';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
    const overview = { mode: 'home' } as const;
    const manage = { ...overview, step: 'manage' } as const;
    expect(shell(render(deps, undefined, undefined, '', undefined, overview)).backAction).toBeUndefined();
    const edit = render(deps, { kind: 'edit', id: 'stellar-mainnet', endpoint }, undefined, changed, undefined, manage);
    expect(edit.all.filter(node => node.type === NativeButton).map(node => node.props.label)).toEqual(['Save node']);
    expect(shell(edit)).toMatchObject({ closeLabel: 'Close', backAction: { label: 'Back' } });
    shell(edit).backAction?.onPress();
    expect(edit.setInput).toHaveBeenLastCalledWith('');
    expect(edit.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(edit.setHomeScreen).not.toHaveBeenCalled();
    expect(deps.onClose).not.toHaveBeenCalled();
    const list = render(deps, undefined, undefined, '', undefined, manage);
    shell(list).backAction?.onPress();
    expect(list.setHomeScreen).toHaveBeenCalledWith('overview');
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.settings.getSnapshot().preferences.customNodes['stellar-mainnet']).toEqual([endpoint]);
  });

  it('returns from editing another node to the switch review with its exact original draft', () => {
    const selected = 'https://draft.testnet.example';
    const editing = 'https://other.testnet.example';
    const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-testnet': [selected, editing] } });
    const managedReview = { id: 'stellar-testnet', endpoint: selected } as const;
    const options = { mode: 'home', managedReview } as const;
    const form = render(deps, { kind: 'edit', id: 'stellar-testnet', endpoint: editing }, undefined,
      'https://changed.testnet.example', undefined, options);
    shell(form).backAction?.onPress();
    expect(form.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(form.setManagedReview).not.toHaveBeenCalled();
    const list = render(deps, undefined, undefined, '', undefined, options);
    shell(list).backAction?.onPress();
    expect(list.setPrompt).toHaveBeenLastCalledWith({ kind: 'select', ...managedReview });
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    expect(deps.settings.getSnapshot().preferences.networkId).toBe('stellar-mainnet');
  });

  it.each(['home', 'browser'] as const)('closes the whole %s chooser from an unsaved add draft', mode => {
    const deps = setup();
    const form = render(deps, { kind: 'add', id: 'stellar-mainnet' }, undefined, 'https://draft.example.org', undefined,
      { mode, step: 'manage' });
    expect(form.all.filter(node => node.type === NativeButton).map(node => node.props.label)).toEqual(['Add node']);
    expect(shell(form).backAction).toMatchObject({ label: 'Back' });
    shell(form).onClose();
    expect(form.setInput).toHaveBeenLastCalledWith('');
    expect(form.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(deps.onClose).toHaveBeenCalledTimes(1);
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });

  it.each(['back', 'close'] as const)('retires an add-node probe on browser %s and never saves its late result', async action => {
    const deps = setup();
    const prompt = { kind: 'add', id: 'stellar-mainnet' } as const;
    const endpoint = 'https://node.example.org';
    let resolve!: (value: string) => void;
    deps.probe.mockImplementationOnce(() => new Promise<string>(done => { resolve = done; }));
    const form = render(deps, prompt, undefined, endpoint);
    const pending = button(form.all, 'Add node').onPress?.();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const waiting = render(deps, prompt, undefined, endpoint);
    if (action === 'back') shell(waiting).backAction?.onPress(); else shell(waiting).onClose();
    resolve(NETWORKS['stellar-mainnet'].networkPassphrase);
    await pending;
    expect(deps.probe).toHaveBeenCalledWith(endpoint, expect.objectContaining({ aborted: true }));
    expect(waiting.setInput).toHaveBeenLastCalledWith('');
    expect(waiting.setPrompt).toHaveBeenLastCalledWith(undefined);
    expect(deps.onClose).toHaveBeenCalledTimes(action === 'close' ? 1 : 0);
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
  });
});

it.each(['home', 'browser'] as const)('uses explicit selection, refresh and scoped overflow for the full exact URL in %s', mode => {
  const endpoint = 'https://very-long-horizon-service.example.org:8443/custom/some/long/path';
  const deps = setup({ customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
  const result = render(deps, undefined, undefined, '', undefined, { mode, step: 'manage' });
  const row = result.all.find(n => n.type === NetworkNodeRow &&
    (n.props as React.ComponentProps<typeof NetworkNodeRow>).endpoint === endpoint) as
    React.ReactElement<React.ComponentProps<typeof NetworkNodeRow>>;
  expect(row).toBeDefined();
  const rendered = nodes(NetworkNodeRow(row.props));
  expect(rendered.find(n => n.type === Text && n.props.children === endpoint)?.props.selectable).toBe(true);
  expect(rendered.some(n => n.type === Pressable && n.props.accessibilityLabel === endpoint)).toBe(false);
  const selection = button(rendered, 'Use node: ' + endpoint);
  expect(selection).toMatchObject({ accessibilityRole: 'radio', accessibilityState: { checked: false, disabled: false } });
  const actions = rendered.filter(n => n.type === AnchoredActionMenu).map(n => (n.props as React.ComponentProps<typeof AnchoredActionMenu>).actions).flat();
  expect(actions.map(n => n.id)).toEqual(mode === 'home' ? ['edit', 'remove'] : ['remove']);
  expect(rendered.filter(n => n.type === Pressable).map(n => n.props.accessibilityLabel)).toEqual([
    'Use node: ' + endpoint, 'Test node: ' + endpoint,
  ]);
  selection.onPress?.();
  expect(result.setPrompt).toHaveBeenCalledWith({ kind: 'select', id: 'stellar-mainnet', endpoint });
  expect(deps.save).not.toHaveBeenCalled();
  expect(deps.probe).not.toHaveBeenCalled();
});

it('retains the browser-only custom selected-node verified removal, while Home protects that saved default', () => {
  const endpoint = 'https://custom.example.org';
  const deps = setup({ endpoints: { ...DEFAULT_NETWORK_PREFERENCES.endpoints, 'stellar-mainnet': endpoint },
    customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-mainnet': [endpoint] } });
  const home = render(deps, undefined, undefined, '', undefined, { mode: 'home', step: 'manage' });
  const browser = render(deps);
  expect(menuActions(home.all).some(a => a.accessibilityLabel?.endsWith(endpoint))).toBe(false);
  expect(menuActions(browser.all).filter(a => a.accessibilityLabel?.endsWith(endpoint)).map(a => a.id)).toEqual(['remove']);
  expect(button(browser.all, 'Use node: ' + endpoint).accessibilityState).toMatchObject({ checked: true, disabled: true });
  menuAction(browser.all, 'Remove node: ' + endpoint).onPress();
  expect(browser.setPrompt).toHaveBeenCalledWith({ kind: 'remove', id: 'stellar-mainnet', endpoint });
  expect(deps.save).not.toHaveBeenCalled();
});

it('node editor uses exactly the existing outer body inset without a duplicate card, while preserving exact input', () => {
  const deps = setup();
  const endpoint = 'https://node.example.org/custom/path';
  const prompt = { kind: 'edit', id: 'stellar-mainnet', endpoint } as const;
  const result = render(deps, prompt, undefined, endpoint, undefined, { mode: 'home', step: 'manage' });
  const component = result.all.find(n => n.type === NetworkNodeEditor) as React.ReactElement<React.ComponentProps<typeof NetworkNodeEditor>>;
  const body = NetworkNodeEditor(component.props);
  const direct = nodes(body);
  expect(direct.some(n => n.type === View)).toBe(false);
  expect(direct.find(n => n.type === Field)?.props).toMatchObject({ value: endpoint, maxLength: 2048, editable: true });
  expect(direct.find(n => n.type === NativeButton)?.props).toMatchObject({ label: 'Save node', disabled: true });
});

it('shows compact current node live health in Home when there is evidence, not an invented selection check', () => {
  const deps = setup();
  const endpoint = NETWORKS['stellar-mainnet'].horizonUrl;
  const monitor: NodeHealthMonitor = {
    getSnapshot: () => ({ endpoint, generation: 2, phase: 'healthy' }),
    subscribe: () => () => undefined, retry: jest.fn(),
  };
  const result = render(deps, undefined, undefined, '', monitor, { mode: 'home', step: 'manage' });
  expect(button(result.all, 'Test node: ' + endpoint).accessibilityHint).toContain('Basic connection verified');
  expect(text(result.all)).not.toContain('Connection check covers only node reachability and network identity. Balance and activity requests may still fail.');
  expect(button(result.all, 'Use node: ' + endpoint).accessibilityState).toMatchObject({ checked: true, disabled: true });
  expect(deps.save).not.toHaveBeenCalled();
});
