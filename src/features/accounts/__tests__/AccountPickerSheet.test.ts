import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { AccountRecord } from '@capabilities/account/types';
import { AppIcon } from '@ui/components/AppIcon';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { PendingBackupBadge } from '../PendingBackupBadge';
import { BottomSheet } from '@ui/components/BottomSheet';
import { createStyles as sheetStyles } from '@ui/components/BottomSheet/styles';
import { NativeButton } from '@ui/components/NativeButton';
import { defaultTheme } from '@ui/theme';

import { AccountAvatar } from '../../contacts/AccountAvatar';
import { AccountPickerSheet } from '../AccountPickerSheet';

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useEffect: jest.fn(),
    useRef: (initial: unknown) => ({ current: initial }),
    useState: jest.fn(),
  };
});

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));

const mockedUseEffect = useEffect as unknown as jest.Mock;
const mockedUseState = useState as unknown as jest.Mock;

function account(id: string, sortOrder: number): AccountRecord {
  const now = new Date('2026-09-14T00:00:00.000Z');
  return {
    id,
    address: `G${id}`,
    identityKind: 'classic',
    networkId: 'stellar-testnet',
    label: id,
    sortOrder,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

type TestElementProps = Readonly<{
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityHint?: string;
  accessibilityState?: Readonly<{ disabled?: boolean; selected?: boolean }>;
  children?: React.ReactNode;
  onPress?: unknown;
}>;

function findByLabel(root: React.ReactNode, label: string): React.ReactElement<TestElementProps> {
  let match: React.ReactElement<TestElementProps> | undefined;
  visit(root, element => {
    if (element.props.accessibilityLabel === label) match = element;
  });
  if (!match) throw new Error(`missing element: ${label}`);
  return match;
}

function visit(node: React.ReactNode, callback: (element: React.ReactElement<TestElementProps>) => void): void {
  if (!React.isValidElement<TestElementProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

function renderPicker(overrides: Partial<React.ComponentProps<typeof AccountPickerSheet>> = {}) {
  const props: React.ComponentProps<typeof AccountPickerSheet> = {
    accounts: [account('one', 0), account('two', 1)],
    selectedAccountId: 'one',
    visible: true,
    isWatchOnlyAccount: id => id === 'two',
    onRequestClose: jest.fn(),
    onSelectAccount: jest.fn(),
    onAddAccount: jest.fn(),
    ...overrides,
  };
  return { root: AccountPickerSheet(props), ...props };
}

function headerAdd(root: React.ReactElement<React.ComponentProps<typeof BottomSheet>>) {
  const action = root.props.headerActions?.find(item => item.label === 'Add account');
  if (!action) throw new Error('missing add account header action');
  return action;
}

const selectionError = 'Unable to save the default account. Your current account was not changed.';

describe('AccountPickerSheet', () => {
  beforeEach(() => {
    mockedUseEffect.mockReset();
    mockedUseEffect.mockImplementation(() => undefined);
    mockedUseState.mockReset();
    mockedUseState.mockImplementation((initial: unknown) => [initial, jest.fn()]);
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('masks displayed and spoken addresses, including labels derived from the public address', async () => {
    const first = { ...account('one', 0), label: '' };
    const second = { ...account('two', 1), label: 'Gtwo account' };
    const { root, onSelectAccount } = renderPicker({ accounts: [first, second], hideAddresses: true });
    const row = findByLabel(root, 'Account 2, Read-only');
    visit(root, element => {
      expect(element.props.accessibilityLabel ?? '').not.toContain(first.address);
      expect(element.props.accessibilityLabel ?? '').not.toContain(second.address);
      if (element.type === Text) {
        expect(React.Children.toArray(element.props.children).join('')).not.toContain(first.address);
        expect(React.Children.toArray(element.props.children).join('')).not.toContain(second.address);
      }
    });
    await (row.props.onPress as () => Promise<void>)();
    expect(onSelectAccount).toHaveBeenCalledWith(second.id);
  });

  it('marks the selected account and allows direct selection of another account', async () => {
    const { root, onRequestClose, onSelectAccount } = renderPicker();

    expect(root.type).toBe(BottomSheet);
    expect(findByLabel(root, 'one, Gone').props.accessibilityState).toMatchObject({ selected: true });
    const second = findByLabel(root, 'two, Read-only, Gtwo');
    expect(second.props.accessibilityState).toMatchObject({ selected: false });

    await (second.props.onPress as () => Promise<void>)();

    expect(onSelectAccount).toHaveBeenCalledWith('two');
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  it('shows the same ordered pending account and selects it through the regular picker callback', async () => {
    const pending = account('pending', 1);
    const isWatchOnlyAccount = jest.fn(() => false);
    const { root, onRequestClose, onSelectAccount } = renderPicker({
      accounts: [account('one', 0), account('two', 2)],
      pendingBackupAccount: pending,
      isWatchOnlyAccount,
    });
    const row = findByLabel(root, 'pending, Recovery backup not verified, Gpending');
    const rows: (string | undefined)[] = [];
    visit(root, node => { if (node.type === Pressable) rows.push(node.props.accessibilityLabel); });
    expect(rows).toEqual(['one, Gone', 'pending, Recovery backup not verified, Gpending', 'two, Gtwo']);
    expect(row.props.accessibilityRole).toBe('radio');
    expect(row.props.accessibilityState).toEqual({ disabled: false, selected: false });
    const children: unknown[] = [];
    visit(row, node => children.push(node.type));
    expect(children).toContain(PendingBackupBadge);
    expect(children).toContain(AccountAvatarImage);
    expect(children).not.toContain(AccountAvatar);
    expect(isWatchOnlyAccount).not.toHaveBeenCalledWith(pending.id);
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onSelectAccount).not.toHaveBeenCalled();
    expect(findByLabel(root, 'one, Gone').props.accessibilityState?.selected).toBe(true);
    const select = row.props.onPress as () => Promise<void>;
    await Promise.all([select(), select()]);
    expect(onSelectAccount).toHaveBeenCalledTimes(1);
    expect(onSelectAccount).toHaveBeenCalledWith(pending.id);
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  it('does not duplicate a pending account and masks its address in discreet mode', () => {
    const pending = { ...account('pending', 1), label: 'Gpending account' };
    const { root } = renderPicker({ accounts: [account('one', 0), pending], pendingBackupAccount: pending, hideAddresses: true });
    const row = findByLabel(root, 'Account 2, Recovery backup not verified');
    expect(row.props.onPress).toEqual(expect.any(Function));
    let badges = 0;
    visit(root, node => {
      if (node.type === PendingBackupBadge) badges += 1;
      expect(node.props.accessibilityLabel ?? '').not.toContain(pending.address);
      if (node.type === Text) expect(React.Children.toArray(node.props.children).join('')).not.toContain(pending.address);
    });
    expect(badges).toBe(1);
  });

  it('uses only a trailing selection check and keeps the read-only label visible', () => {
    const { root } = renderPicker({ selectedAccountId: 'two' });
    const first = findByLabel(root, 'one, Gone');
    const selected = findByLabel(root, 'two, Read-only, Gtwo');
    expect(first.props.accessibilityState?.selected).toBe(false);
    expect(selected.props.accessibilityState?.selected).toBe(true);
    const firstSlot = React.Children.toArray(first.props.children).at(-1);
    const selectedSlot = React.Children.toArray(selected.props.children).at(-1);
    expect(React.isValidElement<TestElementProps>(firstSlot) && firstSlot.props.children).toBeNull();
    expect(React.isValidElement<React.ComponentProps<typeof View>>(selectedSlot) && StyleSheet.flatten(selectedSlot.props.style)).toMatchObject({
      alignItems: 'center', width: sheetStyles(defaultTheme).pickerClose.width,
    });
    const icon = React.isValidElement<TestElementProps>(selectedSlot) && selectedSlot.props.children;
    expect(React.isValidElement(icon) && icon.type).toBe(AppIcon);
    expect(React.isValidElement(icon) && icon.props).toMatchObject({ name: 'check', size: 20 });
    const labels: React.ReactNode[] = [];
    visit(selected, node => { if (node.type === Text) labels.push(node.props.children); });
    expect(labels).toContain('Read-only');
    expect(labels).not.toContain('Current');
  });

  it('retries default persistence when the already-current account is selected explicitly', async () => {
    const onSelectAccount = jest.fn().mockRejectedValue(new Error('write-failed'));
    const { root, onRequestClose } = renderPicker({ onSelectAccount });

    await (findByLabel(root, 'one, Gone').props.onPress as () => Promise<void>)();

    expect(onSelectAccount).toHaveBeenCalledWith('one');
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(selectionError);
  });

  it('keeps the sheet open after a failed save and allows a retry', async () => {
    const onSelectAccount = jest.fn().mockRejectedValueOnce(new Error('write-failed')).mockResolvedValueOnce(undefined);
    const { root, onRequestClose } = renderPicker({ onSelectAccount });

    const select = findByLabel(root, 'two, Read-only, Gtwo').props.onPress as () => Promise<void>;
    await select();

    expect(onRequestClose).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(selectionError);
    await select();
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('shows an address-only eye in the shared header and keeps the picker open (%s)', hideAddresses => {
    const onToggleAddresses = jest.fn();
    const { root, onRequestClose, onSelectAccount } = renderPicker({ hideAddresses, onToggleAddresses });
    const eye = root.props.headerActions?.[0];
    expect(eye).toMatchObject({
      id: 'account-address-privacy',
      icon: hideAddresses ? 'eyeOff' : 'eye',
      label: hideAddresses ? 'Show account addresses' : 'Hide account addresses',
      disabled: false,
      selected: hideAddresses,
    });
    expect(headerAdd(root)).toBeDefined();
    eye?.onPress();
    expect(onToggleAddresses).toHaveBeenCalledTimes(1);
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onSelectAccount).not.toHaveBeenCalled();
    const row = findByLabel(root, hideAddresses ? 'one' : 'one, Gone');
    expect(row.props.accessibilityState).toMatchObject({ selected: true });
  });

  it('retires the already-rendered eye callback as soon as dismissal starts', () => {
    const onToggleAddresses = jest.fn();
    const { root, onRequestClose } = renderPicker({ hideAddresses: true, onToggleAddresses });
    const eye = root.props.headerActions?.[0];
    root.props.onClose();
    eye?.onPress();
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(onToggleAddresses).not.toHaveBeenCalled();
  });

  it('does not reveal addresses from a retired picker', () => {
    const onToggleAddresses = jest.fn();
    const { root } = renderPicker({ hideAddresses: true, visible: false, onToggleAddresses });
    const eye = root.props.headerActions?.[0];
    expect(eye?.disabled).toBe(true);
    eye?.onPress();
    expect(onToggleAddresses).not.toHaveBeenCalled();
  });

  it('uses the shared header action instead of a second button below the list', () => {
    const contract = { ...account('three', 2), address: 'CTHREE', identityKind: 'contract' } as const;
    const { root } = renderPicker({ accounts: [account('one', 0), account('two', 1), contract] });
    expect(root.props.headerActions).toHaveLength(1);
    expect(headerAdd(root)).toMatchObject({ icon: 'plus', label: 'Add account', disabled: false });
    expect(root.props.closeLabel).toBe('Close');
    visit(root, element => expect(element.type).not.toBe(NativeButton));
    for (const [label, kind] of [
      ['one', undefined],
      ['two', 'Read-only'],
      ['three', 'Contract account'],
    ] as const) {
      const address = label === 'three' ? 'CTHREE' : 'G' + label;
      const row = findByLabel(root, [label, kind, label === 'three' && 'Read-only', address].filter(Boolean).join(', '));
      const rowContent: React.ReactNode[] = [];
      visit(row, element => rowContent.push(element.props.children));
      if (kind) expect(rowContent).toContain(kind);
      else expect(rowContent).not.toContain('Read-only');
      expect(rowContent).not.toContain('Classic account');
      if (label === 'three') expect(rowContent).toContain('Read-only');
    }
  });

  it('leaves space above the list without helper text and keeps the failure banner below it', () => {
    mockedUseState.mockImplementation(() => ['error', jest.fn()]);
    const { root } = renderPicker();
    const scroll = root.props.children as React.ReactElement<React.ComponentProps<typeof ScrollView>>;
    expect(scroll.type).toBe(ScrollView);
    const headerStyles = sheetStyles(defaultTheme);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      paddingLeft: headerStyles.pickerHeader.paddingHorizontal,
      paddingRight: headerStyles.pickerHeader.paddingHorizontal,
      paddingTop: defaultTheme.spacing.md,
    });
    const children = React.Children.toArray(scroll.props.children) as React.ReactElement<React.ComponentProps<typeof Text>>[];
    expect(children).toHaveLength(2);
    const [list, failure] = children;
    expect(StyleSheet.flatten(list.props.style)?.borderWidth ?? 0).toBe(0);
    const rows = React.Children.toArray(list.props.children) as React.ReactElement<React.ComponentProps<typeof Pressable>>[];
    const dividers = rows.map(row => {
      const rowStyle = row.props.style;
      const layout = StyleSheet.flatten(typeof rowStyle === 'function' ? rowStyle({ pressed: false }) : rowStyle);
      expect(layout?.minHeight).toBe(62);
      expect(layout?.height).toBeUndefined();
      const contents = row.props.children;
      const divider = React.Children.toArray(typeof contents === 'function' ? contents({ pressed: false }) : contents).find(
        child => React.isValidElement<React.ComponentProps<typeof View>>(child) && child.props.pointerEvents === 'none',
      );
      return React.isValidElement<React.ComponentProps<typeof View>>(divider) ? StyleSheet.flatten(divider.props.style) : undefined;
    });
    expect(dividers).toEqual([expect.objectContaining({ start: 0, end: 0, height: StyleSheet.hairlineWidth }), undefined]);
    const sizes: number[] = [];
    visit(list, element => {
      if (element.type === AccountAvatar) sizes.push((element.props as React.ComponentProps<typeof AccountAvatar>).size ?? 0);
    });
    expect(sizes).toEqual([32, 32]);
    expect(failure.props.children).toBe(selectionError);
    expect(StyleSheet.flatten(failure.props.style)).toMatchObject({ borderWidth: 1, borderRadius: 11 });
  });

  it('marks an explicitly deferred account without disabling selection', async () => {
    const { root, onSelectAccount } = renderPicker({
      deferredBackupAccountIds: ['two'], isWatchOnlyAccount: () => false,
    });
    const row = findByLabel(root, 'two, Recovery backup not verified, Gtwo');
    expect(row.props.accessibilityState).toEqual({ disabled: false, selected: false });
    await (row.props.onPress as () => Promise<void>)();
    expect(onSelectAccount).toHaveBeenCalledWith('two');
  });

  it('omits Add where unavailable and never exposes an extra row or footer action', () => {
    const { root } = renderPicker({ onAddAccount: undefined });
    expect(root.props.headerActions).toBeUndefined();
    visit(root, element => expect(element.type).not.toBe(NativeButton));
  });

  it('uses the project address format but leaves colliding addresses readable at full length', () => {
    const first = { ...account('one', 0), address: 'G' + 'A'.repeat(55) };
    const second = { ...account('two', 1), address: 'GAAA' + 'B'.repeat(48) + 'AAAA' };
    const third = { ...account('three', 2), address: 'G' + 'C'.repeat(55) };
    const { root } = renderPicker({ accounts: [first, second, third] });
    const textValues: React.ReactNode[] = [];
    visit(root, element => { if (element.type === Text) textValues.push(element.props.children); });
    expect(textValues).toEqual(expect.arrayContaining([first.address, second.address, 'GCCC...CCCC']));
    expect(textValues).not.toContain('GAAA...AAAA');
  });

  it('dismisses before opening Add account and handles a repeated press once', () => {
    const calls: string[] = [];
    const { root, onSelectAccount } = renderPicker({
      onRequestClose: () => calls.push('close'),
      onAddAccount: () => calls.push('add'),
    });
    const add = headerAdd(root).onPress as () => void;
    add();
    add();
    expect(calls).toEqual(['close', 'add']);
    expect(onSelectAccount).not.toHaveBeenCalled();
  });

  it('ignores another selection, add action, and dismissal while saving', async () => {
    let finishSaving!: () => void;
    const saving = new Promise<void>(resolve => {
      finishSaving = resolve;
    });
    const { root, onSelectAccount, onRequestClose, onAddAccount } = renderPicker({
      onSelectAccount: jest.fn(() => saving),
    });
    const pending = (findByLabel(root, 'two, Read-only, Gtwo').props.onPress as () => Promise<void>)();
    await (findByLabel(root, 'one, Gone').props.onPress as () => Promise<void>)();
    (headerAdd(root).onPress as () => void)();
    root.props.onClose();
    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onAddAccount).not.toHaveBeenCalled();
    expect(onSelectAccount).toHaveBeenCalledTimes(1);
    finishSaving();
    await pending;
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});
