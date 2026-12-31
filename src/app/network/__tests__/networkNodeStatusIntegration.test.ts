import React from 'react';
import { Pressable, Text } from 'react-native';
import { createNodeReadSession } from '@app/readModels/createNodeReadSession';
import { createLedgerReadRuntime } from '@app/readModels/LedgerReadRuntime';
import { createNetworkSettings } from '@capabilities/network/createNetworkSettings';
import { DEFAULT_NETWORK_PREFERENCES, NETWORKS, type NetworkId } from '@capabilities/network/networkPreferences';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { NetworkManagement } from '@features/settings/NetworkManagement';
import { NetworkNodeRow } from '@features/settings/NetworkNodeRow';
import { NetworkSwitchModal } from '@features/settings/NetworkSwitchModal';
import { AppIcon } from '@ui/components/AppIcon';
import { AnchoredActionMenu } from '@ui/components/SelectField/AnchoredActionMenu';
import { defaultTheme } from '@ui/theme';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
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

const main = 'stellar-mainnet', test = 'stellar-testnet';
type Surface = 'home' | 'browser' | 'settings';
const surfaces: Surface[] = ['home', 'browser', 'settings'];
const builtin = NETWORKS[main].horizonUrl;
const custom = 'https://custom-main.example:8443/ledger';
const other = NETWORKS[test].horizonUrl;
const selectedInactive = 'https://saved-testnet.example:8443/ledger';
type Element = React.ReactElement<Record<string, unknown>>;
function elements(root: React.ReactNode): Element[] {
  if (!React.isValidElement<Record<string, unknown>>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children as React.ReactNode).flatMap(elements)];
}
function setup(selected: string = builtin, savedOther: string = other) {
  const save = jest.fn(), restart = jest.fn();
  const probe = jest.fn(async (endpoint: string) => endpoint === selected || endpoint === builtin
    ? NETWORKS[main].networkPassphrase as string : NETWORKS[test].networkPassphrase as string);
  const settings = createNetworkSettings({
    initial: {
      ...DEFAULT_NETWORK_PREFERENCES, developerMode: true,
      endpoints: { [main]: selected, [test]: savedOther },
      customNodes: {
        [main]: selected === builtin ? [] : [selected],
        [test]: savedOther === other ? [] : [savedOther],
      },
    },
    store: { load: () => undefined, save }, probe, restart,
    assertCanSwitch: () => {}, isForeground: () => true,
  });
  return { settings, probe, save, restart };
}
function rowFrom(
  state: ReturnType<typeof setup>, surface: Surface, id: NetworkId, endpoint: string,
  monitor?: NodeHealthMonitor, draft = false,
) {
  let root: React.ReactNode;
  if (surface === 'settings') {
    root = NetworkManagement({ settings: state.settings, section: 'nodes', monitor });
  } else {
    jest.mocked(React.useState)
      .mockReturnValueOnce([id, jest.fn()])
      .mockReturnValueOnce([undefined, jest.fn()])
      .mockReturnValueOnce(['', jest.fn()])
      .mockReturnValueOnce([undefined, jest.fn()])
      .mockReturnValueOnce(['manage', jest.fn()])
      .mockReturnValueOnce([draft ? { id, endpoint } : undefined, jest.fn()]);
    root = NetworkSwitchModal({ settings: state.settings, monitor, mode: surface, onClose: jest.fn() });
  }
  const row = elements(root).find(n => n.type === NetworkNodeRow && n.props.endpoint === endpoint);
  if (!row) throw new Error('missing node row for ' + surface);
  const props = row.props as React.ComponentProps<typeof NetworkNodeRow>;
  const all = elements(NetworkNodeRow(props));
  const refresh = all.find(n => n.type === Pressable && n.props.accessibilityLabel === 'Test node: ' + endpoint);
  const selection = all.find(n => n.type === Pressable && n.props.accessibilityRole === 'radio');
  const menu = all.find(n => n.type === AnchoredActionMenu)?.props as React.ComponentProps<typeof AnchoredActionMenu> | undefined;
  return { props, all, refresh: refresh?.props as React.ComponentProps<typeof Pressable>, selection: selection?.props,
    menu: menu?.actions.map(a => a.id) ?? [], icons: all.filter(n => n.type === AppIcon).map(n => n.props),
    visibleText: all.filter(n => n.type === Text).map(n => n.props.children) };
}
async function settle() {
  for (let i = 0; i < 24; i++) await Promise.resolve();
}
beforeEach(() => jest.clearAllMocks());

