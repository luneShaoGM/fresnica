import React from 'react';
let mockFiatVisible = false;
const mockSetFiatVisible = jest.fn((update: boolean | ((previous: boolean) => boolean)) => {
  mockFiatVisible = typeof update === 'function' ? update(mockFiatVisible) : update;
});
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: () => [mockFiatVisible, mockSetFiatVisible],
}));
import { Pressable, Text, View } from 'react-native';
import { AssetList, NativeAssetRow } from '../components/AssetList';
import { projectNativeBalanceBreakdown } from '../../../capabilities/balance/nativeBalanceBreakdown';

const mockIconState = { enabled: false, domain: undefined as string | undefined };
const mockReadDomain = jest.fn(() => mockIconState.domain);
const mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockDimensions,
}));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string, params?: { count?: number }) =>
      key === 'home.assets.poolPositionsNotListed' || key === 'home.assets.emptyIssued'
        ? jest.requireActual('../../../locale/localization').createLocalization('en').t(key, params)
        : key,
  }),
}));

jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({
    snapshot: { enabled: mockIconState.enabled, revision: 0 },
    service: { readDomain: mockReadDomain },
  }),
}));

it('presents available XLM and reserve separately, falls back honestly, and opens the exact native asset', () => {
  const breakdown = projectNativeBalanceBreakdown(
    {
      address: 'GACCOUNT',
      subentryCount: 0,
      numSponsoring: 0,
      numSponsored: 0,
      flags: { authRequired: false, authClawbackEnabled: false },
      balances: [{ kind: 'native', balance: native.balance, sellingLiabilities: '0' }],
    },
    { baseReserveStroops: 5000000, baseFeeStroops: 100 },
  );
  const onOpenAsset = jest.fn();
  const render = (value?: typeof breakdown) =>
    NativeAssetRow({ line: native, breakdown: value, onOpenAsset, t: key => key });
  const ready = render(breakdown);
  expect(texts(ready)).toEqual(['XLM', 'home.asset.available', '11', 'home.asset.reserved', '1']);
  const row = elements(ready, Pressable)[0].props as { onPress: () => void; accessibilityLabel: string };
  expect(row.accessibilityLabel).toBe('home.asset.openNativeDetails');
  row.onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(native.asset);
  expect(texts(render())).toContain('home.asset.accountBalance');
  expect(texts(render())).toContain('12');
  expect(texts(render())).toContain('—');
});
it('aligns a mainnet estimate beside Reserved while keeping independent accessibility', () => {
  const onOpenAsset = jest.fn();
  const render = () =>
    NativeAssetRow({
      line: native,
      breakdown: { available: '10.0000000', reserved: '2.0000000' } as Parameters<
        typeof NativeAssetRow
      >[0]['breakdown'],
      onOpenAsset,
      t: key => key,
      currency: 'USD',
      availableFiat: '5.00',
      reserveFiat: '1.00',
    });
  mockFiatVisible = false;
  const root = render();
  expect(root?.type).toBe(View);
  const [assetRow, metadataRow] = React.Children.toArray(root?.props.children) as React.ReactElement<{
    children: React.ReactNode;
  }>[];
  expect(assetRow.type).toBe(View);
  expect(metadataRow.type).toBe(View);
  const reserve = elements(metadataRow, View).find(node =>
    (node.props as { accessibilityLabel?: string }).accessibilityLabel?.startsWith('home.asset.reserved'),
  );
  expect(reserve?.props).toMatchObject({ accessibilityLabel: 'home.asset.reserved 2 XLM' });
  expect(texts(metadataRow)).toContain('≈ 1.00 USD');
  const identity = elements(assetRow, Pressable)[0].props as { onPress: () => void };
  const amount = elements(assetRow, Pressable)[1].props as { onPress: () => void; accessibilityLabel: string };
  expect(amount.accessibilityLabel).toBe('10 XLM');
  amount.onPress();
  expect(onOpenAsset).not.toHaveBeenCalled();
  expect(texts(render())).toContain('≈ 5.00 USD');
  const visibleAmount = elements(render(), Pressable)[1].props as {
    accessibilityLabel: string;
    accessibilityHint: string;
  };
  expect(visibleAmount.accessibilityLabel).toBe('preferences.estimate: ≈ 5.00 USD');
  expect(visibleAmount.accessibilityHint).toBe('home.asset.toggleFiat');
  amount.onPress();
  expect(texts(render())).toContain('10');
  identity.onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(native.asset);
  mockFiatVisible = false;
});

