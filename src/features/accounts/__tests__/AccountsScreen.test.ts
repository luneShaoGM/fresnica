import React, { useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { defaultTheme } from '@ui/theme';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { PendingBackupBadge } from '../PendingBackupBadge';
import { AppIcon } from '@ui/components/AppIcon';
import { Button, ListRow } from '@ui/components';
import { BottomSheet } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type { AccountRecord } from '../../../capabilities/account/types';
import { AccountsScreen } from '../AccountsScreen';
import { AccountDetailsScreen } from '../AccountDetailsScreen';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { CopyAddressButton } from '../CopyAddressButton';
import { AccountAvatar } from '../../contacts/AccountAvatar';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return { ...actual, useState: jest.fn(), useEffect: jest.fn(), useRef: (initial: unknown) => ({ current: initial }) };
});

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

let mockHideAddresses = false;

jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    displayPreferences: { discreetHome: mockHideAddresses },
    t: (key: string) =>
      ({
        'accounts.access.readOnly': 'Read-only',
        'common.back': '返回',
        'settings.accounts': '账户',
        'accounts.sort.moveUp': 'Move up',
        'accounts.sort.moveDown': 'Move down',
        'accounts.sort.error': 'Unable to reorder accounts.',
        'accounts.sort.open': 'Reorder accounts',
        'accounts.sort.done': 'Done reordering',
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
  accessibilityHint?: string;
  accessibilityLiveRegion?: string;
  label?: string;
  title?: string;
  appearance?: string;
  size?: string;
  variant?: string;
  icon?: React.ReactNode;
  accessibilityState?: Readonly<{ disabled?: boolean }>;
  children?: React.ReactNode;
  disabled?: boolean;
  visible?: boolean;
  onPress?: unknown;
  style?: unknown;
  showsVerticalScrollIndicator?: boolean;
  numberOfLines?: number;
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
  if (node.type === AccountIdentity) {
    visit(AccountIdentity((node as React.ReactElement<React.ComponentProps<typeof AccountIdentity>>).props), callback);
    return;
  }
  if (node.type === PendingBackupBadge) {
    visit(PendingBackupBadge(), callback);
    return;
  }
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

describe('AccountsScreen sort controls', () => {
  beforeEach(() => {
    mockHideAddresses = false;
    mockedUseState.mockReset();
    mockedUseState.mockImplementation((initial: unknown) => [initial, jest.fn()]);
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('distinguishes signable Classic, read-only and contract accounts', () => {
    const root = AccountsScreen({
      accounts: [account('signable'), account('watch'), { ...account('contract'), identityKind: 'contract' }],
      isWatchOnlyAccount: id => id === 'watch',
      onBack: jest.fn(),
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
    });
    const content: React.ReactNode[] = [];
    visit(root, element => content.push(element.props.children));
    expect(content.filter(item => item === 'Read-only')).toHaveLength(2);
    expect(content).not.toContain('accounts.select.kind.classic');
    expect(content).toContain('accounts.select.kind.contract');
  });

  it('places the pending account in the normal ordered rows without authorizing account details or an avatar request', () => {
    const onOpen = jest.fn();
    const onOpenAccount = jest.fn();
    const draft = account('awaiting-backup');
    const props: Omit<React.ComponentProps<typeof AccountsScreen>, 'pendingBackup'> = {
      accounts: [account('verified'), draft],
      isWatchOnlyAccount: () => false,
      onBack: jest.fn(),
      onOpenAccount,
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
    };
    const tree = AccountsScreen({ ...props, pendingBackup: { accountId: draft.id, onOpen } });
    const entries: React.ReactElement<TestElementProps>[] = [];
    visit(tree, node => entries.push(node));
    expect(entries.some(node => node.props.children === 'awaiting-backup')).toBe(true);
    const recoveryLabel = [draft.label, 'accounts.backup.unverified', draft.address, 'networkManage.name.stellar-testnet'].join(', ');
    const recoveryRows = elementsWithLabel(tree, recoveryLabel);
    expect(recoveryRows).toHaveLength(1);
    expect(recoveryRows[0].type).toBe(Pressable);
    expect(recoveryRows[0].props.accessibilityHint).toBe('accounts.backup.complete');
    const isDot = (node: React.ReactElement<TestElementProps>) =>
      node.type === View && StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.backgroundColor ===
        defaultTheme.colors.negative;
    const rowContents: React.ReactElement<TestElementProps>[] = [];
    visit(recoveryRows[0], node => rowContents.push(node));
    const dots = rowContents.filter(isDot);
    expect(dots).toHaveLength(1);
    expect(StyleSheet.flatten(dots[0].props.style as StyleProp<ViewStyle>)).toMatchObject({ width: 6, height: 6 });
    expect(rowContents.some(node => node.props.children === 'accounts.backup.pendingBadge')).toBe(true);
    expect(rowContents.some(node => node.type === NativeButton)).toBe(false);
    expect(rowContents.some(node => node.type === AccountAvatar)).toBe(false);
    expect(rowContents.some(node => node.type === AccountAvatarImage)).toBe(true);
    (recoveryRows[0].props.onPress as () => void)();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpenAccount).not.toHaveBeenCalled();
    expect(entries.filter(node => node.type === AccountIdentity)).toHaveLength(2);
    expect(entries.filter(node => node.type === CopyAddressButton)).toHaveLength(0);

    const confirmed = AccountsScreen(props);
    expect(elementsWithLabel(confirmed, recoveryLabel)).toHaveLength(0);
    const confirmedRows: React.ReactElement<TestElementProps>[] = [];
    visit(confirmed, node => confirmedRows.push(node));
    expect(confirmedRows.some(isDot)).toBe(false);
  });

  it('uses the same address avatar in each row without loading hidden or unfocused avatars', () => {
    const visible = account('visible');
    const hidden = { ...account('hidden'), hidden: true };
    for (const active of [true, false]) {
      const root = AccountsScreen({
          accounts: [visible, hidden],
        active,
        isWatchOnlyAccount: () => false,
        onBack: jest.fn(),
        onOpenAccount: jest.fn(),
        onAddAccount: jest.fn(),
        onMoveAccount: jest.fn(),
      });
      const avatars: React.ComponentProps<typeof AccountAvatar>[] = [];
      visit(root, element => {
        if (element.type === AccountAvatar) {
          avatars.push((element as React.ReactElement<React.ComponentProps<typeof AccountAvatar>>).props);
        }
      });
      expect(avatars).toEqual([
        { address: visible.address, active, size: 34 },
        { address: hidden.address, active: false, size: 34 },
      ]);
    }
  });

  it('reuses identity in details while keeping the exact full address, copy and rename', () => {
    const selected = { ...account('selection'), address: 'G' + 'A'.repeat(55), hidden: true };
    const copyPublicText = jest.fn();
    const root = AccountDetailsScreen({
      account: selected,
      canHide: true,
      onRename: jest.fn(),
      onToggleHidden: jest.fn(),
      onDelete: jest.fn(),
      copyPublicText,
      onBack: jest.fn(),
    });
    const nodes: React.ReactElement<TestElementProps>[] = [];
    visit(root, node => nodes.push(node));
    expect(nodes.find(node => node.type === AccountIdentity)?.props).toMatchObject({
      address: selected.address, name: selected.label, showAddress: true,
    });
    expect(nodes.find(node => node.type === AccountAvatar)?.props).toEqual({
      address: selected.address, active: false, size: 38,
    });
    expect(nodes.find(node => node.type === CopyAddressButton)?.props).toMatchObject({
      address: selected.address, expandableAddress: true, compactInline: true, copyPublicText,
    });
    expect(nodes.some(node => node.props.label === 'accounts.rename.open' &&
      typeof node.props.onPress === 'function')).toBe(true);
  });

  it('explains and disables removal of the signer protecting a legacy backup', () => {
    const root = AccountDetailsScreen({
      account: account('selected'), canHide: true, protectsLegacyBackup: true,
      onRename: jest.fn(), onToggleHidden: jest.fn(), onDelete: jest.fn(), copyPublicText: jest.fn(), onBack: jest.fn(),
    });
    const nodes: React.ReactElement<TestElementProps>[] = [];
    visit(root, node => nodes.push(node));
    expect(nodes.find(node => node.props.title === 'accounts.visibility.hide')?.props).toMatchObject({disabled: true});
    expect(nodes.find(node => node.props.title === 'accounts.delete.open')?.props).toMatchObject({disabled: true});
    expect(nodes.some(node => node.props.children === 'accounts.backup.beforeRemovingSigner')).toBe(true);
  });

  it('only shows account management actions, including recovery, and keeps confirmations', () => {
    const onOpenRecovery = jest.fn();
    const root = AccountDetailsScreen({
      account: account('selected'), canHide: true, onOpenRecovery, onRename: jest.fn(),
      onToggleHidden: jest.fn(), onDelete: jest.fn(), copyPublicText: jest.fn(), onBack: jest.fn(),
    });
    const nodes: React.ReactElement<TestElementProps>[] = [];
    visit(root, node => nodes.push(node));
    const actions = nodes.filter(node => node.type === ListRow && node.props.appearance === 'settings');
    expect(actions.map(({ props }) => props.title)).toEqual([
      'recovery.title', 'accounts.visibility.hide', 'accounts.delete.open',
    ]);
    expect(actions[0].props.onPress).toBe(onOpenRecovery);
    expect(nodes.filter(node => node.type === BottomSheet).map(node => node.props)).toEqual([
      expect.objectContaining({ title: 'accounts.rename.title', avoidAndroidKeyboard: true }),
      expect.objectContaining({ title: 'accounts.visibility.hide', visible: false }),
      expect.objectContaining({ title: 'accounts.delete.title' }),
    ]);
  });

  it('hides only on confirmation, can cancel without mutation, and restores directly', async () => {
    const selected = account('selected');
    const onToggleHidden = jest.fn();
    const setHideConfirmation = jest.fn();
    const props = {
      account: selected, canHide: true, onRename: jest.fn(), onToggleHidden,
      onDelete: jest.fn(), copyPublicText: jest.fn(), onBack: jest.fn(),
    };
    const render = (overrides: Partial<React.ComponentProps<typeof AccountDetailsScreen>> = {}, openFor?: string) => {
      mockedUseState.mockReset();
      let call = 0;
      mockedUseState.mockImplementation((initial: unknown) =>
        ++call === 4 ? [openFor, setHideConfirmation] : [initial, jest.fn()]);
      const nodes: React.ReactElement<TestElementProps>[] = [];
      visit(AccountDetailsScreen({ ...props, ...overrides }), node => nodes.push(node));
      return nodes;
    };
    const press = (node: React.ReactElement<TestElementProps> | undefined) =>
      (node?.props.onPress as (() => void) | undefined)?.();
    const row = (nodes: React.ReactElement<TestElementProps>[], title: string) =>
      nodes.find(node => node.type === ListRow && node.props.title === title);
    press(row(render(), 'accounts.visibility.hide'));
    expect(setHideConfirmation).toHaveBeenLastCalledWith(selected.id);
    expect(onToggleHidden).not.toHaveBeenCalled();

    let nodes = render({}, selected.id);
    expect(nodes.find(node => node.type === BottomSheet && node.props.title === 'accounts.visibility.hide')?.props.visible).toBe(true);
    press(nodes.find(node => node.type === Button && node.props.label === 'common.cancel'));
    expect(setHideConfirmation).toHaveBeenLastCalledWith(undefined);
    expect(onToggleHidden).not.toHaveBeenCalled();

    for (const overrides of [{}, { canHide: false }, { active: false }]) {
      nodes = render(overrides, selected.id);
      press(nodes.find(node => node.type === Button && node.props.label === 'accounts.visibility.hide'));
    }
    expect(onToggleHidden).toHaveBeenCalledTimes(1);
    press(row(render({ account: { ...selected, hidden: true } }), 'accounts.visibility.restore'));
    expect(onToggleHidden).toHaveBeenCalledTimes(2);
  });

  it('uses the shared centered header and keeps Back wired', () => {
    const onBack = jest.fn();
    const root = AccountsScreen({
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

  it('puts Add and conditional Reorder in the header without duplicate buttons in the list', () => {
    const onAddAccount = jest.fn();
    const onMoveAccount = jest.fn();
    for (const accounts of [[], [account('single')], [account('visible'), { ...account('hidden'), hidden: true }]]) {
      const root = AccountsScreen({
          isWatchOnlyAccount: () => false, accounts, onOpenAccount: jest.fn(), onAddAccount, onMoveAccount, onBack: jest.fn(),
      });
      let actions: React.ComponentProps<typeof CenteredPageHeader>['actions'];
      visit(root, element => {
        if (element.type === CenteredPageHeader)
          actions = (element as React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>>).props.actions;
        expect(element.type).not.toBe(NativeButton);
      });
      expect(actions?.map(action => action.label)).toEqual(
        accounts.length > 1 ? ['Reorder accounts', 'Add account'] : ['Add account'],
      );
      const add = actions?.find(action => action.label === 'Add account');
      expect(add?.icon).toMatchObject({ type: AppIcon, props: { name: 'plus', size: 20 } });
      add?.onPress();
    }
    expect(onAddAccount).toHaveBeenCalledTimes(3);
    expect(onMoveAccount).not.toHaveBeenCalled();
  });

  it('uses the same header action to exit reorder mode', () => {
    const setSorting = jest.fn();
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([false, jest.fn()]).mockReturnValueOnce([true, setSorting]);
    const root = AccountsScreen({
      isWatchOnlyAccount: () => false, accounts: [account('a'), account('b')],
      onOpenAccount: jest.fn(), onAddAccount: jest.fn(), onMoveAccount: jest.fn(), onBack: jest.fn(),
    });
    let toggle: NonNullable<React.ComponentProps<typeof CenteredPageHeader>['actions']>[number] | undefined;
    visit(root, element => {
      if (element.type === CenteredPageHeader)
        toggle = (element as React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>>).props.actions?.[0];
    });
    expect(toggle).toMatchObject({ label: 'Done reordering', expanded: true, icon: { props: { name: 'check' } } });
    toggle?.onPress();
    expect(setSorting).toHaveBeenCalledTimes(1);
    expect(setSorting.mock.calls[0]?.[0](true)).toBe(false);
    expect(elementsWithLabel(root, 'Move up')).toHaveLength(2);
  });

  it('exposes disabled move boundaries to assistive technology and visually dims them', () => {
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([false, jest.fn()]).mockReturnValueOnce([true, jest.fn()]);
    const root = AccountsScreen({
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

  it('opens account details from the whole AS11 card and labels each network once', () => {
    const onOpenAccount = jest.fn();
    const root = AccountsScreen({
      accounts: [{ ...account('first'), networkId: 'stellar-mainnet' }, { ...account('hidden'), hidden: true }],
      isWatchOnlyAccount: () => false,
      onOpenAccount,
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    const contents: React.ReactNode[] = [];
    visit(root, element => {
      contents.push(element.props.children);
      if (element.props.accessibilityLabel?.includes('Gfirst') && typeof element.props.onPress === 'function')
        element.props.onPress();
    });
    expect(onOpenAccount).toHaveBeenCalledWith('first');
    expect(contents.filter(text => text === 'networkManage.name.stellar-testnet')).toHaveLength(1);
    expect(contents.filter(text => text === 'networkManage.name.stellar-mainnet')).toHaveLength(1);
    expect(contents).toContain('accounts.hidden');
  });

  it('only opens details for saved watch-only, hidden and backup-deferred rows', () => {
    const onOpenAccount = jest.fn();
    const accounts = [account('watch'), { ...account('hidden'), hidden: true }, account('later')];
    const root = AccountsScreen({
      accounts, onOpenAccount, deferredBackupAccountIds: ['later'],
      isWatchOnlyAccount: id => id === 'watch', onAddAccount: jest.fn(), onMoveAccount: jest.fn(), onBack: jest.fn(),
    });
    const nodes: React.ReactElement<TestElementProps>[] = [];
    visit(root, node => nodes.push(node));
    expect(nodes.filter(node => node.type === CopyAddressButton)).toHaveLength(0);
    expect(nodes.filter(node => node.props.children === 'networkManage.name.stellar-testnet')).toHaveLength(1);
    const buttons = nodes.filter(node => node.type === Pressable);
    expect(buttons).toHaveLength(accounts.length);
    for (const button of buttons) (button.props.onPress as () => void)();
    expect(onOpenAccount.mock.calls).toEqual([['watch'], ['hidden'], ['later']]);
  });

  it('keeps addresses out of both screens and the clipboard when address privacy is on', () => {
    mockHideAddresses = true;
    const address = 'G' + 'A'.repeat(55);
    const selected = { ...account('hidden-address'), address, label: address };
    const list = AccountsScreen({
      accounts: [selected], isWatchOnlyAccount: () => false, onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(), onMoveAccount: jest.fn(), onBack: jest.fn(),
    });
    const detail = AccountDetailsScreen({
      account: selected, canHide: true, onRename: jest.fn(), onToggleHidden: jest.fn(),
      onDelete: jest.fn(), copyPublicText: jest.fn(), onBack: jest.fn(),
    });
    for (const screen of [list, detail]) {
      let checked = false;
      visit(screen, node => {
        expect(node.type).not.toBe(CopyAddressButton);
        if (node.type === AccountIdentity) {
          checked = true;
          expect(node.props).toMatchObject({ address: '', name: 'accounts.defaultLabel', showAddress: false });
        }
        expect(node.props.accessibilityLabel).not.toEqual(expect.stringContaining(address));
      });
      expect(checked).toBe(true);
    }
  });

  it.each([
    [true, 'Wallet ' + 'G' + 'A'.repeat(55), ''],
    [true, 'Travel', 'Travel'],
    [false, 'G' + 'A'.repeat(55), 'G' + 'A'.repeat(55)],
  ] as const)('prefills rename safely with privacy=%s and label=%s', (privacy, label, expected) => {
    mockHideAddresses = privacy;
    const setDraft = jest.fn();
    const onRename = jest.fn();
    mockedUseState.mockImplementationOnce(() => [false, jest.fn()])
      .mockImplementationOnce((initial: string) => [initial, setDraft]);
    const detail = AccountDetailsScreen({
      account: { ...account('rename'), address: 'G' + 'A'.repeat(55), label },
      canHide: true, onRename, onToggleHidden: jest.fn(), onDelete: jest.fn(),
      copyPublicText: jest.fn(), onBack: jest.fn(),
    });
    const nodes: React.ReactElement<TestElementProps>[] = [];
    visit(detail, node => nodes.push(node));
    const edit = nodes.find(node => node.props.label === 'accounts.rename.open');
    (edit?.props.onPress as () => void)();
    expect(setDraft).toHaveBeenCalledWith(expected);
    expect(nodes.find(node => node.props.label === 'accounts.rename.field')?.props).toMatchObject({ value: expected });
    const save = nodes.find(node => node.props.label === 'accounts.rename.save');
    expect(save?.props.disabled).toBe(!expected);
    if (!expected) {
      (save?.props.onPress as () => void)();
      expect(onRename).not.toHaveBeenCalled();
    }
  });

  it('renders distinct colliding addresses without abbreviation', () => {
    const first = 'GABC' + 'A'.repeat(48) + 'CDEF';
    const second = 'GABC' + 'B'.repeat(48) + 'CDEF';
    const root = AccountsScreen({
      accounts: [{ ...account('first'), address: first }, { ...account('second'), address: second }],
      isWatchOnlyAccount: () => false,
      onOpenAccount: jest.fn(),
      onAddAccount: jest.fn(),
      onMoveAccount: jest.fn(),
      onBack: jest.fn(),
    });
    const rows: React.ReactElement<TestElementProps>[] = [];
    visit(root, node => rows.push(node));
    expect(rows.filter(node => node.type === AccountIdentity).map(node => node.props)).toEqual([
      expect.objectContaining({ fullAddress: true, address: first }),
      expect.objectContaining({ fullAddress: true, address: second }),
    ]);
  });

  it('announces an asynchronous reorder failure', async () => {
    mockedUseState.mockReturnValueOnce([undefined, jest.fn()]).mockReturnValueOnce([false, jest.fn()]).mockReturnValueOnce([true, jest.fn()]);
    const onMoveAccount = jest.fn().mockRejectedValue(new Error('write-failed'));
    const root = AccountsScreen({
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
