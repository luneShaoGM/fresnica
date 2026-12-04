import React, { useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { defaultTheme } from '@ui/theme';
import { NativeButton } from '@ui/components/NativeButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type { AccountRecord } from '../../../capabilities/account/types';
import { CopyAddressButton } from '../CopyAddressButton';
import { AccountsScreen } from '../AccountsScreen';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return { ...actual, useState: jest.fn() };
});

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string) =>
      ({
        'accounts.access.readOnly': 'Read-only',
        'common.back': '返回',
        'settings.accounts': '账户',
        'accounts.sort.moveUp': 'Move up',
        'accounts.sort.moveDown': 'Move down',
        'accounts.sort.error': 'Unable to reorder accounts.',
        'accounts.sort.open': 'Reorder accounts',
        'accounts.add.title': 'Add account',
      })[key] ?? key,
  }),
}));

const mockedUseState = useState as unknown as jest.Mock;

function account(id: string): AccountRecord {
  const now = new Date('2026-09-11T00:00:00.000Z');
  return {
    id,
    address: `G${id}`,
    identityKind: 'classic',
    networkId: 'stellar-testnet',
    label: id,
    sortOrder: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

type TestElementProps = Readonly<{
  accessibilityLabel?: string;
  accessibilityLiveRegion?: string;
  label?: string;
  size?: string;
  variant?: string;
  icon?: React.ReactNode;
  accessibilityState?: Readonly<{ disabled?: boolean }>;
  children?: React.ReactNode;
  disabled?: boolean;
  onPress?: unknown;
  style?: unknown;
  showsVerticalScrollIndicator?: boolean;
}>;

function elementsWithLabel(root: React.ReactNode, label: string): React.ReactElement<TestElementProps>[] {
  const matches: React.ReactElement<TestElementProps>[] = [];
  visit(root, element => {
    if (element.props.accessibilityLabel === label) matches.push(element);
  });
  return matches;
}

function visit(node: React.ReactNode, callback: (element: React.ReactElement<TestElementProps>) => void): void {
  if (!React.isValidElement<TestElementProps>(node)) return;

  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

describe('AccountsScreen sort controls', () => {
  beforeEach(() => {
    mockedUseState.mockReset();
    mockedUseState.mockImplementation((initial: unknown) => [initial, jest.fn()]);
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('labels read-only Classic and contract rows without labeling signable Classic rows', () => {
    const root = AccountsScreen({
      accounts: [account('signable'), account('watch'), { ...account('contract'), identityKind: 'contract' }],
      isWatchOnlyAccount: id => id === 'watch',
      copyPublicText: jest.fn(async () => undefined),
      onBack: jest.fn(),
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
    });
    const content: React.ReactNode[] = [];
    visit(root, element => content.push(element.props.children));
    expect(content.filter(item => item === 'Read-only')).toHaveLength(2);
    expect(content).not.toContain('accounts.select.kind.classic');
    expect(content).not.toContain('accounts.select.kind.contract');
  });

  it('uses the shared centered header and keeps Back wired', () => {
    const onBack = jest.fn();
    const root = AccountsScreen({
      copyPublicText: jest.fn(async () => undefined),
      isWatchOnlyAccount: () => false,
      accounts: [account('a'), account('b')],
      onBack,
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
    });
    let header: React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>> | undefined;
    visit(root, element => {
      if (element.type === CenteredPageHeader) header = element as typeof header;
    });
    expect(header?.props).toMatchObject({ title: '账户', backLabel: '返回', onBack });
    header?.props.onBack?.();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(elementsWithLabel(root, 'Move up')).toHaveLength(0);
  });

  it('keeps Add account available as a large native primary button for empty and hidden account lists', () => {
    const onAddAccount = jest.fn();
    const onOpenAccount = jest.fn();
    const onMoveAccount = jest.fn();
    const onBack = jest.fn();

    for (const accounts of [[], [account('visible'), { ...account('hidden'), hidden: true }]]) {
      const root = AccountsScreen({
        copyPublicText: jest.fn(async () => undefined),
        isWatchOnlyAccount: () => false,
        accounts,
        onOpenAccount,
        onAddAccount,
        onMoveAccount,
        onBack,
      });
      let add: React.ReactElement<TestElementProps> | undefined;
      visit(root, element => {
        if (element.type === NativeButton) add = element;
      });

      expect(add?.props).toMatchObject({
        label: 'Add account',
        size: 'lg',
        variant: 'primary',
        onPress: onAddAccount,
      });
      const icon = add?.props.icon;
      expect(React.isValidElement(icon)).toBe(true);
      if (React.isValidElement<{ children?: React.ReactNode }>(icon)) {
        expect(icon.props.children).toBe('＋');
      }

      const parentElements: React.ReactElement<TestElementProps>[] = [];
      visit(root, element => {
        if (
          React.Children.toArray(element.props.children).some(
            child =>
              React.isValidElement<{ label?: string }>(child) &&
              child.type === NativeButton &&
              child.props.label === 'Add account',
          )
        )
          parentElements.push(element);
      });
      expect(parentElements).toHaveLength(1);
      expect(StyleSheet.flatten(parentElements[0]?.props.style as StyleProp<ViewStyle>)).toMatchObject({
        marginHorizontal: 20,
        marginTop: 4,
      });

      (add?.props.onPress as () => void)();
    }

    expect(onAddAccount).toHaveBeenCalledTimes(2);
    expect(onOpenAccount).not.toHaveBeenCalled();
    expect(onMoveAccount).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('exposes disabled move boundaries to assistive technology and visually dims them', () => {
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([false, jest.fn()]).mockReturnValueOnce([true, jest.fn()]);
    const root = AccountsScreen({
      copyPublicText: jest.fn(async () => undefined),
      isWatchOnlyAccount: () => false,
      accounts: [account('a'), account('b')],
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    const [firstMoveUp, secondMoveUp] = elementsWithLabel(root, 'Move up');
    const [, lastMoveDown] = elementsWithLabel(root, 'Move down');

    expect(firstMoveUp.props).toMatchObject({ disabled: true, accessibilityState: { disabled: true } });
    expect(secondMoveUp.props).toMatchObject({ disabled: false, accessibilityState: { disabled: false } });
    expect(lastMoveDown.props).toMatchObject({ disabled: true, accessibilityState: { disabled: true } });

    const style = firstMoveUp.props.style as (state: { pressed: boolean }) => StyleProp<ViewStyle>;
    expect(StyleSheet.flatten(style({ pressed: false }))).toMatchObject({
      opacity: 0.45,
      backgroundColor: defaultTheme.colors.surfaceMuted,
    });
  });

  it('keeps the rendered reorder error passive to avoid a second TalkBack announcement', () => {
    mockedUseState.mockReset();
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([true, jest.fn()]).mockReturnValueOnce([false, jest.fn()]);

    const root = AccountsScreen({
      copyPublicText: jest.fn(async () => undefined),
      isWatchOnlyAccount: () => false,
      accounts: [account('a'), account('b')],
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    let errorElement: React.ReactElement<TestElementProps> | undefined;
    visit(root, element => {
      if (element.props.children === 'Unable to reorder accounts.') errorElement = element;
    });

    expect(errorElement).toBeDefined();
    expect(errorElement?.props.accessibilityLiveRegion).toBeUndefined();
  });

  it('keeps inline copy widgets inside the card but outside its navigation control', () => {
    const copyPublicText = jest.fn(async () => undefined);
    const root = AccountsScreen({
      accounts: [account('first'), { ...account('hidden'), hidden: true }],
      copyPublicText,
      isWatchOnlyAccount: () => false,      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    const copies: React.ReactElement<{ address: string; copyPublicText: typeof copyPublicText }>[] = [];
    visit(root, element => {
      if (element.type === CopyAddressButton)
        copies.push(element as React.ReactElement<{ address: string; copyPublicText: typeof copyPublicText }>);
    });
    expect(copies.map(element => element.props)).toEqual([
      { address: 'Gfirst', copyPublicText, numberOfLines: 1 },
      { address: 'Ghidden', copyPublicText, numberOfLines: 1 },
    ]);
    visit(root, element => {
      if (element.props.onPress) {
        visit(element.props.children, child => {
          expect(child.type).not.toBe(CopyAddressButton);
        });
      }
    });
  });

  it('does not truncate distinct account addresses with the same display abbreviation', () => {
    const first = 'GABC' + 'A'.repeat(48) + 'CDEF';
    const second = 'GABC' + 'B'.repeat(48) + 'CDEF';
    const root = AccountsScreen({
      accounts: [{ ...account('first'), address: first }, { ...account('second'), address: second }],
      copyPublicText: jest.fn(),
      isWatchOnlyAccount: () => false,      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    const copies: Array<React.ComponentProps<typeof CopyAddressButton>> = [];
    visit(root, element => {
      if (element.type === CopyAddressButton)
        copies.push(element.props as React.ComponentProps<typeof CopyAddressButton>);
    });
    expect(copies).toEqual([
      expect.objectContaining({ address: first, numberOfLines: 0 }),
      expect.objectContaining({ address: second, numberOfLines: 0 }),
    ]);
  });

  it('announces an asynchronous reorder failure', async () => {
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([false, jest.fn()]).mockReturnValueOnce([true, jest.fn()]);
    const onMoveAccount = jest.fn().mockRejectedValue(new Error('write-failed'));
    const root = AccountsScreen({
      copyPublicText: jest.fn(async () => undefined),
      isWatchOnlyAccount: () => false,
      accounts: [account('a'), account('b')],
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount,
      onBack: jest.fn(),
    });
    const [firstMoveDown] = elementsWithLabel(root, 'Move down');
    const onPress = firstMoveDown.props.onPress as () => Promise<void>;

    await onPress();

    expect(onMoveAccount).toHaveBeenCalledWith('a', 'down');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Unable to reorder accounts.');
  });
});