it('still shows an available estimate when Reserved is hidden, without a reserve row', () => {
  const root = NativeAssetRow({
    line: native,
    onOpenAsset: jest.fn(),
    t: key => key,
    showReserve: false,
    currency: 'USD',
    availableFiat: '3.00',
  });
  const children = React.Children.toArray(root?.props.children) as React.ReactElement[];
  expect(children.map(child => child.type)).toEqual([View, Text]);
  expect(texts(root)).toContain('≈ 3.00 USD');
  expect(texts(root)).not.toContain('home.asset.reserved');
});

it('never navigates or invents a fiat number when the current quote is missing', () => {
  const onOpenAsset = jest.fn();
  mockFiatVisible = true;
  const root = NativeAssetRow({ line: native, onOpenAsset, t: key => key, currency: 'USD' });
  const buttons = elements(root, Pressable);
  expect((buttons[1].props as { disabled?: boolean }).disabled).toBe(true);
  expect(texts(root)).toContain('12');
  expect(texts(root).some(value => value.includes('USD'))).toBe(false);
  (buttons[0].props as { onPress: () => void }).onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(native.asset);
  mockFiatVisible = false;
});

it('rejects an old amount press if the quote deadline passes before a re-render', () => {
  const expiry = Date.now() + 1_000;
  const onOpenAsset = jest.fn();
  mockFiatVisible = false;
  const root = NativeAssetRow({
    line: native,
    onOpenAsset,
    t: key => key,
    currency: 'USD',
    availableFiat: '6.00',
    reserveFiat: '1.00',
    quoteExpiresAt: expiry,
  });
  const amount = elements(root, Pressable)[1].props as { onPress: () => void };
  const reserve = elements(root, Pressable)[2].props as { onPress: () => void };
  const date = jest.spyOn(Date, 'now').mockReturnValue(expiry + 1);
  try {
    amount.onPress();
    reserve.onPress();
    expect(mockSetFiatVisible).toHaveBeenCalled();
    expect(mockFiatVisible).toBe(false);
    expect(onOpenAsset).not.toHaveBeenCalled();
  } finally {
    date.mockRestore();
  }
});

it.each([true, false])(
  'hides all expired main and reserve fiat output using old row props (showReserve=%s)',
  showReserve => {
    const expiresAt = Date.now() + 1_000;
    const now = jest.spyOn(Date, 'now').mockReturnValue(expiresAt + 1);
    const onOpenAsset = jest.fn();
    mockFiatVisible = true;
    try {
      const root = NativeAssetRow({
        line: native,
        breakdown: { available: '10.0000000', reserved: '2.0000000' } as Parameters<
          typeof NativeAssetRow
        >[0]['breakdown'],
        showReserve,
        onOpenAsset,
        t: key => key,
        currency: 'USD',
        availableFiat: '5.00',
        reserveFiat: '1.00',
        quoteExpiresAt: expiresAt,
      });
      const labels = texts(root);
      expect(labels).toContain('10');
      expect(labels.some(value => value.includes('USD'))).toBe(false);
      const buttons = elements(root, Pressable);
      expect(buttons).toHaveLength(2);
      expect(buttons[1].props).toMatchObject({
        disabled: true,
        accessibilityLabel: '10 XLM',
        accessibilityHint: 'home.asset.fiatUnavailable',
      });
      expect(onOpenAsset).not.toHaveBeenCalled();
    } finally {
      mockFiatVisible = false;
      now.mockRestore();
    }
  },
);

