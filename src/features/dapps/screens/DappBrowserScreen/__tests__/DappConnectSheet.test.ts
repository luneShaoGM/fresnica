import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { BottomSheet } from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard/AccountIdentity';
import { AccountAvatar } from '@features/contacts/AccountAvatar';
import { DappApprovalIntro } from '../../../DappApprovalIntro';
import { DappCatalogIcon } from '../../../DappCatalogIcon';

import { DappConnectSheet } from '../DappConnectSheet';

jest.mock('../../../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme) };
});

type Props = {
  children?: React.ReactNode;
  onClose?: () => void;
  onPress?: () => void;
  title?: string;
  closeLabel?: string;
};

function elements(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(elements)];
}

it('uses the shared sheet title and reject action without changing the allow actions', () => {
  const onReject = jest.fn();
  const onAllowOnce = jest.fn();
  const onAllowAlways = jest.fn();
  const nodes = elements(DappConnectSheet({
    visible: true,
    origin: 'https://example.org',
    address: 'GACCOUNT',
    accountName: 'Test wallet',
    networkLabel: 'Mainnet',
    onReject,
    onAllowOnce,
    onAllowAlways,
  }));

  const sheet = nodes.find(node => node.type === BottomSheet);
  expect(sheet?.props).toMatchObject({
    title: 'dapps.permission.connectTitle', closeLabel: 'dapps.permission.reject', variant: 'content',
  });
  expect(nodes.find(node => node.type === ScrollView)?.props).toMatchObject({ style: { flexGrow: 0, flexShrink: 1, minHeight: 0 } });
  const account = nodes.find(node => node.type === AccountIdentity);
  expect(account?.props).toMatchObject({
    address: 'GACCOUNT',
    name: 'Test wallet',
    avatar: expect.objectContaining({ type: AccountAvatar, props: { address: 'GACCOUNT', active: false, size: 38 } }),
  });
  const body = nodes.find(node => node.type === DappApprovalIntro);
  expect(body?.props).toMatchObject({ origin: 'https://example.org', notice: 'dapps.permission.connectMessage' });
  expect(nodes.some(node => node.type === Text && node.props.children === 'dapps.permission.connectTitle')).toBe(false);
  sheet?.props.onClose?.();
  expect(onReject).toHaveBeenCalledTimes(1);
  expect(onAllowOnce).not.toHaveBeenCalled();
  expect(onAllowAlways).not.toHaveBeenCalled();
  expect(nodes.filter(node => node.type === Pressable).map(node => node.props.onPress)).toEqual([onAllowOnce, onAllowAlways]);
});

it('reuses only the exact site’s cached catalog icon and displays the actual origin', () => {
  const entry = { id: 'blend', title: 'Blend', websiteUrl: 'https://example.org/catalog', description: '', category: '' };
  const known = elements(DappApprovalIntro({ origin: 'https://example.org', entry, notice: 'Review' }));
  expect(known.find(node => node.type === DappCatalogIcon)?.props).toMatchObject({ entry, online: false, loadWhenVisible: true });
  expect(known.some(node => node.type === Text && node.props.children === 'https://example.org')).toBe(true);

  const origin = 'https://example.org:8443';
  const url = origin + '/review?id=sample';
  const unknown = elements(DappApprovalIntro({ origin, url, entry, notice: 'Review' }));
  expect(unknown.some(node => node.type === DappCatalogIcon)).toBe(false);
  expect(unknown.filter(node => node.type === Text).map(node => node.props.children))
    .toEqual(['example.org:8443', origin, url, 'Review']);
});
