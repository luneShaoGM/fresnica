import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { ScrollView, Text, TextInput } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { buildRequestUri, parseRequestInput } from '@capabilities/request/requestUri';

import { Screen } from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { SelectField } from '@ui/components/SelectField';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { defaultTheme } from '@ui/theme';

import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { AccountAvatar } from '../../contacts/AccountAvatar';
import { RequestFormScreen } from '../RequestFormScreen';

const mockTokenMetadata = {
  enabled: false,
  readDomain: jest.fn<string | undefined, [{ issuer: string }]>(),
};
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: { readDomain: mockTokenMetadata.readDomain },
    snapshot: { enabled: mockTokenMetadata.enabled },
  }),
}));
beforeEach(() => {
  mockTokenMetadata.enabled = false;
  mockTokenMetadata.readDomain.mockReset();
});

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
      if (key === 'request.addressAccessibility') return `address:${params?.address}`;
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
  appearance?: string;
  leading?: React.ReactElement<React.ComponentProps<typeof TokenAssetIcon>>;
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
  if (node.type === AccountIdentity) {
    visit(AccountIdentity((node as React.ReactElement<React.ComponentProps<typeof AccountIdentity>>).props), callback);
    return;
  }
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
    linkPreviewOpen: true,
    onOpenLinkPreview: jest.fn(),
    onCloseLinkPreview: jest.fn(),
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
  it('shows a live request QR and sharing actions inside Receive without opening a preview', () => {
    const { root } = renderForm({ embedded: true, linkPreviewOpen: false });
    const nodes: React.ReactElement<NodeProps>[] = [];
    visit(React.createElement(React.Fragment, null, root), node => nodes.push(node));
    expect(nodes.some(node => node.props.label === 'request.back')).toBe(false);
    expect(nodes.filter(node => node.type === QRCode)).toHaveLength(1);
    expect(nodes.map(node => node.props.label)).toEqual(expect.arrayContaining(['request.copy', 'request.share']));
  });

  it('renders one compact receiving-account card and uses the selected token for the chip and amount unit', () => {
    const address = 'G' + 'A'.repeat(52) + 'XYZ';
    const usd = { kind: 'credit' as const, code: 'USD', issuer: 'GUSDISSUER' };
    const { root } = renderForm({ accountAddress: address, active: false, assets: [usd], selectedAsset: usd, linkPreviewOpen: false });
    const nodes: React.ReactElement<NodeProps>[] = [];
    visit(root, node => nodes.push(node));

    const identity = nodes.find(node => node.type === AccountIdentity);
    expect(identity?.props).toMatchObject({ address, name: 'Primary', label: 'request.receivingAccount' });
    expect(identity?.props.onPress).toBeUndefined();
    expect(nodes.find(node => node.type === AccountAvatar)?.props).toEqual({ address, active: false, size: 32 });
    expect(nodes.find(node => node.props.accessibilityLabel === `address:${address}`)?.props.children)
      .toBe(formatPublicAddress(address));
    const asset = selectField(root, 'request.asset');
    expect(asset?.props.appearance).toBe('asset');
    expect(asset?.props.leading?.type).toBe(TokenAssetIcon);
    expect(asset?.props.leading?.props.asset).toEqual(usd);
    expect(nodes.some(node => node.type === Text && node.props.children === 'USD')).toBe(true);
  });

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

  it('uses the shared amount selector without changing open, fixed or busy behavior', () => {
    const onSetAmountEnabled = jest.fn();
    for (const amountEnabled of [false, true]) {
      const { root } = renderForm({ amountEnabled, busy: amountEnabled, onSetAmountEnabled });
      const groups: React.ReactElement<React.ComponentProps<typeof SegmentedControl>>[] = [];
      visit(root, element => {
        if (element.type === SegmentedControl) groups.push(
          element as React.ReactElement<React.ComponentProps<typeof SegmentedControl>>,
        );
      });
      expect(groups).toHaveLength(1);
      const { options, value, disabled, onValueChange } = groups[0].props;
      expect(options.map(option => option.label)).toEqual(['request.amount.open', 'request.amount.fixed']);
      expect(value).toBe(amountEnabled ? 'fixed' : 'open');
      expect(disabled).toBe(amountEnabled);
      if (!disabled) onValueChange('fixed');
    }
    expect(onSetAmountEnabled).toHaveBeenCalledTimes(1);
    expect(onSetAmountEnabled).toHaveBeenCalledWith(true);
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
    expect(nodes.some(node => node.props.label === 'request.copy' || node.props.label === 'request.share')).toBe(false);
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
    expect(issuedOptions?.map(option => option.description)).toEqual(['GAAA...AAAA', 'GBBB...BBBB']);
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

  it('routes Copy and Share from the open request-link sheet', () => {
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

  it('keeps the exact canonical URI in the link-sheet QR without exposing the raw string', () => {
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
    expect(states).toEqual([]);
  });

  it.each([2953, 2954])('handles a generated %i-byte Testnet request at the QR boundary', length => {
    const destination = 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H';
    const network = { id: 'stellar-testnet' as const, networkPassphrase: 'Test SDF Network ; September 2015' };
    const deps = { currentNetwork: network, isClassicAccountAddress: (value: string) => value === destination };
    const message = '收'.repeat(292) + 'a'.repeat(length - 2952);
    const memo = { type: 'return' as const, value: 'ff'.repeat(32) };
    const canonicalUri = buildRequestUri(deps, { destination, network, amount: '1.20', memo, message });
    expect(canonicalUri).toHaveLength(length);
    expect(parseRequestInput(deps, canonicalUri)).toMatchObject({
      status: 'accepted',
      intent: { destination, amount: '1.20', memo, message, networkId: network.id },
    });
    const { root } = renderForm({ canonicalUri, accountAddress: destination });
    const qrValues: string[] = [];
    const actions: string[] = [];
    let tooLong = false;
    visit(root, element => {
      if (element.type === QRCode && element.props.value) qrValues.push(element.props.value);
      if (element.type === Text && element.props.children === 'request.qr.tooLong') tooLong = true;
      if (element.props.label === 'request.copy' || element.props.label === 'request.share') {
        expect(element.props.disabled).toBe(false);
        actions.push(element.props.label);
      }
    });
    expect(qrValues).toEqual(length === 2953 ? [canonicalUri] : []);
    expect(tooLong).toBe(length === 2954);
    expect(actions).toEqual(['request.copy', 'request.share']);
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


it('uses a cached domain for option display while still making the full issuer searchable and readable', () => {
  const asset = { kind: 'credit' as const, code: 'USD', issuer: 'G' + 'A'.repeat(55) };
  mockTokenMetadata.readDomain.mockReturnValue('issuer.example');
  const props = { assets: [asset], selectedAsset: asset };
  const describeAsset = () => selectField(renderForm(props).root, 'request.asset')?.props.options?.[0];
  expect(describeAsset()?.description).toBe('GAAA...AAAA');
  expect(mockTokenMetadata.readDomain).not.toHaveBeenCalled();
  mockTokenMetadata.enabled = true;
  expect(describeAsset()).toMatchObject({
    description: 'issuer.example',
    descriptionNumberOfLines: 1,
    accessibilityLabel: `issued:USD:${asset.issuer}`,
    searchText: asset.issuer,
  });
});

it('keeps generated QR and share actions out of the form until opening the link preview', () => {
  const { root } = renderForm({ linkPreviewOpen: false });
  visit(root, element => {
    expect(element.type).not.toBe(QRCode);
    expect(['request.copy', 'request.share']).not.toContain(element.props.label);
  });
});
