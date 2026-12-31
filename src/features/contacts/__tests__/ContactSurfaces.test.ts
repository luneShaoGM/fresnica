import { QrCameraPanel } from '@ui/components/QrCameraPanel';
import { AccountAvatar } from '../AccountAvatar';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, TextInput } from 'react-native';
import { AccountIdentityCard, BottomSheet, SectionedList } from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { CopyAddressButton } from '@features/accounts/CopyAddressButton';
import { SettingsSubpage } from '../../settings/SettingsSubpage';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectField } from '@ui/components/SelectField';
import type { Contact } from '@capabilities/contacts/contacts';
import { ContactEditor } from '../ContactEditor';
import { ParticipantCard } from '../ParticipantCard';
import { AddressBookScreen } from '../AddressBookScreen';
import { DestinationPicker } from '../DestinationPicker';
import { LocalQrScanSheet } from '../LocalQrScanSheet';
import type { OpenPublicGallery, PublicGalleryOwner, RecoveryGalleryOwner } from '../publicQrGallery';
import { RecipientScanSheet } from '../RecipientScanSheet';
import { contactShareUri } from '../contactBook';
import { SendFlowScreen } from '../../send/SendFlowScreen';
import { SendPayerCard } from '../../send/SendPayerCard';
import { SendPayerPicker } from '../../send/SendPayerPicker';
import { SendPartyPickerSheet } from '../SendPartyPickerSheet';
import { SendResultScreen } from '../../send/SendResultScreen';
import { SendReviewScreen } from '../../send/SendReviewScreen';
import { SendFormScreen } from '../../send/SendFormScreen';
import type { SendProductDependencies } from '../../send/sendProductFlow';
import type { AccountRecord } from '@capabilities/account/types';
import type { Recipient } from '../contactBook';
import type { ContactBook, ContactScanner } from '../contactBook';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useCallback: (fn: unknown) => fn,
  useContext: () => mockOpenGallery,
  useState: jest.fn(),
  useLayoutEffect: jest.fn(),
  useRef: jest.fn(),
  useEffect: jest.fn(),
  useImperativeHandle: jest.fn(),
  useSyncExternalStore: () => 0,
}));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useAppTheme: () => actual.defaultTheme, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

type Props = {
  closeLabel?: string;
  headerActions?: readonly Readonly<{ label: string; onPress(): void; disabled?: boolean }>[];
  backAction?: Readonly<{ label: string; onPress(): void; disabled?: boolean }>;
  appearance?: string;
  fullAddress?: boolean;
  children?: React.ReactNode;
  header?: React.ReactNode;
  sourceCard?: React.ReactNode;
  recipientCard?: React.ReactNode;
  avatar?: React.ReactElement<{ address: string; active?: boolean }>;
  label?: string;
  title?: string;
  action?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
  selectable?: boolean;
  numberOfLines?: number;
  multiline?: boolean;
  name?: string;
  address?: string;
  id?: string;
  initial?: { name: string; address: string; memo?: unknown };
  onPress?: () => void;
  onClose?: () => void;
  onChooseRecipient?: () => void;
  onContinue?: () => void;
  amount?: string;
  error?: string;
  memoType?: string;
  memoValue?: string;
  onBack?: () => void;
  onScanRecipient?: () => void;
  collisions?: ReadonlySet<string>;
  onChangeAmount?: (value: string) => void;
  onChangeDestination?: (value: string) => void;
  onChangeMemoValue?: (value: string) => void;
  onSelect?: (recipient: Recipient) => void;
  accounts?: readonly AccountRecord[];
  onChangeText?: (text: string) => void;
  isCurrent?: () => boolean;
  presentation?: string;
  memoText?: string;
  value?: string;
  disabled?: boolean;
  options?: readonly { value: string; label: string }[];
  onValueChange?: (value: string) => void;
  secondary?: string;
  sections?: readonly { title: string; data: readonly Contact[] }[];
  renderItem?: (item: Contact) => React.ReactElement<Props>;
  keyExtractor?: (item: Contact) => string;
  onCode?: (value: string) => void;
  onError?: () => void;
};
function renderScopedSendFlow(props: Parameters<typeof SendFlowScreen>[0]) {
  const entry = SendFlowScreen(props);
  return entry.type(entry.props);
}

