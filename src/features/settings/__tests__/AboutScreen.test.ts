import React from 'react';
import { ScrollView, Text } from 'react-native';

import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import { defaultTheme } from '../../../ui/theme';
import { AboutScreen } from '../AboutScreen';
import { createStyles } from '../AboutScreen.styles';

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
  value?: string;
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

describe('About Settings native Back control', () => {
  it('uses the centered header and keeps Back and the scroll view', () => {
    const onBack = jest.fn();
    const root = AboutScreen({ onBack, appName: 'Fresnica Wallet', projectName: 'Fresnica Mobile', isMainnet: true });
    const [header] = findAll(root, element => element.type === CenteredPageHeader);
    expect(header?.props).toMatchObject({ title: 'About', backLabel: 'Back', onBack });
    header?.props.onBack?.();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(findAll(root, element => element.type === Screen)[0]?.props).toMatchObject({ scrollable: false, contentInset: 'none' });
    expect(findAll(root, element => element.type === ScrollView)[0]?.props.showsVerticalScrollIndicator).toBe(false);
  });

  it('preserves supplied names and current network without internal runtime explanations', () => {
    const root = AboutScreen({
      onBack: jest.fn(),
      appName: 'App Display Name',
      projectName: 'Project Display Name',
      isMainnet: false,
    });
    const infoRows = findAll(root, element => typeof element.props.label === 'string' && !!element.props.value);
    const rows = infoRows.map(element => [element.props.label, element.props.value]);

    expect(rows).toEqual([
      ['Project', 'Project Display Name'],
      ['Network', 'Stellar Testnet'],
    ]);

    const text = findAll(root, element => element.type === Text).flatMap(element =>
      React.Children.toArray(element.props.children).filter(child => typeof child === 'string'),
    );
    expect(text).toContain('App Display Name');
    expect(text).toContain('Stellar wallet');
    expect(text.join(' ')).not.toMatch(/Compatibility|Native SDK|React Native/);

    const styles = createStyles(defaultTheme);
    expect(styles.header.minHeight).toBe(58);
    expect(styles.content.paddingBottom).toBe(38);
    expect(styles.infoRow.minHeight).toBe(56);
    expect(styles.headerSide.flexShrink).toBe(0);
  });
});

it('shows the current Mainnet profile instead of the old Testnet fixture', () => {
  const root = AboutScreen({ onBack: jest.fn(), appName: 'Fresnica', projectName: 'Mobile', isMainnet: true });
  expect(findAll(root, n => n.props.label === 'Network')[0]?.props.value).toBe('Stellar Mainnet');
});