jest.mock('../../assets/TokenAssetIcon', () => ({ TokenAssetIcon: () => null }));

function elements(root: React.ReactNode, type: unknown): React.ReactElement<{ children?: React.ReactNode }>[] {
  const result: React.ReactElement<{ children?: React.ReactNode }>[] = [];
  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return;
    if (node.type === type) result.push(node);
    React.Children.forEach(node.props.children, visit);
  };
  visit(root);
  return result;
}

function texts(root: React.ReactNode): string[] {
  return elements(root, Text).map(element => React.Children.toArray(element.props.children).join(''));
}

const native = { asset: { kind: 'native' as const, code: 'XLM' as const }, balance: '12.0000000' };
const credit = {
  asset: { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' },
  balance: '3.0000000',
};

describe('Home hidden liquidity-pool positions', () => {
  const onOpenAsset = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the LP count even if XLM is the only directly rendered asset', () => {
    const root = AssetList({
      balances: [native],
      hiddenLiquidityPoolShareCount: 2,
      onOpenAsset,
    });
    const labels = texts(root);
    expect(labels).toContain('No other assets.');
    expect(labels).toContain('Liquidity-pool positions not shown in this list: 2.');
    expect(elements(root, Pressable)).toHaveLength(0);
    expect(labels).not.toContain('Refresh balances');
  });

  it('does not show a phantom LP notice if the account only has XLM', () => {
    const root = AssetList({
      balances: [native],
      hiddenLiquidityPoolShareCount: 0,
      onOpenAsset,
    });
    expect(texts(root).some(text => text.includes('home.assets.poolPositionsNotListed'))).toBe(false);
    expect(texts(root)).toContain('No other assets.');
  });

  it('preserves the existing LP count below a visible credit token', () => {
    const root = AssetList({
      balances: [native, credit],
      hiddenLiquidityPoolShareCount: 1,
      onOpenAsset,
    });
    const labels = texts(root);
    expect(labels).toContain('USD');
    expect(labels).toContain('Liquidity-pool positions not shown in this list: 1.');
    expect(labels).not.toContain('No other assets.');
    expect(labels).not.toContain('Refresh balances');
    expect(elements(root, Pressable)).toHaveLength(1);
    (elements(root, Pressable)[0].props as { onPress: () => void }).onPress();
    expect(onOpenAsset).toHaveBeenCalledWith(credit.asset);
  });
});

