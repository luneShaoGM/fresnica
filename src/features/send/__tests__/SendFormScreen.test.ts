import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { ScrollView, Text, TextInput } from 'react-native';

import { Screen } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { defaultTheme } from '@ui/theme';

import { SendEntryScreen, SendFormScreen } from '../SendFormScreen';
import { AssetPicker } from '../../assets/AssetPicker';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string) =>
      ({
        'common.cancel': 'localized:cancel',
        'send.memo.type.none': 'None',
        'send.memo.type.text': 'Text',
        'send.memo.type.id': 'ID',
        'send.memo.type.hash': 'Hash',
        'send.memo.type.return': 'Return',
        'send.memo.input.id': 'ID memo',
        'send.memo.placeholder.id': 'Unsigned 64-bit decimal ID',
        'send.memo.hint.id': 'Decimal ID hint',
      })[key] ?? key,
  }),
}));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean };
  accessibilityHint?: string;
  onPress?: () => void;
  keyboardType?: string;
  editable?: boolean;
  autoFocus?: boolean;
  accessibilityLiveRegion?: 'none' | 'polite' | 'assertive';
  value?: string;
  options?: readonly { value: string; label: string }[];
  onValueChange?: (value: string) => void;
  label?: string;
  disabled?: boolean;
  size?: string;
  variant?: string;
  style?: unknown;
  scrollable?: boolean;
  contentInset?: string;
  keyboardShouldPersistTaps?: string;
  showsVerticalScrollIndicator?: boolean;
}>;
function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

function memoSelector(root: React.ReactNode) {
  let found: React.ReactElement<NodeProps> | undefined;
  visit(root, node => { if (node.type === SelectField) found = node; });
  return found;
}

