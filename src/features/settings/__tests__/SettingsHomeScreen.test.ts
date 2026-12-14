import React from 'react';

import { ListRow, PrimaryTabHeader, Screen } from '@ui/components';
import { NativeScreen } from '@ui/components/NativeScreen';

import { createLocalization } from '../../../locale/localization';
import { defaultTheme } from '../../../ui/theme';
import { SettingsHomeScreen } from '../SettingsHomeScreen';
import { createStyles } from '../SettingsHomeScreen.styles';

jest.mock('@fresnica/ui-native', () => ({
  Screen: () => null,
}));

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => {
  const actual = jest.requireActual('../../../locale/localization') as typeof import('../../../locale/localization');
  return { useLocalization: () => actual.createLocalization('en') };
});

type NodeProps = Readonly<{
  children?: React.ReactNode;
  contentInset?: string;
  scrollable?: boolean;
  safeAreaEdges?: readonly string[];
  scroll?: boolean;
  padded?: boolean;
  title?: string;
  subtitle?: string;
  onPress?: () => void;
}>;

function collect(root: React.ReactNode, predicate: (element: React.ReactElement<NodeProps>) => boolean) {
  const matches: React.ReactElement<NodeProps>[] = [];

  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(node)) return;
    if (predicate(node)) matches.push(node);
    React.Children.forEach(node.props.children, visit);
  };

  visit(root);
  return matches;
}

function renderSettings(accountCount = 3) {
  const onOpenAccounts = jest.fn();
  const onOpenAddressBook = jest.fn();
  const onOpenGeneral = jest.fn();
  const onOpenAdvanced = jest.fn();
  const onOpenSecurity = jest.fn();
  const onOpenPrivacy = jest.fn();
  const onOpenConnectedDapps = jest.fn();
  const onOpenAbout = jest.fn();
  const onOpenSupport = jest.fn();
  const onOpenTerms = jest.fn();
  const root = SettingsHomeScreen({
    accountCount,
    onOpenAddressBook,
    onOpenAccounts,
    onOpenGeneral,
    onOpenAdvanced,
    onOpenSecurity,
    onOpenPrivacy,
    onOpenConnectedDapps,
    onOpenAbout,
    onOpenSupport,
    onOpenTerms,
  });
  return {
    root,
    callbacks: {
      onOpenAddressBook,
      onOpenAccounts,
      onOpenGeneral,
      onOpenAdvanced,
      onOpenSecurity,
      onOpenPrivacy,
      onOpenConnectedDapps,
      onOpenAbout,
      onOpenSupport,
      onOpenTerms,
    },
  };
}

describe('Settings Home native scroll integration', () => {
  it('keeps App safe area while the library supplies only scroll and content presentation', () => {
    const { root } = renderSettings();
    const [appScreen] = collect(root, element => element.type === Screen);
    const [nativeScreen] = collect(root, element => element.type === NativeScreen);

    expect(appScreen?.props).toMatchObject({
      scrollable: false,
      contentInset: 'none',
      safeAreaEdges: ['top', 'right', 'left'],
      safeAreaTone: 'surface',
    });
    expect(nativeScreen?.props).toMatchObject({ scroll: true, padded: false });
    expect(collect(root, element => element.type === PrimaryTabHeader)).toHaveLength(1);
    expect(collect(nativeScreen, element => element.type === PrimaryTabHeader)).toHaveLength(0);
    expect(collect(root, element => element.type === ListRow)).toHaveLength(10);

    const styles = createStyles(defaultTheme);
    expect(styles.content.paddingHorizontal).toBe(defaultTheme.spacing.md);
    expect(styles.content.paddingBottom).toBe(defaultTheme.spacing.sm);
  });

  it('wires all settings rows to their navigation actions', () => {
    const { root, callbacks } = renderSettings();
    const rows = collect(root, element => element.type === ListRow);
    const t = createLocalization('en').t;

    const interactive = [
      [t('settings.accounts'), callbacks.onOpenAccounts],
      [t('settings.addressBook'), callbacks.onOpenAddressBook],
      [t('settings.general'), callbacks.onOpenGeneral],
      [t('settings.advanced'), callbacks.onOpenAdvanced],
      [t('settings.security'), callbacks.onOpenSecurity],
      [t('settings.privacy'), callbacks.onOpenPrivacy],
      [t('settings.connectedDapps'), callbacks.onOpenConnectedDapps],
      [t('settings.about'), callbacks.onOpenAbout],
      [t('settings.support'), callbacks.onOpenSupport],
      [t('settings.terms'), callbacks.onOpenTerms],
    ] as const;
    for (const [title, action] of interactive) {
      const row = rows.find(element => element.props.title === title);
      expect(row?.props.onPress).toBe(action);
      row?.props.onPress?.();
      expect(action).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps the localized account count and labels General truthfully', () => {
    const localization = createLocalization('en');

    const zero = collect(renderSettings(0).root, element => element.type === ListRow);
    const many = collect(renderSettings(7).root, element => element.type === ListRow);

    expect(zero.find(element => element.props.title === localization.t('settings.accounts'))?.props.subtitle).toBe(
      localization.tPlural('settings.accountCount', 0),
    );
    expect(many.find(element => element.props.title === localization.t('settings.accounts'))?.props.subtitle).toBe(
      localization.tPlural('settings.accountCount', 7),
    );
    expect(many.find(element => element.props.title === localization.t('settings.general'))?.props.subtitle).toBe(
      localization.t('settings.generalDetail'),
    );
  });
});
