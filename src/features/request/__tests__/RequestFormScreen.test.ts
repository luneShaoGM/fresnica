import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { ScrollView, Text, TextInput } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Screen } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { defaultTheme } from '@ui/theme';

import { RequestFormScreen } from '../RequestFormScreen';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

jest.mock('react-native-qrcode-svg', () => ({
  __esModule: true,
  default: function QRCodeMock() {
    return null;
  },
}));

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
    t: (key: string, params?: Record<string, string>) => {
      if (key === 'request.qr.accessibility') return `qr:${params?.address}:${params?.uri}`;
      if (key === 'request.assetChoiceIssued') return `issued:${params?.code}:${params?.issuer}`;
      return key;
    },
  }),
}));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean };
  label?: string;
  disabled?: boolean;
  onPress?: () => void;
  keyboardType?: string;
  value?: string;
  options?: readonly { value: string; label: string; description?: string; accessibilityLabel?: string }[];
  onValueChange?: (value: string) => void;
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

function selectField(root: React.ReactNode, label: string) {
  let found: React.ReactElement<NodeProps> | undefined;
  visit(root, node => { if (node.type === SelectField && node.props.label === label) found = node; });
  return found;
}

function renderForm(overrides: Partial<React.ComponentProps<typeof RequestFormScreen>> = {}) {
  const onCopy = jest.fn();
  const onShare = jest.fn();
  const canonicalUri = 'web+stellar:pay?destination=GDESTINATION&amount=1';
  const layout = RequestFormScreen({
    accountLabel: 'Primary',
    accountAddress: 'GDESTINATION',
    assets: [{ kind: 'native' }, { kind: 'credit', code: 'usd', issuer: 'GISSUER' }],
    selectedAsset: { kind: 'native' },
    amountEnabled: true,
    amount: '1',
    memoType: 'id',
    memoValue: '7',
    message: 'Invoice',
    canonicalUri,
    busy: false,
    onSelectAsset: jest.fn(),
    onSetAmountEnabled: jest.fn(),
    onChangeAmount: jest.fn(),
    onSelectMemoType: jest.fn(),
    onChangeMemoValue: jest.fn(),
    onChangeMessage: jest.fn(),
    onCopy,
    onShare,
    onCancel: jest.fn(),
    ...overrides,
  });
  const root = layout.props.children as React.ReactElement<React.ComponentProps<typeof Screen>>;
  return { root, onCopy, onShare, canonicalUri };
}