function nodes(root: React.ReactNode, type: unknown): React.ReactElement<Props>[] {
  const result: React.ReactElement<Props>[] = [];
  const visit = (node: React.ReactNode) => {
    if (React.isValidElement<Props>(node)) {
      if (node.type === type) result.push(node);
      if (node.type === QrCameraPanel) {
        visit(QrCameraPanel(node.props as React.ComponentProps<typeof QrCameraPanel>));
      } else {
        React.Children.forEach(node.props.children, visit);
        visit(node.props.header);
      }
    }
  };
  visit(root);
  return result;
}
let mockOpenGallery: OpenPublicGallery | undefined;
let values: unknown[];
let refs: { current: unknown }[];
let stateIndex = 0;
let refIndex = 0;
function render<T>(fn: () => T): T {
  stateIndex = 0;
  refIndex = 0;
  return fn();
}
function button(root: React.ReactNode, label: string) {
  const found = [...nodes(root, NativeButton), ...nodes(root, NativeIconButton)].find(node => node.props.label === label);
  if (!found) throw new Error('button missing: ' + label);
  return found.props.onPress!;
}
const row: Contact = { id: 'one', networkId: 'test', name: 'Alice', address: 'GVALID' };
let rows: Contact[];
let book: ContactBook;
beforeEach(() => {
  mockOpenGallery = undefined;
  values = [];
  refs = [];
  rows = [row];
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const index = stateIndex++;
    if (!(index in values)) values[index] = initial;
    return [
      values[index],
      (next: unknown) => {
        values[index] = typeof next === 'function' ? next(values[index]) : next;
      },
    ] as ReturnType<typeof useState>;
  });
  jest.mocked(useRef).mockImplementation((initial?: unknown) => {
    const index = refIndex++;
    refs[index] ??= { current: initial };
    return refs[index] as ReturnType<typeof useRef>;
  });
  jest.mocked(useEffect).mockClear();
  book = {
    network: { id: 'test', networkPassphrase: 'test-passphrase' },
    store: {
      list: () => rows,
      save: jest.fn(),
      remove: jest.fn(),
      subscribe: () => () => {},
      getRevision: () => 0,
    },
    createId: () => 'new',
    isClassicAccountAddress: value => value === 'GVALID',
    output: { shareRequestUri: jest.fn(), copyRequestUri: jest.fn() },
    copyPublicText: jest.fn().mockResolvedValue(undefined),
  };
});
it('keeps the typed memo on same-family selection and clears it before choosing another family', () => {
  const initial = { ...row, memo: { type: 'hash' as const, value: 'ab'.repeat(32) } };
  const draw = () => render(() => ContactEditor({ book, initial, id: row.id, onClose: jest.fn() }));
  let field = nodes(draw(), SelectField)[0];
  expect(field.props.options?.map(option => option.value)).toEqual(['none', 'text', 'id', 'hash', 'return']);
  field.props.onValueChange!('hash');
  expect(values[3]).toBe(initial.memo.value);
  field.props.onValueChange!('return');
  expect(values[2]).toBe('return');
  expect(values[3]).toBe('');
  const root = draw();
  field = nodes(root, SelectField)[0];
  button(root, 'contacts.delete')();
  field.props.onValueChange!('text');
  expect(values[2]).toBe('return');
  expect(nodes(draw(), SelectField)[0].props.disabled).toBe(true);
});
it('keeps failed saves open, retries without losing input, and blocks a duplicate late save after success', () => {
  const onClose = jest.fn();
  jest.mocked(book.store.save).mockImplementationOnce(() => {
    throw new Error('disk-full');
  });
  const draw = () => render(() => ContactEditor({ book, initial: row, id: row.id, onClose }));
  button(draw(), 'contacts.save')();
  expect(onClose).not.toHaveBeenCalled();
  expect(values[4]).toBe('contacts.error.storage');
  const retry = button(draw(), 'contacts.save');
  retry();
  retry();
  expect(book.store.save).toHaveBeenCalledTimes(2);
  expect(book.store.save).toHaveBeenLastCalledWith(row);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it('requires delete confirmation, honors Keep against stale callbacks, and supports failed delete retry', () => {
  const onClose = jest.fn();
  const draw = () => render(() => ContactEditor({ book, initial: row, id: row.id, onClose }));
  button(draw(), 'contacts.delete')();
  expect(book.store.remove).not.toHaveBeenCalled();
  let root = draw();
  const staleDelete = button(root, 'contacts.delete');
  button(root, 'contacts.keep')();
  staleDelete();
  expect(book.store.remove).not.toHaveBeenCalled();
  button(draw(), 'contacts.delete')();
  root = draw();
  jest.mocked(book.store.remove).mockImplementationOnce(() => {
    throw new Error('disk-full');
  });
  button(root, 'contacts.delete')();
  expect(onClose).not.toHaveBeenCalled();
  button(draw(), 'contacts.delete')();
  expect(book.store.remove).toHaveBeenLastCalledWith('test', row.id);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it('requires the current confirmation after Keep and reopening, rejecting old confirm/Keep/open/save callbacks', () => {
  const onClose = jest.fn();
  const draw = () => render(() => ContactEditor({ book, initial: row, id: row.id, onClose }));
  let root = draw();
  const oldOpen = button(root, 'contacts.delete');
  const oldSave = button(root, 'contacts.save');
  oldOpen();
  root = draw();
  const confirmA = button(root, 'contacts.delete');
  const keepA = button(root, 'contacts.keep');
  keepA();
  root = draw();
  button(root, 'contacts.delete')();
  root = draw();
  const confirmB = button(root, 'contacts.delete');
  confirmA();
  keepA();
  oldOpen();
  oldSave();
  expect(book.store.remove).not.toHaveBeenCalled();
  expect(book.store.save).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(nodes(draw(), NativeButton).some(node => node.props.label === 'contacts.keep')).toBe(true);
  confirmB();
  confirmB();
  expect(book.store.remove).toHaveBeenCalledTimes(1);
  expect(book.store.remove).toHaveBeenCalledWith('test', row.id);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it.each(['close', 'unmount', 'parent'] as const)('retires confirmation callbacks on %s', retirement => {
  let current = true;
  const onClose = jest.fn();
  const draw = () => render(() => ContactEditor({ book, initial: row, id: row.id, onClose, isCurrent: () => current }));
  button(draw(), 'contacts.delete')();
  const root = draw();
  const confirm = button(root, 'contacts.delete');
  const keep = button(root, 'contacts.keep');
  if (retirement === 'close') button(root, 'common.cancel')();
  else if (retirement === 'parent') current = false;
  else {
    const mount = jest.mocked(useEffect).mock.calls[0][0];
    const cleanup = mount();
    if (typeof cleanup !== 'function') throw new Error('missing editor cleanup');
    cleanup();
  }
  confirm();
  keep();
  confirm();
  expect(book.store.remove).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(retirement === 'close' ? 1 : 0);
});
it('keeps current editor actions valid through effect setup/cleanup replay', () => {
  const onClose = jest.fn();
  const draw = () => render(() => ContactEditor({ book, initial: row, id: row.id, onClose }));
  const root = draw();
  const mount = jest.mocked(useEffect).mock.calls[0][0];
  const cleanup = mount();
  if (typeof cleanup !== 'function') throw new Error('missing editor cleanup');
  cleanup();
  mount();
  button(root, 'contacts.delete')();
  button(draw(), 'contacts.delete')();
  expect(book.store.remove).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it('cancellation and parent lifetime retirement prevent late editor writes', () => {
  let current = true;
  const draw = () =>
    render(() => ContactEditor({ book, initial: row, id: row.id, onClose: jest.fn(), isCurrent: () => current }));
  let root = draw();
  const stale = button(root, 'contacts.save');
  current = false;
  stale();
  expect(book.store.save).not.toHaveBeenCalled();
  current = true;
  root = draw();
  button(root, 'common.cancel')();
  stale();
  expect(book.store.save).not.toHaveBeenCalled();
});
it('does not assign a memo contact name to address-only Activity and offers a fresh no-memo contact', () => {
  rows = [{ ...row, memo: { type: 'id', value: '7' } }];
  const draw = () => render(() => ParticipantCard({ book, label: 'Counterparty', address: row.address }));
  let root = draw();
  expect(nodes(root, AccountIdentityCard)[0].props.name).toBe('');
  expect(nodes(root, AccountIdentityCard)[0].props.avatar?.type).toBe(AccountAvatar);
  expect(nodes(root, AccountIdentityCard)[0].props.avatar?.props.address).toBe(row.address);
  nodes(root, Pressable)[0].props.onPress!();
  root = draw();
  button(root, 'contacts.add')();
  root = draw();
  const editor = nodes(root, ContactEditor)[0];
  expect(editor.props.id).toBeUndefined();
  expect(editor.props.initial).toEqual({ name: '', address: row.address, memo: undefined });
});
it('shows an address-only saved name for a memo recipient but does not copy that contact memo or edit it', () => {
  rows = [{ ...row, name: 'Plain label' }];
  const requestedMemo = { type: 'id' as const, value: '9' };
  const draw = () =>
    render(() => ParticipantCard({ book, label: 'Recipient', address: row.address, memo: requestedMemo }));
  let root = draw();
  expect(nodes(root, AccountIdentityCard)[0].props).toMatchObject({
    name: 'Plain label',
    secondary: 'contacts.source.addressOnly',
  });
  nodes(root, Pressable)[0].props.onPress!();
  root = draw();
  button(root, 'contacts.add')();
  const editor = nodes(draw(), ContactEditor)[0];
  expect(editor.props.id).toBeUndefined();
  expect(editor.props.initial).toEqual({ name: '', address: row.address, memo: requestedMemo });
  expect(book.store.save).not.toHaveBeenCalled();
});

it('uses a historical memo to choose the displayed name without sharing or editing that memo', () => {
  const displayMemo = { type: 'id' as const, value: '7' };
  rows = [{ ...row, name: 'Plain recipient' }, { ...row, id: 'tagged', name: 'Tagged recipient', memo: displayMemo }];
  const draw = () => render(() => ParticipantCard({
    book, label: 'Recipient', address: row.address, displayMemo, editable: false,
  }));
  expect(nodes(draw(), AccountIdentityCard)[0].props.name).toBe('Tagged recipient');
  nodes(draw(), Pressable)[0].props.onPress!();
  const menu = draw();
  expect(nodes(menu, NativeButton).some(node => ['contacts.add', 'contacts.edit'].includes(node.props.label ?? ''))).toBe(false);
  button(menu, 'contacts.share')();
  expect(book.output.shareRequestUri).toHaveBeenCalledWith(contactShareUri(book, { address: row.address }));
});

it('prefers exact memo contact for display and editor; ambiguous legacy matches do not claim that name', () => {
  const exact = { ...row, id: 'exact', name: 'Memo subaccount', memo: { type: 'id' as const, value: '7' } };
  rows = [row, exact];
  const draw = () =>
    render(() =>
      ParticipantCard({ book, label: 'Recipient', address: row.address, memo: { type: 'id', value: '007' } }),
    );
  let root = draw();
  expect(nodes(root, AccountIdentityCard)[0].props.name).toBe('Memo subaccount');
  nodes(root, Pressable)[0].props.onPress!();
  button(draw(), 'contacts.edit')();
  expect(nodes(draw(), ContactEditor)[0].props.id).toBe('exact');

  // Ambiguous identities can use the own-wallet label, not a conflicting
  // contact label or an unrelated address-only fallback.
  values = [];
  refs = [];
  rows = [row, exact, { ...exact, id: 'legacy', name: 'Other memo', networkId: 'main' }];
  const account = {
    address: row.address,
    networkId: 'test',
    label: 'My Wallet',
    identityKind: 'classic',
    hidden: false,
  } as AccountRecord;
  root = render(() =>
    ParticipantCard({
      book,
      label: 'Recipient',
      accounts: [account],
      address: row.address,
      memo: { type: 'id', value: '7' },
    }),
  );
  expect(nodes(root, AccountIdentityCard)[0].props).toMatchObject({
    name: 'My Wallet',
    secondary: 'contacts.source.account',
  });
});

it('keeps own-wallet labels network-isolated when no contact is saved', () => {
  rows = [];
  const account = {
    address: row.address,
    networkId: 'test',
    label: 'Wallet A',
    identityKind: 'classic',
    hidden: false,
  } as AccountRecord;
  expect(
    nodes(
      render(() => ParticipantCard({ book, label: 'Recipient', accounts: [account], address: row.address })),
      AccountIdentityCard,
    )[0].props.name,
  ).toBe('Wallet A');
  expect(
    nodes(
      render(() =>
        ParticipantCard({
          book,
          label: 'Recipient',
          accounts: [{ ...account, networkId: 'main' }],
          address: row.address,
        }),
      ),
      AccountIdentityCard,
    )[0].props.name,
  ).toBe('');
});

it('does not reopen a cancelled participant menu/editor from a delayed callback, including after reopening', () => {
  const draw = () => render(() => ParticipantCard({ book, label: 'Counterparty', address: row.address }));
  let root = draw();
  nodes(root, Pressable)[0].props.onPress!();
  root = draw();
  const delayedEdit = button(root, 'contacts.edit');
  nodes(root, BottomSheet)[0].props.onClose!();
  delayedEdit();
  root = draw();
  expect(nodes(root, ContactEditor)).toHaveLength(0);
  expect(nodes(root, BottomSheet)).toHaveLength(0);
  nodes(root, Pressable)[0].props.onPress!();
  root = draw();
  delayedEdit();
  root = draw();
  expect(nodes(root, ContactEditor)).toHaveLength(0);
  button(root, 'contacts.edit')();
  root = draw();
  expect(nodes(root, ContactEditor)).toHaveLength(1);
});
it('shows sorted/searchable global contacts and wires list-to-editor without saving on cancel', () => {
  rows = [{ ...row, id: 'z', name: 'Zoe' }, row, { ...row, id: 'main', networkId: 'main', name: 'Other' }];
  const draw = () => render(() => AddressBookScreen({ book, onBack: jest.fn() }));
  let root = draw();
  const sections = nodes(root, SectionedList)[0].props;
  expect(sections.header).toMatchObject({ type: ListSearchField, props: { label: 'contacts.search' } });
  expect(sections.sections?.map(section => section.title)).toEqual(['A', 'O', 'Z']);
  expect(sections.sections?.flatMap(section => section.data.map(contact => contact.name))).toEqual([
    'Alice',
    'Other',
    'Zoe',
  ]);
  expect(sections.keyExtractor?.(row)).toBe(row.id);
  const card = sections.renderItem!(row);
  expect(card.type).toBe(AccountIdentityCard);
  expect(card.props).toMatchObject({ appearance: 'contacts', presentation: 'selectable', address: row.address });
  nodes(root, ListSearchField)[0].props.onChangeText!('zo');
  root = draw();
  const filtered = nodes(root, SectionedList)[0].props;
  expect(filtered.sections?.map(section => section.title)).toEqual(['Z']);
  expect(filtered.sections?.[0].data).toHaveLength(1);
  nodes(root, ListSearchField)[0].props.onChangeText!('no match');
  root = draw();
  expect(nodes(root, SectionedList)[0].props.sections).toEqual([]);
  nodes(root, ListSearchField)[0].props.onChangeText!('zo');
  root = draw();
  const matching = nodes(root, SectionedList)[0].props;
  matching.renderItem!(matching.sections![0].data[0]).props.onPress!();
  root = draw();
  const editor = nodes(root, ContactEditor)[0];
  expect(editor.props.id).toBe('z');
  editor.props.onClose!();
  expect(editor.props.isCurrent!()).toBe(false);
  expect(book.store.save).not.toHaveBeenCalled();
});
it('uses the shared wallet identity for contacts, preserving memo and expanding colliding addresses', () => {
  const address = 'GAAA' + 'B'.repeat(48) + 'ZZZZ';
  const second = 'GAAA' + 'C'.repeat(48) + 'ZZZZ';
  const contact = { ...row, address, memo: { type: 'id' as const, value: '7' } };
  rows = [contact, { ...row, id: 'second', address: second }];
  const tree = render(() => AddressBookScreen({ book, onBack: jest.fn() }));
  const card = nodes(tree, SectionedList)[0].props.renderItem!(contact);
  const content = AccountIdentityCard(card.props as React.ComponentProps<typeof AccountIdentityCard>);
  const identity = nodes(content, AccountIdentity)[0];
  expect(identity.props).toMatchObject({
    name: contact.name, address, fullAddress: true,
    avatar: { type: AccountAvatar, props: { address, size: 32 } },
    nameAccessory: { props: { children: 'send.memo.type.id: 7' } },
  });
  expect(nodes(content, Pressable)[0].props.accessibilityLabel).toContain(address);
});
it('uses the W47 Add Address header and cancels with Back without saving', () => {
  const draw = () => render(() => AddressBookScreen({ book, onBack: jest.fn() }));
  const list = nodes(draw(), SettingsSubpage)[0];
  expect(list.props.title).toBe('settings.addressBook');
  list.props.action?.onPress();
  const adding = nodes(draw(), SettingsSubpage)[0];
  expect(adding.props.title).toBe('contacts.add');
  expect(adding.props.action).toBeUndefined();
  expect(nodes(adding, ContactEditor)[0].props.presentation).toBe('settings-page');
  adding.props.onBack?.();
  expect(nodes(draw(), ContactEditor)).toHaveLength(0);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('resumes only the empty Add Address editor, not a previous contact or scanner result', () => {
  const draw = () => render(() => AddressBookScreen({ book, onBack: jest.fn(), initialAdd: true }));
  const page = nodes(draw(), SettingsSubpage)[0];
  expect(page.props.title).toBe('contacts.add');
  const editor = nodes(draw(), ContactEditor)[0];
  expect(editor.props.initial).toBeUndefined();
  expect(editor.props.id).toBeUndefined();
  expect(editor.props.isCurrent?.()).toBe(true);
  page.props.onBack?.();
  expect(nodes(draw(), ContactEditor)).toHaveLength(0);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('puts the edit Share entry in the Settings header, not in the form footer', () => {
  const draw = () => render(() => AddressBookScreen({ book, onBack: jest.fn() }));
  nodes(draw(), SectionedList)[0].props.renderItem?.(row).props.onPress?.();
  const detail = nodes(draw(), SettingsSubpage)[0];
  expect(detail.props.title).toBe('contacts.edit');
  expect(detail.props.action?.label).toBe('contacts.share');
  const editor = render(() => ContactEditor({
    book, initial: row, id: row.id, onClose: jest.fn(), presentation: 'settings-page',
  }));
  expect(nodes(editor, NativeButton).map(node => node.props.label)).toEqual(['contacts.save', 'contacts.delete']);
});

it('renders a two-line address with inline scan and just Save in Settings Add Address', () => {
  const scanner: ContactScanner = {
    ScannerView: () => null,
    ingress: {
      checkCameraPermission: jest.fn(),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const page = render(() => ContactEditor({ book, scanner, onClose: jest.fn(), presentation: 'settings-page' }));
  const address = nodes(page, TextInput).find(node => node.props.accessibilityLabel === 'contacts.address');
  expect(address?.props.multiline).toBe(true);
  expect(nodes(page, NativeIconButton).map(node => node.props.label)).toEqual(['contacts.scan.open']);
  expect(nodes(page, NativeButton).map(node => node.props.label)).toEqual(['contacts.save']);
  expect(nodes(page, SelectField)[0].props.label).toBe('contacts.memo');
});

// Use the same hook mock for the editor and its sheet, with distinct
// slots and a fresh sheet lifetime on reopen (as React's keyed mount does).
function renderContactEditor(props: React.ComponentProps<typeof ContactEditor>) {
  const root = render(() => ContactEditor(props));
  const sheet = nodes(root, LocalQrScanSheet)[0] as React.ReactElement<React.ComponentProps<typeof LocalQrScanSheet>> | undefined;
  if (!sheet) return root;
  const mount = values[31] !== sheet.key;
  if (mount) {
    values.length = 32;
    refs.length = 32;
    values[31] = sheet.key;
  }
  stateIndex = 32;
  refIndex = 32;
  const effectIndex = jest.mocked(useEffect).mock.calls.length;
  const body = LocalQrScanSheet(sheet.props);
  if (mount) for (const [setup] of jest.mocked(useEffect).mock.calls.slice(effectIndex)) setup();
  return React.createElement(React.Fragment, null, root, body);
}

it('scans a validated recipient and memo into the editor without saving or accepting stale scan events', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  let root = draw();
  const first = nodes(root, ScannerView)[0].props.onCode!;
  first('web+stellar:pay?destination=GVALID&memo=007&memo_type=MEMO_ID&network_passphrase=test-passphrase');
  expect(values.slice(1, 4)).toEqual(['GVALID', 'id', '7']);
  expect(book.store.save).not.toHaveBeenCalled();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);

  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  root = draw();
  first('GVALID');
  expect(values.slice(1, 4)).toEqual(['GVALID', 'id', '7']);
  const second = nodes(root, ScannerView)[0].props.onCode!;
  second('GVALID');
  expect(values.slice(1, 4)).toEqual(['GVALID', 'none', '']);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('cannot save from a stale editor callback while scanning or after scanner cancellation', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const onClose = jest.fn();
  const draw = () => renderContactEditor({ book, scanner, initial: row, id: row.id, onClose });
  const old = draw();
  const staleSave = button(old, 'contacts.save');
  button(old, 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  staleSave();
  button(draw(), 'contacts.save')();
  expect(book.store.save).not.toHaveBeenCalled();
  nodes(draw(), BottomSheet)[0].props.onClose!();
  staleSave();
  expect(book.store.save).not.toHaveBeenCalled();
  button(draw(), 'contacts.save')();
  expect(book.store.save).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('closes the camera on cancel and ignores a late camera permission response', async () => {
  let resolvePermission: (value: 'granted') => void = () => {};
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn(
        () =>
          new Promise<'granted'>(resolve => {
            resolvePermission = resolve;
          }),
      ),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  let root = draw();
  expect(nodes(root, ScannerView)).toHaveLength(0);
  nodes(root, BottomSheet)[0].props.onClose!();
  resolvePermission('granted');
  await Promise.resolve();
  root = draw();
  expect(nodes(root, BottomSheet)).toHaveLength(0);
  expect(nodes(root, ScannerView)).toHaveLength(0);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('rejects unsupported QR content, permits explicit retry, and does not revive the old scanner frame', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  let root = draw();
  const stale = nodes(root, ScannerView)[0].props.onCode!;
  stale('web+stellar:tx?xdr=private');
  expect(values[33]).toBe('contacts.scan.invalid');
  expect(values[1]).toBe('');
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'activity.retry')();
  expect(scanner.ingress.checkCameraPermission).toHaveBeenCalledTimes(2);
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  await Promise.resolve();
  root = draw();
  stale('GVALID');
  expect(values[1]).toBe('');
  nodes(root, ScannerView)[0].props.onCode!('GVALID');
  expect(values[1]).toBe('GVALID');
  expect(book.store.save).not.toHaveBeenCalled();
});

it('rechecks permission after a camera permission query exception before mounting a camera', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest
        .fn()
        .mockRejectedValueOnce(new Error('permission-check-failed'))
        .mockResolvedValueOnce('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);

  button(draw(), 'activity.retry')();
  expect(scanner.ingress.checkCameraPermission).toHaveBeenCalledTimes(2);
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(1);
  expect(scanner.ingress.requestCameraPermission).not.toHaveBeenCalled();
  expect(book.store.save).not.toHaveBeenCalled();
});

it('rechecks and requests permission after a camera permission request exception', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('denied'),
      requestCameraPermission: jest
        .fn()
        .mockRejectedValueOnce(new Error('permission-request-failed'))
        .mockResolvedValueOnce('blocked'),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  expect(scanner.ingress.requestCameraPermission).toHaveBeenCalledTimes(1);

  button(draw(), 'activity.retry')();
  expect(scanner.ingress.checkCameraPermission).toHaveBeenCalledTimes(2);
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  await Promise.resolve();
  expect(scanner.ingress.requestCameraPermission).toHaveBeenCalledTimes(2);
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  expect(nodes(draw(), BottomSheet)).toHaveLength(1);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('keeps camera denied and blocked permissions out of camera view and supports settings handoff', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('denied'),
      requestCameraPermission: jest.fn().mockResolvedValue('blocked'),
      openCameraSettings: jest.fn().mockResolvedValue(undefined),
    },
  };
  const draw = () => renderContactEditor({ book, scanner, onClose: jest.fn() });
  button(draw(), 'contacts.scan.open')();
  draw();
  await Promise.resolve();
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'contacts.scan.settings')();
  expect(scanner.ingress.openCameraSettings).toHaveBeenCalledTimes(1);
  nodes(draw(), BottomSheet)[0].props.onClose!();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
});
function renderRecipientScanSheet(props: React.ComponentProps<typeof RecipientScanSheet>) {
  return LocalQrScanSheet(RecipientScanSheet(props).props);
}

it('allows public album selection without letting an old camera frame fill the recipient', async () => {
  const publicAddress = 'G' + 'A'.repeat(55);
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  let picked: PublicGalleryOwner | undefined;
  mockOpenGallery = owner => {
    picked = owner;
    return () => { picked = undefined; };
  };
  const onSelect = jest.fn();
  const validBook = { ...book, isClassicAccountAddress: (value: string) => value === publicAddress };
  const draw = () => render(() => renderRecipientScanSheet({ book: validBook, scanner, active: true, onClose: jest.fn(), onSelect }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  const root = draw();
  const camera = nodes(root, ScannerView)[0].props.onCode!;
  expect(nodes(root, NativeIconButton).map(node => node.props.label)).toEqual([
    'request.ingress.scan.torchOn', 'request.ingress.scan.photo',
  ]);
  expect(nodes(root, NativeIconButton).every(node => (node.props as React.ComponentProps<typeof NativeIconButton>).outlineCircle)).toBe(true);
  expect(nodes(root, BottomSheet)[0].props).toMatchObject({ closeLabel: 'common.cancel', onClose: expect.any(Function) });
  button(root, 'request.ingress.scan.photo')();
  camera(publicAddress);
  expect(onSelect).not.toHaveBeenCalled();
  expect(draw()).toBeNull();
  picked?.onResult({ status: 'address', address: publicAddress });
  expect(onSelect.mock.calls).toEqual([[{ address: publicAddress }]]);
});

it('rechecks the returned grant before opening and never automatically reprompts if revoked', async () => {
  const ScannerView = () => null;
  const ingress = { checkCameraPermission: jest.fn().mockResolvedValue('denied'),
    requestCameraPermission: jest.fn().mockResolvedValue('granted'), openCameraSettings: jest.fn() };
  const draw = () => render(() => LocalQrScanSheet({
    scanner: { ScannerView, ingress, recheckPermissionOnly: true }, active: true, title: 'Scan',
    purpose: '', invalidMessage: '', onClose: jest.fn(), onAccept: jest.fn(),
  }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  expect(ingress.checkCameraPermission).toHaveBeenCalledTimes(1);
  expect(ingress.requestCameraPermission).not.toHaveBeenCalled();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'activity.retry')();
  await Promise.resolve(); await Promise.resolve();
  expect(ingress.requestCameraPermission).toHaveBeenCalledTimes(1);
  expect(nodes(draw(), ScannerView)).toHaveLength(1);
});

it('keeps the sensitive album hidden on an older APK with only a public picker', async () => {
  mockOpenGallery = jest.fn();
  const scanner: ContactScanner = {
    ScannerView: () => null,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => render(() => LocalQrScanSheet({
    scanner, active: true, recoveryGalleryKind: 'mnemonic', title: 'Import', purpose: 'camera only',
    invalidMessage: 'Invalid', onClose: jest.fn(), onAccept: jest.fn(),
  }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  expect(nodes(draw(), NativeIconButton).map(node => node.props.label)).toEqual([
    'request.ingress.scan.torchOn',
  ]);
  expect(mockOpenGallery).not.toHaveBeenCalled();
});

it.each(['mnemonic', 'secret'] as const)('routes %s gallery results only to the original live form', async kind => {
  let picked: RecoveryGalleryOwner | undefined;
  const openRecovery = (owner: RecoveryGalleryOwner) => { picked = owner; return () => { picked = undefined; }; };
  mockOpenGallery = Object.assign(jest.fn(), { openRecovery });
  const accept = jest.fn(() => true);
  const scanner = { ScannerView: () => null, ingress: {
    checkCameraPermission: jest.fn().mockResolvedValue('blocked'), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn(),
  } };
  const live = jest.fn(() => true);
  const draw = () => render(() => LocalQrScanSheet({ scanner, active: true, isCurrent: live, recoveryGalleryKind: kind,
    title: '', purpose: '', invalidMessage: '', onClose: jest.fn(), onAccept: accept }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  button(draw(), 'request.ingress.scan.photo')();
  expect(mockOpenGallery).not.toHaveBeenCalled();
  expect(picked?.kind).toBe(kind);
  expect(scanner.ingress.requestCameraPermission).not.toHaveBeenCalled();
  const value = 'synthetic fixture (not a recovery credential)';
  picked?.onResult({ status: 'recovery', value });
  picked?.onResult({ status: 'recovery', value }); // a stale delivery after acceptance
  expect(accept.mock.calls).toHaveLength(1);
});

it('Send QR scan requires camera permission and returns only address and exact typed memo', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const onSelect = jest.fn();
  const draw = () => render(() =>
    renderRecipientScanSheet({ book, scanner, active: true, onClose: jest.fn(), onSelect }),
  );
  draw();
  const mount = jest.mocked(useEffect).mock.calls[0][0];
  mount();
  await Promise.resolve();
  const root = draw();
  expect(nodes(root, ScannerView)).toHaveLength(1);
  const code = nodes(root, ScannerView)[0].props.onCode!;
  code('web+stellar:pay?destination=GVALID&memo=007&memo_type=MEMO_ID&amount=2&network_passphrase=test-passphrase');
  expect(onSelect).toHaveBeenCalledWith({ address: row.address, memo: { type: 'id', value: '7' } });
  expect(onSelect).toHaveBeenCalledTimes(1);
  code('GVALID');
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(scanner.ingress.requestCameraPermission).not.toHaveBeenCalled();
  expect(book.store.save).not.toHaveBeenCalled();
});

it('watch-only QR accepts just a raw G address verified by the scanner and never parses a payment request', async () => {
  const valid = 'G' + 'A'.repeat(55);
  const badChecksum = 'G' + 'B'.repeat(55);
  const ScannerView = () => null;
  const scanner = {
    ScannerView,
    isClassicAccountAddress: jest.fn((value: string) => value === valid),
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const onSelect = jest.fn();
  const draw = () => render(() => renderRecipientScanSheet({ scanner, active: true, onClose: jest.fn(), onSelect }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  for (const invalid of ['web+stellar:pay?destination=' + valid, 'S' + 'A'.repeat(55),
    'M' + 'A'.repeat(68), 'C' + 'A'.repeat(55), ' ' + valid, badChecksum]) {
    nodes(draw(), ScannerView)[0].props.onCode!(invalid);
    expect(onSelect).not.toHaveBeenCalled();
    expect(nodes(draw(), ScannerView)).toHaveLength(0);
    button(draw(), 'activity.retry')();
    await Promise.resolve();
  }
  expect(scanner.isClassicAccountAddress.mock.calls).toEqual([[badChecksum]]);
  const scan = nodes(draw(), ScannerView)[0].props.onCode!;
  scan(valid);
  scan(valid);
  expect(onSelect.mock.calls).toEqual([[{ address: valid }]]);
});

it('Send QR retry rechecks and requests OS permission instead of promoting an error to granted', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockRejectedValueOnce(new Error('OS error')).mockResolvedValueOnce('denied'),
      requestCameraPermission: jest.fn().mockResolvedValue('blocked'),
      openCameraSettings: jest.fn().mockResolvedValue(undefined),
    },
  };
  const onSelect = jest.fn();
  const draw = () => render(() =>
    renderRecipientScanSheet({ book, scanner, active: true, onClose: jest.fn(), onSelect }),
  );
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'activity.retry')();
  expect(scanner.ingress.checkCameraPermission).toHaveBeenCalledTimes(2);
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  await Promise.resolve();
  expect(scanner.ingress.requestCameraPermission).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'contacts.scan.settings')();
  expect(scanner.ingress.openCameraSettings).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});

it('Send QR rejects foreign-network/unsupported QR without filling a recipient', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const onSelect = jest.fn();
  const draw = () => render(() =>
    renderRecipientScanSheet({ book, scanner, active: true, onClose: jest.fn(), onSelect }),
  );
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  let root = draw();
  const stale = nodes(root, ScannerView)[0].props.onCode!;
  stale('web+stellar:pay?destination=GVALID&memo=7&memo_type=MEMO_ID&network_passphrase=foreign');
  expect(onSelect).not.toHaveBeenCalled();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  button(draw(), 'activity.retry')();
  await Promise.resolve();
  root = draw();
  stale('GVALID');
  expect(onSelect).not.toHaveBeenCalled();
  nodes(root, ScannerView)[0].props.onCode!('GVALID');
  expect(onSelect).toHaveBeenCalledWith({ address: row.address });
});

it('Send QR cancel retires an in-flight permission check and late camera callbacks', async () => {
  let grant: (permission: 'granted') => void = () => {};
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn(
        () => new Promise<'granted'>(resolve => { grant = resolve; }),
      ),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const onClose = jest.fn();
  const onSelect = jest.fn();
  const draw = () => render(() => renderRecipientScanSheet({ book, scanner, active: true, onClose, onSelect }));
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  const checking = draw();
  nodes(checking, BottomSheet)[0].props.onClose!();
  grant('granted');
  await Promise.resolve();
  expect(nodes(draw(), ScannerView)).toHaveLength(0);
  expect(onSelect).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('Send keeps the selected payer identity, recipient and memo visible when editing the amount', () => {
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [{ kind: 'ready', balances: [{ asset, balance: '12' }], nativeAvailable: '10.9999900', canPayFee: true }, { kind: 'form' },
    asset, 'GVALID', '0', 'id', '007'];
  const account = { id: 'sender', networkId: book.network.id, label: 'First', address: 'GAAA' + 'X'.repeat(48) + 'ZZZZ' } as AccountRecord;
  const other = { ...account, id: 'other', address: 'GAAA' + 'Y'.repeat(48) + 'ZZZZ' };
  const dependencies = { network: book.network } as SendProductDependencies;
  const draw = () => render(() => renderScopedSendFlow({
    account, dependencies, contacts: book, onDone: jest.fn(), payerAccounts: [account, other], onChangePayer: jest.fn(),
  }));
  let form = nodes(draw(), SendFormScreen)[0];
  form.props.onContinue!();
  expect(nodes(draw(), SendFormScreen)[0].props.error).toBe('send.step.amountInvalid');
  values[4] = '1.5';
  form = nodes(draw(), SendFormScreen)[0];
  const recipientStep = SendFormScreen(form.props as React.ComponentProps<typeof SendFormScreen>);
  expect(nodes(recipientStep, SendPayerPicker)[0].props.collisions).toContain(account.address);
  expect(form.props.amount).toBe('1.5');
  expect(form.props.memoType).toBe('id');
  expect(form.props.memoValue).toBe('007');
  expect([values[3], values[4], values[5], values[6]]).toEqual(['GVALID', '1.5', 'id', '007']);
});

it('Recipient QR fills an exact address/memo and retires a cancelled scan frame', () => {
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [{ kind: 'ready', balances: [{ asset, balance: '12' }], nativeAvailable: '10.9999900', canPayFee: true }, { kind: 'form' },
    asset, '', '1', 'none', ''];
  const account = { id: 'sender', networkId: book.network.id } as AccountRecord;
  const scanner: ContactScanner = {
    ScannerView: () => null,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = (active = true) => render(() =>
    renderScopedSendFlow({ account, dependencies: { network: book.network } as SendProductDependencies,
      contacts: book, scanner, active, onDone: jest.fn() }),
  );
  nodes(draw(), SendFormScreen)[0].props.onScanRecipient!();
  const sheet = nodes(draw(), RecipientScanSheet)[0];
  expect(sheet.props).toBeDefined();
  expect(values[3]).toBe('');
  sheet.props.onSelect!({ address: 'GVALID', memo: { type: 'id', value: '007' } });
  expect([values[3], values[5], values[6]]).toEqual(['GVALID', 'id', '007']);
  expect(nodes(draw(), RecipientScanSheet)).toHaveLength(0);
  sheet.props.onSelect!({ address: 'GWRONG' });
  expect(values[3]).toBe('GVALID');
  expect(book.store.save).not.toHaveBeenCalled();
});

it('removing or editing a previously selected contact address does not reuse its original saved Memo', () => {
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [{ kind: 'ready', balances: [{ asset, balance: '12' }], nativeAvailable: '10.9999900', canPayFee: true }, { kind: 'form' },
    asset, '', '1', 'none', ''];
  const account = { id: 'sender', networkId: book.network.id } as AccountRecord;
  const draw = () => render(() =>
    renderScopedSendFlow({ account, dependencies: { network: book.network } as SendProductDependencies,
      contacts: book, onDone: jest.fn() }),
  );
  nodes(draw(), SendFormScreen)[0].props.onChooseRecipient!();
  nodes(draw(), DestinationPicker)[0].props.onSelect!({ address: 'GVALID', memo: { type: 'id', value: '7' } });
  expect([values[3], values[5], values[6]]).toEqual(['GVALID', 'id', '7']);
  nodes(draw(), SendFormScreen)[0].props.onChangeDestination!('GCHANGED');
  expect([values[3], values[5], values[6]]).toEqual(['GCHANGED', 'none', '']);
  // A memo subsequently entered deliberately by the user is no longer treated as a contact prefill.
  nodes(draw(), SendFormScreen)[0].props.onChangeMemoValue!('my-memo');
  nodes(draw(), SendFormScreen)[0].props.onChangeDestination!('GANOTHER');
  expect([values[3], values[6]]).toEqual(['GANOTHER', 'my-memo']);
});

it('Activity participant editor receives the injected scanner without changing the contact identity', () => {
  const scanner: ContactScanner = {
    ScannerView: () => null,
    ingress: {
      checkCameraPermission: jest.fn(),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const draw = () => render(() =>
    ParticipantCard({ book, address: row.address, label: 'Counterparty', scanner }),
  );
  nodes(draw(), Pressable)[0].props.onPress!();
  button(draw(), 'contacts.edit')();
  const editor = nodes(draw(), ContactEditor)[0];
  expect(editor.props).toMatchObject({ scanner, id: row.id, initial: row });
  expect(book.store.save).not.toHaveBeenCalled();
});

it('keeps Return and Hash contacts distinct through Send selection, Back, and manual destination edits', () => {
  const value = 'ab'.repeat(32);
  rows = [
    { ...row, id: 'return-contact', name: 'Return', memo: { type: 'return', value } },
    { ...row, id: 'hash-contact', name: 'Hash', memo: { type: 'hash', value } },
  ];
  const selected: Recipient[] = [];
  const contactPicker = render(() => DestinationPicker({
    book, accounts: [], onSelect: recipient => selected.push(recipient), onClose: jest.fn(),
  }));
  const contactRows = nodes(contactPicker, AccountIdentityCard);
  expect(contactRows).toHaveLength(2);
  contactRows.find(card => card.props.name === 'Return')?.props.onPress!();
  contactRows.find(card => card.props.name === 'Hash')?.props.onPress!();
  expect(selected).toEqual([
    { address: row.address, memo: { type: 'return', value } },
    { address: row.address, memo: { type: 'hash', value } },
  ]);
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [{ kind: 'ready', balances: [{ asset, balance: '10' }], nativeAvailable: '8.9999900', canPayFee: true }, { kind: 'form' },
    asset, '', '1', 'none', ''];
  const account = { id: 'sender', networkId: book.network.id } as AccountRecord;
  const draw = () => render(() => renderScopedSendFlow({
    account, dependencies: { network: book.network } as SendProductDependencies,
    contacts: book, onDone: jest.fn(),
  }));
  nodes(draw(), SendFormScreen)[0].props.onChooseRecipient!();
  let picker = nodes(draw(), DestinationPicker)[0];
  picker.props.onSelect!(selected[0]);
  nodes(draw(), SendFormScreen)[0].props.onChangeAmount!('2');
  expect([values[3], values[5], values[6]]).toEqual([row.address, 'return', value]);
  nodes(draw(), SendFormScreen)[0].props.onChangeDestination!('GCHANGED');
  expect([values[3], values[5], values[6]]).toEqual(['GCHANGED', 'none', '']);
  nodes(draw(), SendFormScreen)[0].props.onChooseRecipient!();
  picker = nodes(draw(), DestinationPicker)[0];
  picker.props.onSelect!(selected[1]);
  expect([values[3], values[5], values[6]]).toEqual([row.address, 'hash', value]);
  expect(book.store.save).not.toHaveBeenCalled();
});

it('retains SEP-7 MEMO_RETURN as typed hex when the Send scanner fills Recipient', async () => {
  const ScannerView = () => null;
  const scanner: ContactScanner = {
    ScannerView,
    ingress: {
      checkCameraPermission: jest.fn().mockResolvedValue('granted'),
      requestCameraPermission: jest.fn(),
      openCameraSettings: jest.fn(),
    },
  };
  const recipient = { address: row.address, memo: { type: 'return' as const, value: 'AB'.repeat(32) } };
  const qr = contactShareUri(book, recipient);
  expect(qr).toContain('memo_type=MEMO_RETURN');
  const onSelect = jest.fn();
  const draw = () => render(() =>
    renderRecipientScanSheet({ book, scanner, active: true, onClose: jest.fn(), onSelect }),
  );
  draw();
  jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  nodes(draw(), ScannerView)[0].props.onCode!(qr);
  expect(onSelect).toHaveBeenCalledWith({
    address: row.address, memo: { type: 'return', value: 'ab'.repeat(32) },
  });
  expect(book.store.save).not.toHaveBeenCalled();
});

it('picker re-reads a selected contact instead of returning stale memo data', () => {
  const onSelect = jest.fn();
  const root = render(() => DestinationPicker({ book, accounts: [], onSelect, onClose: jest.fn() }));
  rows = [{ ...row, memo: { type: 'id', value: '8' } }];
  const selectedCard = nodes(root, AccountIdentityCard)[0];
  expect(selectedCard.props.presentation).toBe('selectable');
  expect(selectedCard.props.secondary).toBeUndefined();
  selectedCard.props.onPress!();
  expect(onSelect).toHaveBeenLastCalledWith({ address: row.address, memo: { type: 'id', value: '8' } });
  rows = [];
  selectedCard.props.onPress!();
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it('Send picker uses shared identity rows, keeps contacts global and own wallets network-scoped', () => {
  rows = [
    { ...row, networkId: 'main', memo: { type: 'text', value: 'ref-7' } },
    { ...row, id: 'other', name: 'Second', memo: undefined },
  ];
  const own = {
    id: 'own',
    label: 'Wallet',
    address: 'GOWN',
    networkId: 'test',
    identityKind: 'classic',
    hidden: false,
  } as AccountRecord;
  const foreign = { ...own, id: 'foreign', networkId: 'main', label: 'Wrong network' };
  const onSelect = jest.fn();
  const draw = () => render(() =>
    DestinationPicker({
      book,
      accounts: [foreign, own],
      onSelect,
      onClose: jest.fn(),
    }),
  );
  const root = draw();
  const cards = nodes(root, AccountIdentityCard);
  expect(cards.map(card => card.props.name)).toEqual(['Alice', 'Second', 'Wallet']);
  expect(cards.every(card => card.props.secondary === undefined && card.props.appearance === 'recipient')).toBe(true);
  const recipientRow = AccountIdentityCard(cards[0].props as React.ComponentProps<typeof AccountIdentityCard>);
  const address = nodes(recipientRow, Text).find(node => node.props.accessibilityLabel === row.address);
  expect(address?.props).toMatchObject({ children: row.address });
  expect(address?.props.numberOfLines).toBeUndefined();
  (cards[0].props as React.ComponentProps<typeof AccountIdentityCard>).onLongPress!();
  expect(book.copyPublicText).toHaveBeenCalledWith(row.address);
  expect(nodes(recipientRow, Pressable)[0].props.accessibilityLabel).toContain(row.address);
  expect(cards[0].props.memoText).toBe('send.memo.type.text: ref-7');
  cards[0].props.onPress!();
  expect(onSelect).toHaveBeenLastCalledWith({
    address: row.address,
    memo: { type: 'text', value: 'ref-7' },
  });
  cards[2].props.onPress!();
  expect(onSelect).toHaveBeenLastCalledWith({ address: own.address });
  nodes(root, ListSearchField)[0].props.onChangeText!('Wallet');
  expect(nodes(draw(), AccountIdentityCard).map(card => card.props.name)).toEqual(['Wallet']);
  nodes(draw(), ListSearchField)[0].props.onChangeText!('');
  expect(nodes(draw(), AccountIdentityCard).map(card => card.props.name)).toEqual(['Alice', 'Second', 'Wallet']);
});
it('shows full addresses only when abbreviated recipients would be ambiguous', () => {
  const first = 'GABC' + 'X'.repeat(48) + 'WXYZ';
  const second = 'GABC' + 'Y'.repeat(48) + 'WXYZ';
  rows = [
    { ...row, address: first, memo: { type: 'id', value: '7' } },
    { ...row, id: 'other', address: second },
    { ...row, id: 'different', address: 'GDIFFERENT' },
  ];
  const root = render(() => DestinationPicker({ book, accounts: [], onSelect: jest.fn(), onClose: jest.fn() }));
  const cards = nodes(root, AccountIdentityCard);
  expect(Object.fromEntries(cards.map(card => [card.props.address, card.props.fullAddress]))).toEqual({
    [first]: true, [second]: true, GDIFFERENT: false,
  });
  expect(cards.find(card => card.props.address === first)?.props.memoText).toContain('7');
  nodes(root, ListSearchField)[0].props.onChangeText!('XXXX');
  const filtered = render(() => DestinationPicker({ book, accounts: [], onSelect: jest.fn(), onClose: jest.fn() }));
  expect(nodes(filtered, AccountIdentityCard).map(card => card.props.address)).toEqual([first]);
  expect(nodes(filtered, AccountIdentityCard)[0].props.fullAddress).toBe(true);
  const long = 'G123' + 'Z'.repeat(48) + 'ABCD';
  const shortRow = AccountIdentityCard({ ...cards[0].props, address: long, fullAddress: false } as React.ComponentProps<typeof AccountIdentityCard>);
  const fullRow = AccountIdentityCard({ ...cards[0].props, address: long, fullAddress: true } as React.ComponentProps<typeof AccountIdentityCard>);
  expect(nodes(shortRow, Text).find(node => node.props.accessibilityLabel === long)?.props.children).toBe('G123...ABCD');
  expect(nodes(fullRow, Text).find(node => node.props.accessibilityLabel === long)?.props.children).toBe(long);
});

it('keeps another same-network wallet name from recipient selection through Send review and submitted result', () => {
  rows = [];
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  const sender = {
    id: 'a',
    address: 'GSENDER',
    label: 'Sender A',
    networkId: 'test',
    identityKind: 'classic',
    hidden: false,
  } as AccountRecord;
  const receiver = { ...sender, id: 'b', address: 'GREC' + 'R'.repeat(48) + 'DEST', label: 'Wallet B' };
  const foreign = { ...receiver, id: 'other-network', networkId: 'main', label: 'Foreign label' };
  const dependencies = { network: book.network } as SendProductDependencies;
  values = [
    { kind: 'ready', balances: [{ asset, balance: '10' }], nativeAvailable: '8.9999900', canPayFee: true },
    { kind: 'form' },
    asset,
    '',
    '1',
    'none',
    '',
  ];
  const props = {
    account: sender,
    dependencies,
    contacts: book,
    destinationAccounts: [sender, receiver, foreign],
    onDone: jest.fn(),
  };
  const draw = () => render(() => renderScopedSendFlow(props));
  nodes(draw(), SendFormScreen)[0].props.onChooseRecipient!();
  const picker = nodes(draw(), DestinationPicker)[0];
  expect(picker.props.accounts).toEqual([sender, receiver, foreign]);
  picker.props.onSelect!({ address: receiver.address });
  expect(values[3]).toBe(receiver.address);
  expect(values[5]).toBe('none');
  expect(values[6]).toBe('');

  const display = (card: React.ReactElement) => {
    values = [];
    refs = [];
    const rendered = render(() => ParticipantCard(card.props as React.ComponentProps<typeof ParticipantCard>));
    return nodes(rendered, AccountIdentityCard)[0].props;
  };
  const state = values;
  const sharedRefs = refs;
  state[1] = { kind: 'review', review: { source: sender.address, destination: receiver.address, memo: undefined } };
  const reviewCard = nodes(draw(), SendReviewScreen)[0].props.recipientCard as React.ReactElement<
    React.ComponentProps<typeof ParticipantCard>
  >;
  const payerCard = nodes(draw(), SendReviewScreen)[0].props.sourceCard as React.ReactElement<
    React.ComponentProps<typeof ParticipantCard>
  >;
  expect(payerCard.props.details).toBe('review');
  expect(payerCard.props.editable).toBe(false);
  expect(reviewCard.props.details).toBe('review');
  expect(reviewCard.props.editable).not.toBe(false);
  expect(payerCard.props).toMatchObject({ address: sender.address, inline: true, externalLabel: true, detailPlacement: 'primary' });
  expect(reviewCard.props).toMatchObject({ inline: true, externalLabel: true, detailPlacement: 'primary' });
  expect(display(payerCard)).toMatchObject({ name: 'Sender A', presentation: 'compact-card', secondary: undefined });
  const compact = display(reviewCard);
  expect(compact).toMatchObject({ name: 'Wallet B', presentation: 'compact-card', secondary: undefined });
  const card = AccountIdentityCard(compact as React.ComponentProps<typeof AccountIdentityCard>);
  expect(nodes(card, Text).map(node => node.props.children)).toEqual(['contacts.recipient', 'Wallet B', 'GREC...DEST']);
  const drawRecipient = () => render(() => ParticipantCard(reviewCard.props));
  nodes(drawRecipient(), Pressable)[0].props.onPress!();
  const details = drawRecipient();
  expect(nodes(details, CopyAddressButton)[0].props.address).toBe(receiver.address);
  expect(nodes(details, AccountIdentity).some(node =>
    (node.props as React.ComponentProps<typeof AccountIdentity>).supportingText === 'contacts.source.account',
  )).toBe(true);

  values = state;
  refs = sharedRefs;
  state[1] = { kind: 'result', result: { status: 'submitted' }, recipient: { address: receiver.address } };
  const resultCard = nodes(draw(), SendResultScreen)[0].props.recipientCard as React.ReactElement<
    React.ComponentProps<typeof ParticipantCard>
  >;
  expect(resultCard.props.details).toBe('result');
  expect(display(resultCard)).toMatchObject({ name: 'Wallet B', secondary: undefined });
  expect(reviewCard.props.address).toBe(receiver.address);
  expect(resultCard.props.address).toBe(receiver.address);
  expect(reviewCard.props.memo).toBeUndefined();
  expect(resultCard.props.memo).toBeUndefined();
});

it('Send picker applies the exact contact memo and ignores late selections after cancel and reopening', () => {
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [
    { kind: 'ready', balances: [{ asset, balance: '10' }], nativeAvailable: '8.9999900', canPayFee: true },
    { kind: 'form' },
    asset,
    'GOLD',
    '1',
    'id',
    '99',
  ];
  const account = { id: 'a', address: 'GSOURCE', networkId: book.network.id } as AccountRecord;
  const dependencies = { network: book.network, gateway: {}, repository: {} } as unknown as SendProductDependencies;
  const draw = () => render(() => renderScopedSendFlow({ account, dependencies, contacts: book, onDone: jest.fn() }));
  let root = draw();
  root = draw();
  nodes(root, SendFormScreen)[0].props.onChooseRecipient!();
  root = draw();
  const delayed = nodes(root, DestinationPicker)[0].props.onSelect!;
  nodes(root, DestinationPicker)[0].props.onClose!();
  delayed({ address: 'GWRONG' });
  expect(values.slice(3, 7)).toEqual(['GOLD', '1', 'id', '99']);
  root = draw();
  nodes(root, SendFormScreen)[0].props.onChooseRecipient!();
  root = draw();
  delayed({ address: 'GWRONG' });
  expect(values[3]).toBe('GOLD');
  nodes(root, DestinationPicker)[0].props.onSelect!({ address: row.address, memo: { type: 'id', value: '7' } });
  expect([values[3], values[5], values[6]]).toEqual([row.address, 'id', '7']);
  root = draw();
  nodes(root, SendFormScreen)[0].props.onChooseRecipient!();
  root = draw();
  nodes(root, DestinationPicker)[0].props.onSelect!({ address: row.address });
  expect([values[3], values[5], values[6]]).toEqual([row.address, 'none', '']);
});

it('route blur immediately blocks a queued picker selection and hides the sheet', () => {
  const asset = { kind: 'native' as const, code: 'XLM' as const };
  values = [
    { kind: 'ready', balances: [{ asset, balance: '10' }], nativeAvailable: '8.9999900', canPayFee: true },
    { kind: 'form' },
    asset,
    'GOLD',
    '1',
    'id',
    '99',
  ];
  const account = { id: 'a', networkId: book.network.id } as AccountRecord;
  const dependencies = { network: book.network } as SendProductDependencies;
  const draw = (active: boolean) =>
    render(() => renderScopedSendFlow({ account, dependencies, contacts: book, active, onDone: jest.fn() }));
  let root = draw(true);
  root = draw(true);
  nodes(root, SendFormScreen)[0].props.onChooseRecipient!();
  root = draw(true);
  const delayed = nodes(root, DestinationPicker)[0].props.onSelect!;
  root = draw(false);
  delayed({ address: 'GWRONG' });
  expect(values[3]).toBe('GOLD');
  expect(nodes(root, DestinationPicker)).toHaveLength(0);
});
it.each(['submitted', 'uncertain', 'rejected'])(
  'offers the result contact card only for deterministic submitted status (%s)',
  status => {
    const asset = { kind: 'native' as const, code: 'XLM' as const };
    values = [
      { kind: 'ready', balances: [{ asset, balance: '10' }], nativeAvailable: '8.9999900', canPayFee: true },
      { kind: 'result', result: { status }, recipient: { address: row.address, memo: { type: 'id', value: '7' } } },
    ];
    const root = render(() =>
      renderScopedSendFlow({
        account: {} as AccountRecord,
        dependencies: { network: book.network } as SendProductDependencies,
        contacts: book,
        onDone: jest.fn(),
      }),
    );
    const card = nodes(root, SendResultScreen)[0].props.recipientCard;
    if (status === 'submitted')
      expect((card as React.ReactElement).props).toMatchObject({
        address: row.address,
        memo: { type: 'id', value: '7' },
      });
    else expect(card).toBeUndefined();
  },
);

it('uses the same address avatar for participant cards and disables it with an inactive detail', () => {
  const root = render(() => ParticipantCard({ book, label: 'Recipient', address: row.address, active: false }));
  const avatar = nodes(root, AccountIdentityCard)[0].props.avatar;
  expect(avatar?.type).toBe(AccountAvatar);
  expect(avatar?.props).toMatchObject({ address: row.address, active: false });
});

it('marks participant cards as opening more actions without adding a second touch target', () => {
  const root = render(() => ParticipantCard({ book, label: 'Sender', address: row.address }));
  const pressables = nodes(root, Pressable);
  expect(pressables).toHaveLength(1);
  expect(pressables[0].props).toMatchObject({ accessibilityHint: 'contacts.actionsHint' });
  const card = nodes(root, AccountIdentityCard)[0];
  const trailing = (card.props as { trailing?: React.ReactNode }).trailing;
  const glyph = nodes(trailing, Text)[0];
  expect(glyph.props).toMatchObject({
    children: '⋯', accessible: false, accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  pressables[0].props.onPress!();
  expect(nodes(render(() => ParticipantCard({ book, label: 'Sender', address: row.address })), BottomSheet)).toHaveLength(1);
});


it('uses the compact detail card without changing the exact participant menu and copy action', async () => {
  const address = 'GCOUNTERPARTY';
  rows = [{ ...row, address }];
  const draw = () => render(() => ParticipantCard({ book, label: 'Recipient', address, compact: true }));
  const root = draw();
  expect(nodes(root, AccountIdentityCard)[0].props).toMatchObject({
    name: 'Alice', address, label: 'Recipient', presentation: 'compact-card',
  });
  nodes(root, Pressable)[0].props.onPress!();
  const menu = draw();
  expect(nodes(menu, Text).some(node => node.props.children === address)).toBe(true);
  await button(menu, 'contacts.copy')();
  expect(book.copyPublicText).toHaveBeenCalledWith(address);
  expect(nodes(menu, NativeButton).some(node => node.props.label === 'contacts.edit')).toBe(true);
});

it('hides the exact payer from both lists while leaving another own account selectable', () => {
  const payer = { id: 'payer', address: row.address, label: 'Payer', networkId: book.network.id, identityKind: 'classic' } as AccountRecord;
  const other = { ...payer, id: 'own-2', address: 'GOWN', label: 'Second wallet' };
  rows = [{ ...row, name: 'Alias of payer' }];
  const onSelect = jest.fn();
  const root = render(() => DestinationPicker({
    book, accounts: [payer, other], excludedAddress: payer.address, onSelect, onClose: jest.fn(),
  }));
  const cards = nodes(root, AccountIdentityCard);
  expect(cards.map(card => card.props.name)).toEqual(['Second wallet']);
  cards[0].props.onPress!();
  expect(onSelect).toHaveBeenCalledWith({ address: other.address });
});

it('opens the exact address from a compact transaction participant row', () => {
  const address = 'G' + 'A'.repeat(55);
  const draw = () => render(() => ParticipantCard({ book, address, label: 'Sender', compact: true, inline: true }));
  const root = draw();
  const identity = nodes(root, AccountIdentityCard)[0];
  expect(nodes(AccountIdentityCard(identity.props as React.ComponentProps<typeof AccountIdentityCard>), Text)
    .map(node => node.props.children)).toEqual(['GAAA...AAAA', 'Sender']);
  nodes(root, Pressable)[0].props.onPress!();
  expect(nodes(draw(), Text).some(node => node.props.children === address)).toBe(true);
});

it.each([true, false])('qualifies only address-only matches in inline receipts (exact Memo match: %s)', exact => {
  const displayMemo = { type: 'id' as const, value: '9' };
  rows = [{ ...row, name: 'Plain recipient' }];
  if (exact) rows.push({ ...row, id: 'tagged', name: 'Tagged recipient', memo: displayMemo });
  const draw = () => render(() => ParticipantCard({
    book, label: 'Recipient', address: row.address, displayMemo, editable: false, compact: true, inline: true,
  }));
  const trigger = nodes(draw(), Pressable)[0];
  const name = exact ? 'Tagged recipient' : 'Plain recipient';
  const hint = 'contacts.source.addressOnly';
  expect(trigger.props.accessibilityLabel).toContain(name);
  expect(trigger.props.accessibilityLabel?.includes(hint)).toBe(!exact);
  trigger.props.onPress!();
  const menu = draw();
  expect(nodes(menu, BottomSheet)[0].props.title).toBe(name);
  expect(nodes(menu, Text).some(node => node.props.children === hint)).toBe(!exact);
  expect(nodes(menu, NativeButton).some(node => ['contacts.add', 'contacts.edit'].includes(node.props.label ?? ''))).toBe(false);
  button(menu, 'contacts.share')();
  expect(book.output.shareRequestUri).toHaveBeenCalledWith(contactShareUri(book, { address: row.address }));
});

it('opens a content-sized review detail and copies and shares the exact reviewed identity', async () => {
  const address = 'G' + 'A'.repeat(55);
  const memo = { type: 'id' as const, value: '007' };
  book = { ...book, isClassicAccountAddress: value => value === address };
  rows = [{ ...row, address, memo: { ...memo, value: '999' } }];
  const draw = () => render(() => ParticipantCard({
    book, address, memo, label: 'Recipient', compact: true, details: 'review', editable: false,
  }));
  nodes(draw(), Pressable)[0].props.onPress!();
  const sheet = draw();
  const modal = nodes(sheet, BottomSheet)[0];
  expect(modal.props).toMatchObject({ variant: 'content', title: 'Recipient', closeLabel: 'common.close' });
  const text = nodes(sheet, Text);
  expect(text.some(node => node.props.children === 'contacts.local')).toBe(false);
  const fields = text.filter(node => node.props.selectable);
  expect(fields.map(field => field.props.children)).toEqual(['007']);
  expect(fields.every(field => field.props.numberOfLines === undefined)).toBe(true);
  expect(nodes(sheet, Text).some(node => node.props.children === 'contacts.address')).toBe(false);
  const copy = nodes(sheet, CopyAddressButton)[0] as React.ReactElement<React.ComponentProps<typeof CopyAddressButton>>;
  expect(copy.props).toMatchObject({ address, appearance: 'interface-flow', numberOfLines: 0 });
  await copy.props.copyPublicText(address);
  expect(book.copyPublicText).toHaveBeenCalledWith(address);
  expect(nodes(sheet, NativeButton).map(node => node.props.label)).toEqual(['contacts.share']);
  await button(sheet, 'contacts.share')();
  expect(book.output.shareRequestUri).toHaveBeenCalledWith(contactShareUri(book, { address, memo }));
  modal.props.onClose!();
  await expect(copy.props.copyPublicText(address)).rejects.toThrow('participant-sheet-closed');
  expect(book.copyPublicText).toHaveBeenCalledTimes(1);
  expect(nodes(draw(), BottomSheet)).toHaveLength(0);
});

it('uses the shared party sheet, marks the payer, searches the full address, and retires stale taps', () => {
  const previousState = AppState.currentState;
  AppState.currentState = 'active';
  try {
    const a = { id: 'one', address: 'GAAA' + 'X'.repeat(48) + 'ZZZZ', label: 'First' } as AccountRecord;
    const b = { id: 'two', address: 'GAAA' + 'Y'.repeat(48) + 'ZZZZ', label: 'Second' } as AccountRecord;
    const change = jest.fn();
    const draw = () => render(() => SendPayerPicker({
      label: 'Payer', value: a.id, account: a, options: [a, b], collisions: new Set([a.address, b.address]), disabled: false, onValueChange: change,
    }));
    const open = () => nodes(draw(), Pressable)[0].props.onPress!();
    const trigger = nodes(draw(), SendPayerCard)[0];
    const field = SendPayerCard(trigger.props as React.ComponentProps<typeof SendPayerCard>);
    expect(nodes(AccountIdentityCard(field.props), Text).map(node => node.props.children)).toContain(a.address);
    open();
    let tree = draw();
    expect(nodes(tree, SendPartyPickerSheet)).toHaveLength(1);
    const [selected, other] = nodes(tree, AccountIdentityCard);
    expect(selected.props).toMatchObject({ selected: true, fullAddress: true });
    expect(other.props).toMatchObject({ selected: false, fullAddress: true });
    const oldTap = other.props.onPress!;
    nodes(tree, SendPartyPickerSheet)[0].props.onClose!();
    open();
    oldTap();
    expect(change).not.toHaveBeenCalled();
    tree = draw();
    nodes(tree, ListSearchField)[0].props.onChangeText!('YYYY');
    expect(nodes(draw(), AccountIdentityCard)).toHaveLength(1);
    nodes(draw(), AccountIdentityCard)[0].props.onPress!();
    expect(change).toHaveBeenCalledWith(b.id);
    expect(nodes(draw(), SendPartyPickerSheet)).toHaveLength(0);
  } finally {
    AppState.currentState = previousState;
  }
});


it.each(['review', 'result'] as const)('adds the exact %s counterparty through a draft, never on a single tap', details => {
  // An address-only alias is not the same identity as this memo-bearing recipient.
  const memo = { type: 'id' as const, value: '007' };
  const draw = () => render(() => ParticipantCard({ book, label: 'Recipient', address: row.address, memo, details }));
  nodes(draw(), Pressable)[0].props.onPress!();
  const root = draw();
  const modal = nodes(root, BottomSheet)[0];
  expect(modal.props.closeLabel).toBe('common.close');
  const actions = modal.props.headerActions!;
  expect(actions.map(x => x.label)).toEqual(details === 'result' ? ['contacts.share', 'contacts.add'] : ['contacts.add']);
  const identity = nodes(root, AccountIdentity)[0] as React.ReactElement<React.ComponentProps<typeof AccountIdentity>> | undefined;
  const copyTree = details === 'result' ? identity!.props.addressContent!({}) : root;
  const copy = nodes(copyTree, CopyAddressButton)[0] as React.ReactElement<React.ComponentProps<typeof CopyAddressButton>>;
  expect(copy.props.address).toBe(row.address);
  expect(Boolean(copy.props.expandableAddress)).toBe(details === 'result');
  expect(Boolean(copy.props.compactInline)).toBe(details === 'result');
  expect(copy.props.numberOfLines).toBe(details === 'result' ? 1 : 0);
  if (details === 'result') {
    expect(nodes(root, NativeButton)).toHaveLength(0);
    actions[0].onPress();
    expect(book.output.shareRequestUri).toHaveBeenCalledWith(contactShareUri(book, { address: row.address, memo }));
  }
  actions.find(x => x.label === 'contacts.add')!.onPress();
  const editor = nodes(draw(), ContactEditor)[0];
  expect(editor.props.initial).toEqual({ name: '', address: row.address, memo });
  expect(editor.props.id).toBeUndefined();
  // A concurrent address-book update cannot turn this open Add into Edit.
  rows = [{ ...row, memo }];
  expect(nodes(draw(), ContactEditor)[0].props.id).toBeUndefined();
  expect(book.store.save).not.toHaveBeenCalled();
  editor.props.onClose!();
  actions.find(x => x.label === 'contacts.add')!.onPress();
  expect(nodes(draw(), BottomSheet)).toHaveLength(0);
});

it.each(['review', 'result'] as const)('does not add the same contact twice or an own wallet on %s', details => {
  const draw = (accounts: readonly AccountRecord[] = []) => render(() => ParticipantCard({
    book, accounts, label: 'Recipient', address: row.address, details,
  }));
  nodes(draw(), Pressable)[0].props.onPress!();
  const sheet = nodes(draw(), BottomSheet)[0];
  expect(sheet.props.headerActions!.map(x => x.label)).toEqual(details === 'result' ? ['contacts.share', 'contacts.edit'] : []);
  rows = [];
  const own = { networkId: book.network.id, address: row.address, identityKind: 'classic', label: 'Mine' } as AccountRecord;
  expect(nodes(draw([own]), BottomSheet)[0].props.headerActions!.map(x => x.label)).not.toContain('contacts.add');
});


it('shows the saved identity and wallet tag on one heading, with copy only inside the identity row', () => {
  rows = [];
  const own = { networkId: book.network.id, address: row.address, identityKind: 'classic', label: '22' } as AccountRecord;
  const draw = () => render(() => ParticipantCard({
    book, accounts: [own], label: 'Recipient', address: row.address, details: 'result',
  }));
  nodes(draw(), Pressable)[0].props.onPress!();
  const root = draw();
  const identity = nodes(root, AccountIdentity)[0] as React.ReactElement<React.ComponentProps<typeof AccountIdentity>>;
  expect(identity.props.name).toBe('22');
  expect(identity.props.supportingText).toBeUndefined();
  expect(nodes(identity.props.nameAccessory, Text)[0].props.children).toBe('contacts.source.account');
  expect(nodes(root, CopyAddressButton)).toHaveLength(0); // No sibling address block.
  const copy = nodes(identity.props.addressContent!({}), CopyAddressButton)[0];
  expect(copy.props.address).toBe(row.address);
  expect(nodes(root, BottomSheet)[0].props.headerActions!.map(action => action.label)).toEqual(['contacts.share']);
});

it('omits empty name and tag for an unknown result recipient without losing address and copy', () => {
  rows = [];
  const draw = () => render(() => ParticipantCard({ book, label: 'Recipient', address: row.address, details: 'result' }));
  nodes(draw(), Pressable)[0].props.onPress!();
  const root = draw();
  expect(nodes(root, AccountIdentity)).toHaveLength(0);
  expect(nodes(root, CopyAddressButton)[0].props.address).toBe(row.address);
});

it('participant editor Back returns to the identity menu and invalidates the abandoned editor without saving', () => {
  const draw = () => render(() => ParticipantCard({ book, address: row.address, label: 'Recipient', details: 'result' }));
  nodes(draw(), Pressable)[0].props.onPress!();
  nodes(draw(), BottomSheet)[0].props.headerActions!.find(action => action.label === 'contacts.edit')!.onPress();
  const editor = draw();
  const sheet = nodes(editor, BottomSheet)[0];
  const field = nodes(editor, ContactEditor)[0];
  expect(sheet.props.backAction).toMatchObject({ label: 'common.back' });
  expect(field.props.isCurrent!()).toBe(true);
  expect(sheet.props.headerActions?.map(action => action.label)).toEqual(['contacts.share']);
  expect(field.props).toMatchObject({ hideTitle: true, usesSheetHeader: true });
  sheet.props.backAction!.onPress();
  expect(field.props.isCurrent!()).toBe(false);
  const menu = draw();
  expect(nodes(menu, ContactEditor)).toHaveLength(0);
  expect(nodes(menu, BottomSheet)[0].props.title).toBe('Recipient');
  expect(nodes(menu, BottomSheet)[0].props.backAction).toBeUndefined();
  expect(nodes(menu, BottomSheet)[0].props.closeLabel).toBe('common.close');
  expect(book.store.save).not.toHaveBeenCalled();
});

it('keeps Save and Delete for a sheet-owned contact editor without duplicate Cancel or Share', () => {
  const root = render(() => ContactEditor({ book, initial: row, id: row.id, onClose: jest.fn(), hideTitle: true, usesSheetHeader: true }));
  const actions = nodes(root, NativeButton).map(node => node.props.label);
  expect(actions).toContain('contacts.save');
  expect(actions).toContain('contacts.delete');
  expect(actions).not.toContain('common.cancel');
  expect(actions).not.toContain('contacts.share');
});