describe('Home asset identity and exact amount presentation', () => {
  afterEach(() => {
    mockDimensions.fontScale = 1;
    mockIconState.enabled = false;
    mockIconState.domain = undefined;
    mockReadDomain.mockClear();
  });

  it('prefers a cached domain and returns to the address when privacy disables media', () => {
    mockIconState.enabled = true;
    mockIconState.domain = 'issuer.example';
    const render = () => AssetList({ balances: [credit], hiddenLiquidityPoolShareCount: 0, onOpenAsset: jest.fn() });
    expect(texts(render())).toContain('issuer.example');
    expect(mockReadDomain).toHaveBeenLastCalledWith(credit.asset);
    mockIconState.domain = undefined;
    expect(texts(render())).toContain('GISSUER');
    mockIconState.domain = 'issuer.example';
    mockIconState.enabled = false;
    mockReadDomain.mockClear();
    expect(texts(render())).toContain('GISSUER');
    expect(mockReadDomain).not.toHaveBeenCalled();
  });

  it('renders native first and issued tokens immediately after it under one surface, regardless of ledger order', () => {
    const first = React.createElement(NativeAssetRow, { line: native, onOpenAsset: jest.fn(), t: key => key });
    const root = AssetList({ balances: [credit, native], children: first, hiddenLiquidityPoolShareCount: 0, onOpenAsset: jest.fn() });
    const group = elements(root, View).find(node => React.Children.toArray(node.props.children).length === 2 &&
      React.Children.toArray(node.props.children).some(child => React.isValidElement(child) && child.type === NativeAssetRow));
    expect(group).toBeDefined();
    const rows = React.Children.toArray(group!.props.children) as React.ReactElement[];
    expect(rows.map(row => row.type)).toEqual([NativeAssetRow, Pressable]);
  });

  it('preserves exact same-code issuer identities and full precision in taps and accessibility', () => {
    const second = { asset: { ...credit.asset, issuer: 'GOTHERISSUER' }, balance: '9007199254740993.1234567' };
    const onOpenAsset = jest.fn();
    const root = AssetList({ balances: [credit, second], hiddenLiquidityPoolShareCount: 0, onOpenAsset });
    expect(texts(root)).toContain('9,007,199,254,740,993.1234567');
    const rows = elements(root, Pressable);
    rows.forEach((row, index) => {
      const props = row.props as { accessibilityLabel: string; onPress: () => void };
      const line = [credit, second][index];
      expect(props.accessibilityLabel).toBe(`USD ${line.asset.issuer} balance ${['3', '9,007,199,254,740,993.1234567'][index]}`);
      props.onPress();
      expect(onOpenAsset).toHaveBeenLastCalledWith(line.asset);
    });
    const amount = elements(root, Text).find(node => node.props.children === '9,007,199,254,740,993.1234567');
    expect(amount?.props).toMatchObject({ numberOfLines: 1, selectable: true });
  });

  it('keeps same-code issuers distinguishable to screen readers when only balances are hidden', () => {
    const second = { asset: { ...credit.asset, issuer: 'GOTHERISSUER' }, balance: '7' };
    const root = AssetList({
      balances: [credit, second],
      discreet: false,
      hideBalances: true,
      hiddenLiquidityPoolShareCount: 0,
      onOpenAsset: jest.fn(),
    });
    expect(elements(root, Pressable)).toMatchObject([
      { props: { accessibilityLabel: 'USD GISSUER, home.privacy.balanceHidden' } },
      { props: { accessibilityLabel: 'USD GOTHERISSUER, home.privacy.balanceHidden' } },
    ]);
  });

  it('allows complete multiline amounts at accessibility font sizes', () => {
    mockDimensions.fontScale = 3;
    const root = AssetList({ balances: [credit], hiddenLiquidityPoolShareCount: 0, onOpenAsset: jest.fn() });
    const amount = elements(root, Text).find(node => node.props.children === '3');
    expect(amount?.props).toMatchObject({ numberOfLines: undefined, selectable: true });
    const nativeRoot = NativeAssetRow({ line: native, onOpenAsset: jest.fn(), t: key => key });
    const nativeAmount = elements(nativeRoot, Text).find(node => node.props.children === '12');
    expect(nativeAmount?.props).toMatchObject({ numberOfLines: undefined });
  });
});

it('hides only the reserve panel while preserving the available amount and exact asset action', () => {
  const onOpenAsset = jest.fn();
  const breakdown = { available: '10.0000000', reserved: '2.0000000' } as Parameters<
    typeof NativeAssetRow
  >[0]['breakdown'];
  const visible = NativeAssetRow({ line: native, breakdown, onOpenAsset, t: key => key, showReserve: true });
  const hidden = NativeAssetRow({ line: native, breakdown, onOpenAsset, t: key => key, showReserve: false });
  expect(texts(visible)).toContain('home.asset.reserved');
  expect(texts(hidden)).not.toContain('home.asset.reserved');
  expect(texts(hidden)).toContain('10');
  const button = elements(hidden, Pressable)[0] as React.ReactElement<{ onPress(): void }>;
  button.props.onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(native.asset);
});

