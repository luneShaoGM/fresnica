import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import { NetworkNodeHealth } from '../NetworkNodeHealth';
import { NetworkSettingsScreen } from '../NetworkSettingsScreen';
import { NetworkManagement } from '../NetworkManagement';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));

jest.mock('@fresnica/ui-native', () => ({
  Button: () => null,
}));

jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

type NodeProps = Readonly<{
  children?: React.ReactNode;
  label?: string;
  value?: string;
  onPress?: () => void;
  onBack?: () => void;
  title?: string;
  backLabel?: string;
  size?: string;
  variant?: string;
  scrollable?: boolean;
  contentInset?: string;
  showsVerticalScrollIndicator?: boolean;
  style?: unknown;
  selectable?: boolean;
  numberOfLines?: number;
  section?: string;
}>;

function findAll(
  root: React.ReactNode,
  predicate: (element: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps>[] {
  const found: React.ReactElement<NodeProps>[] = [];
  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(node)) return;
    if (predicate(node)) found.push(node);
    React.Children.forEach(node.props.children, visit);
  };
  visit(root);
  return found;
}

function displayedText(root: React.ReactNode): string[] {
  return findAll(root, element => element.type === Text).flatMap(element =>
    React.Children.toArray(element.props.children).filter((child): child is string => typeof child === 'string'),
  );
}

const monitor = {
  getSnapshot: () => ({ endpoint: 'https://horizon-testnet.example', generation: 0, phase: 'healthy' as const }),
  subscribe: () => () => {},
  retry: jest.fn(),
};

describe('Network Settings native Back and read-only contract', () => {
  it('keeps initial-setup authentication reachable while the Settings child shows only node tools', () => {
    const settings = {} as NetworkSettings;
    const render = (showBack: boolean) =>
      NetworkSettingsScreen({
        onBack: jest.fn(),
        showBack,
        monitor,
        settings,
        network: { id: 'stellar-mainnet', horizonUrl: 'https://horizon.stellar.org', isMainnet: true },
      });
    expect(findAll(render(false), n => n.type === NetworkManagement)[0]?.props.section).toBe('all');
    expect(findAll(render(true), n => n.type === NetworkManagement)[0]?.props.section).toBe('nodes');
  });
  it('keeps Back callback, safe area, and the read-only node tools', () => {
    const onBack = jest.fn();
    const root = NetworkSettingsScreen({
      onBack, monitor,
      network: { id: 'stellar-testnet', horizonUrl: 'https://horizon-testnet.example', isMainnet: false },
    });
    const [header] = findAll(root, element => element.type === CenteredPageHeader);
    expect(header?.props).toMatchObject({ title: 'Network', backLabel: 'Back', onBack });
    header?.props.onBack?.();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(findAll(root, element => element.type === NetworkNodeHealth)[0]?.props).toEqual({ monitor, compact: true });
    expect(findAll(root, element => element.type === Screen)[0]?.props).toMatchObject({ scrollable: false, contentInset: 'none' });
    expect(findAll(root, element => element.type === ScrollView)[0]?.props.showsVerticalScrollIndicator).toBe(false);
  });

  it('preserves Testnet/Mainnet read-only states and exact network/Horizon projections', () => {
    for (const network of [
      { id: 'testnet-network-passphrase', horizonUrl: 'https://horizon-testnet.example', isMainnet: false },
      { id: 'public-network-passphrase', horizonUrl: 'https://horizon-mainnet.example', isMainnet: true },
    ]) {
      const root = NetworkSettingsScreen({ onBack: jest.fn(), network, monitor });
      const shown = displayedText(root);
      const infoRows = findAll(
        root,
        element => ['Network', 'Network ID', 'Current node'].includes(element.props.label ?? ''),
      );

      expect(shown).toContain('Current network');
      expect(shown).toContain('Read-only network profile');
      expect(shown.join(' ')).toContain('read-only');
      expect(infoRows.map(row => [row.props.label, row.props.value])).toEqual([
        ['Network', network.isMainnet ? 'Stellar Mainnet' : 'Stellar Testnet'],
        ['Network ID', network.id],
        ['Current node', network.horizonUrl],
      ]);
      expect(infoRows[2]?.props.value).toBe(network.horizonUrl);
      expect(findAll(root, element => element.type === CenteredPageHeader)).toHaveLength(1);
      expect(findAll(root, element => element.type === Pressable)).toHaveLength(0);
    }
  });
});