describe('three network-node entrances project the same exact diagnostic evidence', () => {
  it.each([builtin, custom])('projects a node-level live failure ahead of old Reachable for selected %s', async endpoint => {
    const state = setup(endpoint);
    await state.settings.testNode(main, endpoint);
    const before = state.settings.getSnapshot().preferences;
    expect(state.settings.getSnapshot().tests[JSON.stringify([main, endpoint])].status).toBe('reachable');
    for (const fault of ['unavailable', 'wrong-network'] as const) {
      const node = createNodeReadSession({
        endpoint, networkPassphrase: NETWORKS[main].networkPassphrase,
        runtime: createLedgerReadRuntime(), probe: async () => NETWORKS[main].networkPassphrase,
        onState: jest.fn(), random: () => 1,
      });
      try {
        await settle();
        expect(node.getSnapshot().phase).toBe('healthy');
        for (const surface of surfaces) {
          const row = rowFrom(state, surface, main, endpoint, node);
          expect(row.props).toMatchObject({ current: true, selected: true, selectDisabled: true });
          expect(row.icons.map(icon => icon.name)).toEqual(['refresh', 'check']);
        }
        await expect(node.run(async () => { throw new NodeReadError(fault); })).rejects.toMatchObject({ kind: fault });
        expect(node.getSnapshot()).toMatchObject({ phase: fault === 'unavailable' ? 'cooldown' : 'wrong-network', failure: fault });
        for (const surface of surfaces) {
          const row = rowFrom(state, surface, main, endpoint, node);
          expect(row.icons.map(icon => icon.name)).toEqual(['refresh', 'warning']);
          expect(row.icons[1].color).toBe(defaultTheme.colors.negativeStrong);
          expect(row.visibleText).toEqual([endpoint]);
          expect(row.refresh.accessibilityHint).toContain('Last test: reachable');
          expect(row.refresh.accessibilityHint).not.toContain('Basic connection verified');
          if (fault === 'unavailable') {
            expect(row.refresh.accessibilityHint).toContain('Retrying connection');
            expect(row.refresh.accessibilityHint).toContain('The node is currently unavailable.');
            expect(row.refresh.accessibilityHint).not.toContain('Wrong network');
          } else {
            expect(row.refresh.accessibilityHint).toContain('Wrong network — reads blocked');
            expect(row.refresh.accessibilityHint).not.toContain('The node is currently unavailable.');
          }
          expect(row.refresh.accessibilityActions).toContainEqual({ name: 'showDetails', label: 'Connection details' });
          expect(row.menu).toEqual(endpoint === builtin || surface === 'home'
            ? ['health-details'] : ['health-details', 'remove']);
          expect(row.selection?.accessibilityState).toMatchObject({ checked: true, disabled: true });
        }
      } finally {
        node.close();
      }
    }
    expect(state.settings.getSnapshot().preferences).toBe(before);
    expect(state.save).not.toHaveBeenCalled();
    expect(state.restart).not.toHaveBeenCalled();
  });

  it.each([other, selectedInactive])('never assigns live health to an untested non-active network saved default %s', async endpoint => {
    const state = setup(builtin, endpoint);
    const node = createNodeReadSession({
      endpoint: builtin, networkPassphrase: NETWORKS[main].networkPassphrase,
      runtime: createLedgerReadRuntime(), probe: async () => NETWORKS[main].networkPassphrase,
      onState: jest.fn(),
    });
    try {
      await settle();
      expect(node.getSnapshot().phase).toBe('healthy');
      for (const surface of surfaces) {
        const row = rowFrom(state, surface, test, endpoint, node);
        expect(row.props).toMatchObject({ current: false, selected: true, selectDisabled: false });
        expect(row.props.monitor).toBeUndefined();
        expect(row.props.lastTest).toBeUndefined();
        expect(row.selection?.accessibilityState).toMatchObject({ checked: true, disabled: false });
        expect(row.selection?.accessibilityHint).toContain('Default node');
        expect(row.selection?.accessibilityHint).not.toContain('Current node');
        expect(row.icons.map(icon => icon.name)).toEqual(['refresh']);
        expect(row.visibleText).toEqual([endpoint]);
        expect(row.refresh.accessibilityHint).toBe('Not tested');
        expect(row.refresh.accessibilityActions).toBeUndefined();
        expect(row.menu).toEqual(endpoint === other || surface === 'home' ? [] : ['remove']);
      }
      const draft = rowFrom(state, 'home', test, endpoint, node, true);
      expect(draft.selection).toBeUndefined();
      expect(draft.visibleText).toEqual([endpoint, 'Default']);
      expect(draft.icons.map(icon => icon.name)).toEqual(['refresh']);
      expect(draft.refresh.accessibilityHint).toBe('Not tested');
      expect(draft.menu).toEqual([]);
    } finally {
      node.close();
    }
    expect(state.probe).not.toHaveBeenCalled();
    expect(state.save).not.toHaveBeenCalled();
    expect(state.restart).not.toHaveBeenCalled();
  });

  it.each([other, selectedInactive])('distinguishes manual mismatched network identity from unavailability on %s', async endpoint => {
    const state = setup(builtin, endpoint);
    state.probe.mockResolvedValueOnce(NETWORKS[main].networkPassphrase);
    await expect(state.settings.testNode(test, endpoint)).resolves.toMatchObject({ status: 'wrong-network' });
    for (const surface of surfaces) {
      const row = rowFrom(state, surface, test, endpoint);
      expect(row.icons.map(icon => icon.name)).toEqual(['refresh', 'warning']);
      expect(row.refresh.accessibilityHint).toContain('Last test: wrong network');
      expect(row.refresh.accessibilityHint).not.toContain('Last test: unavailable');
      expect(row.menu).toEqual(endpoint === other || surface === 'home' ? ['health-details'] : ['health-details', 'remove']);
    }
    state.probe.mockRejectedValueOnce(new NodeReadError('unavailable'));
    await expect(state.settings.testNode(test, endpoint)).resolves.toMatchObject({ status: 'unavailable' });
    for (const surface of surfaces) {
      const row = rowFrom(state, surface, test, endpoint);
      expect(row.icons.map(icon => icon.name)).toEqual(['refresh', 'warning']);
      expect(row.refresh.accessibilityHint).toContain('Last test: unavailable');
      expect(row.refresh.accessibilityHint).not.toContain('Last test: wrong network');
      expect(row.menu).toEqual(endpoint === other || surface === 'home' ? ['health-details'] : ['health-details', 'remove']);
    }
    expect(state.save).not.toHaveBeenCalled();
    expect(state.restart).not.toHaveBeenCalled();
  });
});
