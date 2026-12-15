import React from 'react';
import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort } from '@capabilities/dapp-catalog/dappPublicMedia';
import { AccountAvatar } from '@features/contacts/AccountAvatar';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { AccountIdentity } from '@ui/components/AccountIdentityCard/AccountIdentity';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import type { DappReadGrant, DappPermissionStore } from '../../../../capabilities/dapp-interaction/dappPermissionStore';
import type { AccountRecord } from '../../../../capabilities/account/types';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { Button } from '@ui/components/Button/Button';
import { ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { defaultTheme } from '@ui/theme';
import { DappCatalogIcon } from '../../DappCatalogIcon';
import { DappListRow } from '../../DappListRow';
import { createDappRecentHistory } from '../../../../capabilities/dapp-interaction/dappRecentHistory';
import { ConnectedDappsScreen } from '../ConnectedDappsScreen';
import { createStyles as createDirectoryStyles } from '../DAppsScreen/styles';

const mockFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => mockFocused() }));
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useMemo: (factory: () => unknown) => factory(),
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => number) => getSnapshot(),
    useState: (initial: boolean) => [initial, () => undefined],
  };
});
jest.mock('@fresnica/ui-native', () => ({ Button: () => null, Screen: () => null }));
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../../../ui/theme', () => {
  const original = jest.requireActual('../../../../ui/theme') as typeof import('../../../../ui/theme');
  return {
    ...original,
    useThemedStyles: (factory: (theme: typeof original.defaultTheme) => unknown) => factory(original.defaultTheme),
  };
});

