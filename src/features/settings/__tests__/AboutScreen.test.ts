import React from 'react';
import { Text } from 'react-native';

import { ListRow } from '@ui/components';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { SettingsSubpage } from '../SettingsSubpage';

import { AboutScreen } from '../AboutScreen';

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
  onPress?: () => void;
  onBack?: () => void;
  title?: string;
  backLabel?: string;
  size?: string;
  variant?: string;
  scrollable?: boolean;
  contentInset?: string;
  showsVerticalScrollIndicator?: boolean;
  subtitle?: string;
  style?: unknown;
}>;

function findAll(
  root: React.ReactNode,
  predicate: (element: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps>[] {
  const matches: React.ReactElement<NodeProps>[] = [];
  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(node)) return;
    if (predicate(node)) matches.push(node);
    React.Children.forEach(node.props.children, visit);
  };
  visit(root);
  return matches;
}

it('uses the shared Settings page and only the actual version row from the design', () => {
  const onBack = jest.fn();
  const root = AboutScreen({ onBack, appName: 'App Display Name', appVersion: '1.2.3-test' });
  const [page] = findAll(root, node => node.type === SettingsSubpage);
  expect(page.props).toMatchObject({ title: 'About', onBack });
  page.props.onBack?.();
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(findAll(root, node => node.type === ListRow).map(({ props }) => [props.title, props.subtitle]))
    .toEqual([['App version', '1.2.3-test']]);
  expect(findAll(root, node => node.type === AppBrandMark)[0]?.props).toMatchObject({ variant: 'actions', size: 72 });
  expect(findAll(root, node => node.type === Text).map(({ props }) => props.children))
    .toEqual(['App Display Name', 'Stellar wallet']);
});

it('uses the design placeholder when no real version is supplied', () => {
  const root = AboutScreen({ onBack: jest.fn(), appName: 'Fresnica' });
  expect(findAll(root, node => node.type === ListRow)[0]?.props.subtitle).toBe('—');
});