it('applies the selected display formatter to pinned XLM without changing the value passed to it', () => {
  const formatAmount = jest.fn((value: string) => `formatted:${value}`);
  const root = NativeAssetRow({ line: native, onOpenAsset: jest.fn(), t: key => key, formatAmount });
  expect(formatAmount).toHaveBeenCalledWith('12.0000000');
  expect(texts(root)).toContain('formatted:12.0000000');
});

it('does not render, announce or toggle a saved fiat estimate, reserve or native amount in discreet mode', () => {
  const onOpenAsset = jest.fn();
  mockFiatVisible = true;
  try {
    const root = NativeAssetRow({
      discreet: true,
      line: native,
      breakdown: { available: '10.0000000', reserved: '2.0000000' } as Parameters<typeof NativeAssetRow>[0]['breakdown'],
      onOpenAsset,
      t: key => key,
      currency: 'USD',
      availableFiat: '5.00',
      reserveFiat: '1.00',
    });
    const [details, amount] = elements(root, Pressable);
    expect(texts(root)).toEqual(['XLM', 'home.asset.available', '••••', 'home.asset.reserved', '••••', '••••']);
    expect(amount.props).toMatchObject({ disabled: true, accessibilityLabel: 'home.privacy.balanceHidden', accessibilityHint: undefined });
    (details.props as { onPress: () => void }).onPress();
    expect(onOpenAsset).toHaveBeenCalledWith(native.asset);
  } finally {
    mockFiatVisible = false;
  }
});

it('keeps token identity on deliberate details navigation but does not render or announce its issuer or amount', () => {
  const onOpenAsset = jest.fn();
  const root = AssetList({ balances: [credit], discreet: true, hiddenLiquidityPoolShareCount: 0, onOpenAsset });
  expect(texts(root)).toEqual(['USD', '••••']);
  const [token] = elements(root, Pressable);
  expect(token.props).toMatchObject({ accessibilityLabel: 'USD, home.privacy.balanceHidden' });
  (token.props as { onPress: () => void }).onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(credit.asset);
});

it('toggles all issued amounts without revealing an issuer or repurposing row presses', () => {
  const onOpenAsset = jest.fn();
  const sibling = { asset: { kind: 'credit', code: 'EUR', issuer: 'GOTHER' }, balance: '9.25' } as const;
  const draw = (hideBalances: boolean) => AssetList({
    balances: [credit, sibling], discreet: true, hideBalances, hiddenLiquidityPoolShareCount: 0, onOpenAsset,
  });
  expect(texts(draw(true))).toEqual(['USD', '••••', 'EUR', '••••']);
  const visible = draw(false);
  expect(texts(visible)).toEqual(['USD', '3', 'EUR', '9.25']);
  const [usd, eur] = elements(visible, Pressable);
  expect(usd.props).toMatchObject({ accessibilityLabel: expect.not.stringContaining(credit.asset.issuer) });
  expect(eur.props).toMatchObject({ accessibilityLabel: expect.not.stringContaining('GOTHER') });
  (usd.props as { onPress: () => void }).onPress();
  expect(onOpenAsset).toHaveBeenCalledWith(credit.asset);
});

it('places the XLM-only empty message after the native row inside the same asset surface', () => {
  const first = React.createElement(NativeAssetRow, { line: native, onOpenAsset: jest.fn(), t: key => key });
  const root = AssetList({ balances: [native], children: first, hiddenLiquidityPoolShareCount: 0, onOpenAsset: jest.fn() });
  const group = elements(root, View).find(node => React.Children.toArray(node.props.children).includes(first) ||
    React.Children.toArray(node.props.children).some(child => React.isValidElement(child) && child.type === NativeAssetRow));
  expect(group).toBeDefined();
  expect(texts(group)).toContain('No other assets.');
  const filtered = AssetList({ balances: [native], children: first, emptyState: React.createElement(Text, null, 'Filtered empty'),
    hiddenLiquidityPoolShareCount: 0, onOpenAsset: jest.fn() });
  expect(texts(filtered)).not.toContain('No other assets.');
  expect(texts(filtered)).toContain('Filtered empty');
});