describe('RequestFormScreen', () => {
  it('keeps the localized Back callback available during idle/busy and preserves the Request title', () => {

    for (const busy of [false, true]) {
      const onCancel = jest.fn();
      const { root } = renderForm({ busy, onCancel });
      expect(root.type).toBe(Screen);
      expect(root.props).toMatchObject({ scrollable: false, contentInset: 'none' });

      const header = React.Children.toArray(root.props.children).find(
        (child): child is React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>> =>
          React.isValidElement(child) && child.type === CenteredPageHeader,
      );
      expect(header?.props).toMatchObject({ title: 'request.title', backLabel: 'request.back', onBack: onCancel });
      expect(header?.props.backDisabled).not.toBe(true);
      header?.props.onBack?.();
      expect(onCancel).toHaveBeenCalledTimes(1);

      const scrollers: React.ReactElement<NodeProps>[] = [];
      visit(root, element => {
        if (element.type === ScrollView) scrollers.push(element);
      });
      expect(scrollers[0]?.props).toMatchObject({
        keyboardShouldPersistTaps: 'handled',
        showsVerticalScrollIndicator: false,
      });
    }
  });

  it('exposes amount, memo and message inputs with accessibility labels', () => {
    const { root } = renderForm();
    const inputs: React.ReactElement<NodeProps>[] = [];
    visit(root, element => {
      if (element.type === TextInput) inputs.push(element);
    });
    expect(inputs.map(input => input.props.accessibilityLabel)).toEqual([
      'request.amount.input',
      'request.memo.input.id',
      'request.message.input',
    ]);
    expect(inputs[0]?.props.keyboardType).toBe('decimal-pad');
    expect(inputs[1]?.props.keyboardType).toBe('number-pad');
  });

  it('shows an explicitly applied fiat preview and no QR or enabled sharing during conversion', () => {
    const onApply = jest.fn();
    const onCancel = jest.fn();
    const { root } = renderForm({
      canonicalUri: undefined,
      fiatEditor: {
        currency: 'USD',
        value: '15.00',
        rate: '0.20000000',
        previewXlm: '75.0000000',
        canUseNewQuote: false,
        onChange: jest.fn(),
        onUseNewQuote: jest.fn(),
        onCancel,
        onApply,
      },
    });
    const nodes: React.ReactElement<NodeProps>[] = [];
    visit(root, node => { nodes.push(node); });
    expect(nodes.find(node => node.type === TextInput)?.props).toMatchObject({
      accessibilityLabel: 'request.fiat.input',
      value: '15.00',
    });
    expect(nodes.some(node => node.type === QRCode)).toBe(false);
    expect(nodes.find(node => node.props.label === 'request.copy')?.props.disabled).toBe(true);
    expect(nodes.find(node => node.props.label === 'request.share')?.props.disabled).toBe(true);
    nodes.find(node => node.props.label === 'request.fiat.apply')?.props.onPress?.();
    nodes.find(node => node.props.label === 'request.fiat.cancel')?.props.onPress?.();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('selects the exact issuer when two request assets share a code', () => {
    const issuerA = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const issuerB = 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
    const assetA = { kind: 'credit' as const, code: 'USD', issuer: issuerA };
    const assetB = { kind: 'credit' as const, code: 'USD', issuer: issuerB };
    const onSelectAsset = jest.fn();
    const { root } = renderForm({
      assets: [{ kind: 'native' }, assetA, assetB],
      selectedAsset: assetA,
      onSelectAsset,
    });
    const picker = selectField(root, 'request.asset');
    const issuedOptions = picker?.props.options?.filter(option => option.label === 'USD');
    expect(issuedOptions?.map(option => option.description)).toEqual([issuerA, issuerB]);
    expect(issuedOptions?.map(option => option.accessibilityLabel)).toEqual([
      `issued:USD:${issuerA}`, `issued:USD:${issuerB}`,
    ]);
    expect(picker?.props.value).toBe(issuedOptions?.[0].value);
    picker?.props.onValueChange?.(issuedOptions![1].value);
    expect(onSelectAsset).toHaveBeenCalledWith(assetB);
    picker?.props.onValueChange?.('missing-asset');
    expect(onSelectAsset).toHaveBeenCalledTimes(1);
  });

  it('offers Return memo separately and preserves a value on same-type selection', () => {
    const onSelectMemoType = jest.fn();
    const { root } = renderForm({ onSelectMemoType });
    const picker = selectField(root, 'request.memo');
    expect(picker?.props.options?.map(option => option.value)).toEqual(['none', 'text', 'id', 'hash', 'return']);
    picker?.props.onValueChange?.('id');
    expect(onSelectMemoType).not.toHaveBeenCalled();
    picker?.props.onValueChange?.('return');
    expect(onSelectMemoType).toHaveBeenCalledWith('return');
  });

  it('keeps request asset and memo selection disabled while busy', () => {
    const onSelectAsset = jest.fn(), onSelectMemoType = jest.fn();
    const { root } = renderForm({ busy: true, onSelectAsset, onSelectMemoType });
    const assets = selectField(root, 'request.asset');
    const memo = selectField(root, 'request.memo');
    expect(assets?.props.disabled).toBe(true);
    expect(memo?.props.disabled).toBe(true);
    assets?.props.onValueChange?.(assets.props.options![1].value);
    memo?.props.onValueChange?.('return');
    expect(onSelectAsset).not.toHaveBeenCalled();
    expect(onSelectMemoType).not.toHaveBeenCalled();
  });

  it('routes Copy and Share without a QR visibility control', () => {
    const { root, onCopy, onShare } = renderForm();
    const actions = new Map<string, React.ReactElement<NodeProps>>();
    visit(root, element => {
      if (element.props.label?.startsWith('request.')) {
        actions.set(element.props.label ?? '', element);
      }
    });
    actions.get('request.copy')?.props.onPress?.();
    actions.get('request.share')?.props.onPress?.();
    expect([...actions.keys()].filter(label => label.startsWith('request.qr.'))).toEqual([]);
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('does not mix inbound payment actions into the receive form', () => {
    const { root } = renderForm();
    const labels: string[] = [];
    visit(root, node => { if (node.props.label) labels.push(node.props.label); });
    expect(labels).not.toContain('request.ingress.paste');
    expect(labels).not.toContain('request.ingress.scan');
  });

  it('keeps the canonical URI in QR without rendering the long raw link by default', () => {
    for (const canonicalUri of [
      'web+stellar:pay?destination=GDESTINATION',
      'web+stellar:pay?destination=GDESTINATION&amount=4&memo=7&memo_type=MEMO_ID&msg=Invoice',
    ]) {
      const { root } = renderForm({ canonicalUri });
      let qr: React.ReactElement<NodeProps> | undefined;
      let label: string | undefined;
      visit(root, element => {
        if (element.type === QRCode) qr = element;
        if (element.props.accessibilityLabel?.startsWith('qr:')) label = element.props.accessibilityLabel;
      });
      expect(qr?.props.value).toBe(canonicalUri);
      expect(label).toBe(`qr:GDESTINATION:${canonicalUri}`);
      let rawVisible = false;
      visit(root, element => { if (element.type === Text && element.props.children === canonicalUri) rawVisible = true; });
      expect(rawVisible).toBe(false);
    }
  });

  it('clears the QR and disables outbound actions when the canonical draft is invalid', () => {
    const { root } = renderForm({ canonicalUri: undefined, error: 'request.error.amount' });
    const states: Array<{ disabled?: boolean }> = [];
    visit(root, element => {
      expect(element.type).not.toBe(QRCode);
      if (['request.copy', 'request.share'].includes(element.props.label ?? '')) {
        states.push({ disabled: element.props.disabled });
      }
    });
    expect(states).toEqual([{ disabled: true }, { disabled: true }]);
  });

  it('preserves Copy and Share when a valid link is too long to render safely', () => {
    const canonicalUri = 'web+stellar:pay?destination=GDESTINATION&msg=' + '%F0%9F%99%82'.repeat(300);
    const { root } = renderForm({ canonicalUri });
    const labels: string[] = [];
    visit(root, element => {
      expect(element.type).not.toBe(QRCode);
      if (element.type === Text && typeof element.props.children === 'string') labels.push(element.props.children);
      if (['request.copy', 'request.share'].includes(element.props.label ?? '')) {
        expect(element.props.disabled).toBe(false);
      }
    });
    expect(labels).not.toContain(canonicalUri);
    expect(labels).toContain('request.qr.tooLong');
  });
});