function renderForm(onSelectMemoType = jest.fn(), building = false, step: 'details' | 'recipient' = 'recipient',
  overrides: Partial<Parameters<typeof SendFormScreen>[0]> = {}) {
  return {
    onSelectMemoType,
    root: SendFormScreen({
      step,
      accountLabel: 'Primary',
      accountAddress: 'GSENDER',
      balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '10.0000000' }],
      selectedAsset: { kind: 'native', code: 'XLM' },
      nativeAvailable: '8.9999900',
      canPayFee: true,
      destination: 'GDESTINATION',
      amount: '1',
      memoType: 'id',
      memoValue: '0007',
      building,
      onSelectAsset: jest.fn(),
      onChangeDestination: jest.fn(),
      onChangeAmount: jest.fn(),
      onSelectMemoType,
      onChangeMemoValue: jest.fn(),
      onContinue: jest.fn(),
      ...overrides,
    }),
  };
}
describe('SendFormScreen memo families', () => {
  it.each([false, true])('keeps the back arrow available when building=%s with the Send header', building => {
    const { root: form } = renderForm(jest.fn(), building, 'details');
    const onCancel = jest.fn();
    const root = SendEntryScreen({ onCancel, children: form });
    expect(root.type).toBe(Screen);
    expect(root.props).toMatchObject({ scrollable: false, contentInset: 'none' });

    const header = React.Children.toArray(root.props.children).find(
      (child): child is React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>> =>
        React.isValidElement(child) && child.type === CenteredPageHeader,
    );
    expect(header?.props).toMatchObject({ title: 'nav.send', backLabel: 'common.back', onBack: onCancel, iconStyle: 'lucide' });
    expect(header?.props.backDisabled).not.toBe(true);
    expect(header?.props.close).not.toBe(true);
    header?.props.onBack?.();
    expect(onCancel).toHaveBeenCalledTimes(1);

    const scrolls: React.ReactElement<NodeProps>[] = [];
    visit(root, element => {
      if (element.type === ScrollView) scrolls.push(element);
    });
    expect(scrolls[0]?.props).toMatchObject({
      keyboardShouldPersistTaps: 'handled',
      showsVerticalScrollIndicator: false,
    });
  });

  it('shows amount and asset only in Details, and destination/Memo only in Recipient', () => {
    const details = renderForm(jest.fn(), false, 'details').root;
    const recipient = renderForm(jest.fn(), false, 'recipient').root;
    const strings = (root: React.ReactNode) => {
      const results: string[] = [];
      visit(root, node => {
        if (node.type === Text && typeof node.props.children === 'string') results.push(node.props.children);
      });
      return results;
    };
    expect(strings(details)).toContain('send.form.asset');
    expect(strings(details)).toContain('send.form.amount');
    expect(strings(details)).not.toContain('send.step.recipient');
    expect(memoSelector(details)).toBeUndefined();
    expect(strings(recipient)).not.toContain('send.form.asset');
    expect(strings(recipient)).not.toContain('send.form.amount');
    expect(strings(recipient)).toContain('send.step.recipient');
    expect(memoSelector(recipient)?.props.label).toBe('send.form.memo');
    const back = jest.fn();
    const cancel = jest.fn();
    const header = React.Children.toArray(SendEntryScreen({ children: recipient, onBack: back, onCancel: cancel }).props.children).find(
      (child): child is React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>> =>
        React.isValidElement(child) && child.type === CenteredPageHeader,
    );
    expect(header?.props).toMatchObject({ title: 'send.step.recipient', onBack: back, action: { onPress: cancel } });
    header?.props.onBack?.();
    header?.props.action?.onPress();
    expect(back).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('keeps all five memo families in the selected-value field and a numeric ID input', () => {
    const { root } = renderForm();
    const picker = memoSelector(root);
    let idInput: React.ReactElement<NodeProps> | undefined;
    visit(root, element => {
      if (element.type === TextInput && element.props.accessibilityLabel === 'ID memo') idInput = element;
    });
    expect(picker?.props.value).toBe('id');
    expect(picker?.props.options).toEqual([
      { value: 'none', label: 'None' },
      { value: 'text', label: 'Text' },
      { value: 'id', label: 'ID' },
      { value: 'hash', label: 'Hash' },
      { value: 'return', label: 'Return' },
    ]);
    expect(idInput?.props.keyboardType).toBe('number-pad');
    expect(idInput?.props.value).toBe('0007');
  });

  it.each(['hash', 'return'])('routes the distinct %s memo type through the existing callback', type => {
    const { root, onSelectMemoType } = renderForm();
    memoSelector(root)?.props.onValueChange?.(type);
    expect(onSelectMemoType).toHaveBeenCalledTimes(1);
    expect(onSelectMemoType).toHaveBeenCalledWith(type);
  });

  it('does not reset the value when selecting the same memo family', () => {
    const { root, onSelectMemoType } = renderForm();
    memoSelector(root)?.props.onValueChange?.('id');
    expect(onSelectMemoType).not.toHaveBeenCalled();
  });

  it.each([{ building: true, active: true }, { building: false, active: false }])(
    'does not change memo while building=$building and active=$active',
    ({ building, active }) => {
      const { root, onSelectMemoType } = renderForm(jest.fn(), building, 'recipient', { active });
      const picker = memoSelector(root);
      expect(picker?.props.disabled).toBe(true);
      picker?.props.onValueChange?.('return');
      expect(onSelectMemoType).not.toHaveBeenCalled();
    },
  );
});

describe('Send credit availability', () => {
  const asset = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
  function continueButton(root: React.ReactNode) {
    let match: React.ReactElement<NodeProps> | undefined;
    visit(root, node => {
      if (node.props.accessibilityState?.disabled !== undefined) match = node;
    });
    return match;
  }

  it('offers amount entry instead of review on an empty permission return', () => {
    const onEnterAmount = jest.fn();
    const onContinue = jest.fn();
    const { root } = renderForm(jest.fn(), false, 'recipient', { amount: '', destination: '', onEnterAmount, onContinue });
    const button = continueButton(root);
    expect(button?.props.disabled).toBe(false);
    expect(JSON.stringify(button?.props.children)).toContain('send.step.enterAmount');
    button?.props.onPress?.();
    expect(onEnterAmount).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('shows exact spendable credit once in the amount card and keeps it eligible', () => {
    const { root } = renderForm(jest.fn(), false, 'details', {
      selectedAsset: asset,
      amount: '0.0000001',
      balances: [{ asset, balance: '10.0000001', sellingLiabilities: '10', isAuthorized: true }],
    });
    const texts: React.ReactNode[] = [];
    let picker: React.ComponentProps<typeof AssetPicker> | undefined;
    visit(root, node => {
      if (node.type === Text) texts.push(node.props.children);
      if (node.type === AssetPicker) picker = node.props as React.ComponentProps<typeof AssetPicker>;
    });
    expect(texts.filter(value => value === 'assets.availability.available')).toHaveLength(1);
    expect(texts).toContain(`0.0000001 ${asset.code}`);
    expect(picker).toMatchObject({
      purpose: 'send',
      compactTrigger: true,
      selectedAsset: asset,
      balances: [{ asset, balance: '10.0000001', sellingLiabilities: '10', isAuthorized: true }],
    });
    expect(continueButton(root)?.props.disabled).toBe(false);
  });

  it.each(['details', 'recipient'] as const)('blocks both UI and direct continue from %s when credit facts are unknown', step => {
    const onContinue = jest.fn();
    const { root } = renderForm(jest.fn(), false, step, {
      selectedAsset: asset, balances: [{ asset, balance: '10' }], onContinue,
    });
    const button = continueButton(root);
    expect(button?.props.disabled).toBe(true);
    expect(button?.props.accessibilityHint).toBe('assets.availability.send.unknown');
    button?.props.onPress?.();
    expect(onContinue).not.toHaveBeenCalled();
    const text: React.ReactNode[] = [];
    visit(root, node => { if (node.type === Text) text.push(node.props.children); });
    expect(text).toContain('assets.availability.send.unknown');
  });
});

describe('Send amount and recipient actions', () => {
  it.each([
    ['loading', 'send.step.checkingBalance'],
    ['failed', 'send.blocked.loadErrorTitle'],
  ] as const)('keeps amount editable with a local balance status (%s) and no actionable Max/Continue', (entryBalance, message) => {
    const onContinue = jest.fn();
    const onRefreshBalance = jest.fn();
    const { root } = renderForm(jest.fn(), false, 'details', {
      entryBalance, balances: [], nativeAvailable: undefined, canPayFee: false,
      onMax: jest.fn(), onContinue, onRefreshBalance,
    });
    const nodes: React.ReactElement<NodeProps>[] = [];
    visit(root, node => nodes.push(node));
    const amount = nodes.find(node => node.type === TextInput);
    const max = nodes.find(node => node.type === NativeButton && node.props.label === 'swap.form.max');
    const retry = nodes.find(node => node.type === NativeButton && node.props.label === 'send.step.retryBalance');
    expect(amount?.props).toMatchObject({ editable: true, value: '1' });
    expect(amount?.props.autoFocus).toBeUndefined();
    expect(nodes.find(node => node.type === AssetPicker)?.props.disabled).toBe(true);
    expect(nodes.find(node => node.type === Text && node.props.children === message)?.props.accessibilityLiveRegion).toBe('polite');
    expect(nodes.find(node => node.type === Text && ['0 XLM', 'send.step.insufficientFee'].includes(String(node.props.children)))).toBeUndefined();
    expect(max?.props.disabled).toBe(true);
    const proceed = nodes.find(node => node.props.accessibilityHint === message);
    expect(proceed?.props).toMatchObject({ disabled: true, accessibilityState: { disabled: true } });
    proceed?.props.onPress?.();
    if (entryBalance === 'failed') {
      expect(retry?.props.disabled).toBe(false);
      retry?.props.onPress?.();
      expect(onRefreshBalance).toHaveBeenCalledTimes(1);
    } else {
      expect(retry).toBeUndefined();
    }
    expect(onContinue).not.toHaveBeenCalled();
  });
  it.each([
    ['8.9999900', true, undefined],
    ['8.9999901', true, 'send.step.insufficientBalance'],
    ['0', true, 'send.step.amountInvalid'],
    ['0.00000001', true, 'send.step.amountInvalid'],
    ['1', false, 'send.step.insufficientFee'],
    ['', true, undefined],
  ] as const)('validates amount %s and fee capacity %s', (amount, canPayFee, message) => {
    const onContinue = jest.fn();
    const { root } = renderForm(jest.fn(), false, 'details', { amount, canPayFee, onContinue });
    let button: React.ReactElement<NodeProps> | undefined;
    visit(root, node => {
      if (node.props.accessibilityState?.disabled !== undefined) button = node;
    });
    const disabled = amount === '' || message !== undefined;
    expect(button?.props.disabled).toBe(disabled);
    expect(button?.props.accessibilityHint).toBe(message);
    button?.props.onPress?.();
    expect(onContinue).toHaveBeenCalledTimes(disabled ? 0 : 1);
  });
  it('offers a balance recheck when fees block Continue and disables duplicate presses while checking', () => {
    const onRefreshBalance = jest.fn();
    for (const balanceRefresh of ['idle', 'checking'] as const) {
      const { root } = renderForm(jest.fn(), false, 'details', { canPayFee: false, balanceRefresh, onRefreshBalance });
      const label = balanceRefresh === 'idle' ? 'send.step.recheckBalance' : 'send.step.checkingBalance';
      let recheck: React.ReactElement<NodeProps> | undefined;
      visit(root, node => { if (node.type === NativeButton && node.props.label === label) recheck = node; });
      expect(recheck?.props.disabled).toBe(balanceRefresh === 'checking');
      if (!recheck?.props.disabled) recheck?.props.onPress?.();
    }
    expect(onRefreshBalance).toHaveBeenCalledTimes(1);
  });

  it('exposes account/address book selection and scanning only on Recipient', () => {
    const onChooseRecipient = jest.fn();
    const onScanRecipient = jest.fn();
    for (const [step, building, active, expected] of [
      ['details', false, true, 0],
      ['recipient', false, true, 2],
      ['recipient', true, true, 2],
      ['recipient', false, false, 2],
    ] as const) {
      const { root } = renderForm(jest.fn(), building, step, { onChooseRecipient, onScanRecipient, active });
      const actions: React.ReactElement<NodeProps>[] = [];
      visit(root, node => { if (node.type === NativeIconButton) actions.push(node); });
      expect(actions).toHaveLength(expected);
      if (expected) {
        expect(actions.map(node => node.props.label)).toEqual(['send.recipient.chooseFrom', 'contacts.scan.open']);
        for (const action of actions) {
          expect(action.props.disabled).toBe(building || !active);
          action.props.onPress?.();
        }
      }
    }
    expect(onChooseRecipient).toHaveBeenCalledTimes(1);
    expect(onScanRecipient).toHaveBeenCalledTimes(1);
  });
});

it.each([['  ', undefined], ['not-a-stellar-address', 'Enter a valid address']])(
  'disables review for a missing or flagged address (%s)',
  (destination, recipientError) => {
    const onContinue = jest.fn();
    const { root } = renderForm(jest.fn(), false, 'recipient', { destination, recipientError, onContinue });
    let continueButton: React.ReactElement<NodeProps> | undefined;
    const visible: React.ReactNode[] = [];
    visit(root, element => {
      if (element.props.children === 'send.step.toSummary') visible.push(element.props.children);
      if (element.props.children === recipientError && element.type === Text) visible.push(element.props.children);
      if (element.props.accessibilityState?.disabled !== undefined) continueButton = element;
    });
    expect(continueButton?.props.disabled).toBe(true);
    continueButton?.props.onPress?.();
    expect(onContinue).not.toHaveBeenCalled();
    if (recipientError) expect(visible).toContain(recipientError);
  },
);