type NodeProps = Readonly<{ children?: React.ReactNode; label?: string; size?: string; accessibilityLabel?: string; forceFull?: boolean; style?: StyleProp<ViewStyle>; entry?: DappCatalogEntry; online?: boolean; media?: DappPublicMediaPort; loadWhenVisible?: boolean; value?: string; summaryLabel?: string; onPress?: () => void }>;
function find(
  root: React.ReactNode,
  match: (node: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps>[] {
  if (!React.isValidElement<NodeProps>(root)) return [];
  const children = root.props.children;
  return [
    ...(match(root) ? [root] : []),
    ...(React.isValidElement<React.ComponentProps<typeof DappListRow>>(root) && root.type === DappListRow
      ? find(DappListRow(root.props), match)
      : React.isValidElement<React.ComponentProps<typeof AccountIdentity>>(root) && root.type === AccountIdentity
        ? find(AccountIdentity(root.props), match)
        : React.Children.toArray(children).flatMap(child => find(child, match))),
  ];
}

const testnet = { origin: 'https://dex.example.org', networkId: 'stellar-testnet', accountId: 'wallet-1' };
const mainnet = { ...testnet, networkId: 'stellar-mainnet' };
const grants: DappReadGrant[] = [
  { ...testnet, createdAtUnixMs: 123 },
  { ...mainnet, createdAtUnixMs: 123 },
];
const revoke = jest.fn();
const permissions: DappPermissionStore = {
  has: () => false,
  grant: () => undefined,
  revoke,
  revokeAccount: () => undefined,
  list: networkId => grants.filter(grant => grant.networkId === networkId),
  subscribe: () => () => undefined,
  getRevision: () => 1,
};
const wallet = {
  id: 'wallet-1',
  address: 'GTEST',
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'My testnet',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date(0),
  updatedAt: new Date(0),
} as AccountRecord;

describe('S17 Connected dApps Settings UI', () => {
  beforeEach(() => revoke.mockReset());

  it('only lists grants for the active network and revokes an exact account/origin tuple', () => {
    const onBack = jest.fn();
    const view = ConnectedDappsScreen({
      permissions,
      accounts: [wallet],
      networkId: 'stellar-testnet',
      onBack,
    });
    const disconnect = find(
      view,
      node => node.type === Button && node.props.label === 'dapps.connected.disconnect',
    );
    expect(disconnect).toHaveLength(1);
    const text = JSON.stringify(view);
    expect(text).toContain('https://dex.example.org');
    expect(text).toContain('My testnet');
    expect(text).not.toContain('stellar-mainnet');
    disconnect[0].props.onPress?.();
    expect(revoke).toHaveBeenCalledWith(testnet);
    const [header] = find(view, node => node.type === CenteredPageHeader);
    expect(header?.props).toMatchObject({ title: 'dapps.connected.title', backLabel: 'common.back', onBack });
    expect(onBack).not.toHaveBeenCalled();
    if (React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header)) header.props.onBack?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('distinguishes same-label grants and revokes only the selected account and network without clearing Recent', () => {
    const other = { ...testnet, accountId: 'wallet-2' };
    const first = { ...wallet, address: `GABC${'A'.repeat(48)}WXYZ` };
    const second = { ...wallet, id: other.accountId, address: `GABC${'B'.repeat(48)}WXYZ` };
    let rows = [...grants, { ...other, createdAtUnixMs: 123 }];
    const store: DappPermissionStore = {
      ...permissions,
      list: network => rows.filter(row => row.networkId === network),
      revoke: scope => {
        revoke(scope);
        rows = rows.filter(row =>
          row.networkId !== scope.networkId || row.origin !== scope.origin || row.accountId !== scope.accountId);
      },
    };
    const replaceRecent = jest.fn();
    const recent = createDappRecentHistory({ read: () => [testnet.origin], replace: replaceRecent }, testnet.networkId);
    const props = { accounts: [first, second], permissions: store, networkId: testnet.networkId, onBack: jest.fn() };
    const screen = ConnectedDappsScreen(props);
    expect(find(screen, node => node.type === DappListRow)).toHaveLength(1);
    expect(find(screen, node => node.type === DappCatalogIcon)).toHaveLength(1);
    expect(find(screen, node => node.type === AccountIdentity)).toHaveLength(2);
    expect(find(screen, node => node.type === AccountAvatar).map(node => node.props)).toEqual(
      [first, second].map(account => ({ address: account.address, active: false, size: 38 })),
    );
    expect(find(screen, node => node.type === ReviewPublicValue).map(node => [node.props.value, node.props.forceFull]))
      .toEqual([[first.address, true], [second.address, true]]);
    const buttons = find(screen, node => node.type === Button);
    expect(buttons.map(node => node.props.accessibilityLabel)).toEqual(
      [first, second].map(account => `dapps.connected.disconnect, ${testnet.origin}, My testnet, ${account.address}`),
    );
    buttons[1].props.onPress?.();
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(other);
    expect(store.list(mainnet.networkId)).toEqual([grants[1]]);
    expect(find(ConnectedDappsScreen(props), node => node.type === Button)).toHaveLength(1);
    expect(recent.getSnapshot().origins).toEqual([testnet.origin]);
    expect(replaceRecent).not.toHaveBeenCalled();
  });

  it('uses the actual directory row and cache-only artwork without making grants into launch controls', () => {
    const entry: DappCatalogEntry = { id: 'dex', title: 'Dex', websiteUrl: testnet.origin + '/entry',
      description: '', category: '', iconUrl: 'https://public.example.org/icon.png' };
    const publicMedia = { available: true, loadIcon: jest.fn(), loadDetail: jest.fn() };
    const catalog = { readCached: jest.fn(() => ({ kind: 'ready', entries: [entry] })), load: jest.fn(), publicMedia } as unknown as DappCatalogPort;
    const screen = ConnectedDappsScreen({ permissions, catalog, accounts: [wallet], networkId: testnet.networkId, onBack: jest.fn() });
    expect(find(screen, node => node.type === DappListRow)).toHaveLength(1);
    const styles = createDirectoryStyles(defaultTheme);
    const [row] = find(screen, node => Array.isArray(node.props.style) &&
      StyleSheet.flatten(node.props.style)?.minHeight === styles.appRow.minHeight);
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({
      ...styles.appRow, ...styles.appRowFirst, ...styles.appRowLast, ...styles.groupRow,
    });
    expect(row.props.onPress).toBeUndefined();
    const [icon] = find(row, node => node.type === DappCatalogIcon);
    expect(icon.props).toMatchObject({ entry, media: publicMedia, online: false, loadWhenVisible: true, styles: styles.listIcon });
    expect(find(row, node => node.type === Pressable)).toHaveLength(0);
    expect(find(row, node => node.type === Button).map(button => button.props.size)).toEqual(['compact']);
    expect(find(row, node => node.props.children === entry.title)[0].props.style).toEqual(styles.appTitle);
    const [origin] = find(row, node => node.props.children === testnet.origin);
    expect(origin.props).toMatchObject({ selectable: true, style: styles.appSubtitle });
    expect(origin.props).not.toHaveProperty('numberOfLines', 2);
    expect(catalog.load).not.toHaveBeenCalled();
    expect(publicMedia.loadDetail).not.toHaveBeenCalled();
  });

  it('does not read the directory or hydrate logos while the management screen is unfocused', () => {
    const readCached = jest.fn(() => ({ kind: 'unavailable' as const }));
    mockFocused.mockReturnValueOnce(false);
    const view = ConnectedDappsScreen({ permissions, catalog: { readCached }, accounts: [wallet], networkId: testnet.networkId, onBack: jest.fn() });
    expect(readCached).not.toHaveBeenCalled();
    expect(find(view, node => node.type === DappCatalogIcon)[0].props).toMatchObject({ loadWhenVisible: false, online: false });
  });

  it('falls back to the actual origin on missing/failed cache, ambiguous listings, subdomain or port mismatch', () => {
    const named: DappCatalogEntry = { id: 'dex', title: 'Never use this label', websiteUrl: testnet.origin, description: '', category: '' };
    const catalogCases: DappCatalogPort['readCached'][] = [
      undefined, () => { throw Error('cache unavailable'); }, () => ({ kind: 'unavailable' }),
      ...[
        [named, { ...named, id: 'other' }],
        [{ ...named, websiteUrl: testnet.origin + ':444/' }],
        [{ ...named, websiteUrl: 'https://sub.dex.example.org/' }],
      ].map(entries => () => ({ kind: 'ready' as const, entries })),
    ];
    for (const readCached of catalogCases) {
      const view = ConnectedDappsScreen({ permissions, catalog: { readCached }, accounts: [wallet], networkId: testnet.networkId, onBack: jest.fn() });
      const [icon] = find(view, node => node.type === DappCatalogIcon);
      expect(icon.props).toMatchObject({ entry: { title: testnet.origin }, loadWhenVisible: false, online: false });
      expect(icon.props.media).toBeUndefined();
      expect(find(view, node => node.props.children === named.title)).toHaveLength(0);
      expect(find(view, node => node.type === Button)).toHaveLength(1);
    }
  });

  it('uses the shared compact address even when the account label is blank', () => {
    const address = `GABC${'A'.repeat(48)}WXYZ`;
    const screen = ConnectedDappsScreen({
      permissions,
      accounts: [{ ...wallet, label: '   ', address }],
      networkId: testnet.networkId,
      onBack: jest.fn(),
    });
    expect(find(screen, node => node.type === ReviewPublicValue)[0].props).toMatchObject({
      value: address, summaryLabel: 'GABC...WXYZ', forceFull: false,
    });
    expect(find(screen, node => node.props.children === 'accounts.defaultLabel')).toHaveLength(1);
    expect(find(screen, node => node.type === Button)[0].props.accessibilityLabel)
      .toBe(`dapps.connected.disconnect, ${testnet.origin}, GABC...WXYZ`);
  });

  it('uses a neutral shared avatar for a grant whose local account record is absent', () => {
    const screen = ConnectedDappsScreen({
      permissions, accounts: [], networkId: testnet.networkId, onBack: jest.fn(),
    });
    expect(find(screen, node => node.type === AccountIdentity)).toHaveLength(1);
    expect(find(screen, node => node.type === AccountAvatar)).toHaveLength(0);
    expect(find(screen, node => node.type === AccountAvatarImage)[0].props).toEqual({ size: 38 });
    expect(find(screen, node => node.type === ReviewPublicValue)[0].props).toMatchObject({
      value: testnet.accountId, forceFull: true,
    });
    const [disconnect] = find(screen, node => node.type === Button);
    disconnect.props.onPress?.();
    expect(revoke).toHaveBeenCalledWith(testnet);
  });

  it('does not misrepresent an unavailable permission store as an empty grant list', () => {
    const failed = {
      ...permissions,
      list: () => {
        throw new Error('db-unavailable');
      },
    };
    const view = ConnectedDappsScreen({
      permissions: failed,
      accounts: [wallet],
      networkId: 'stellar-testnet',
      onBack: () => undefined,
    });
    expect(JSON.stringify(view)).toContain('dapps.connected.loadFailed');
    expect(JSON.stringify(view)).not.toContain('dapps.connected.empty');
  });

  it('shows a truthful empty state when there are no grants for this network', () => {
    const view = ConnectedDappsScreen({
      permissions,
      accounts: [wallet],
      networkId: 'stellar-futurenet',
      onBack: () => undefined,
    });
    expect(
      find(view, node => node.type === Button && node.props.label === 'dapps.connected.disconnect'),
    ).toHaveLength(0);
    expect(JSON.stringify(view)).toContain('dapps.connected.empty');
  });
});
