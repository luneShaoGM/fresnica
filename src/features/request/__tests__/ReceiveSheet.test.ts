import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { CopyAddressButton } from '@features/accounts/CopyAddressButton';
import { AppIcon } from '@ui/components/AppIcon';
import { BottomSheet } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';

import { ReceiveSheet } from '../ReceiveSheet';

let mockWidth = 390;
let mockRequestStep = false;
const mockSetEditing = jest.fn();
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 844, scale: 3, fontScale: 1 }),
}));
afterEach(() => { mockWidth = 390; });

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => {
    if (mockRequestStep && initial === false) { mockRequestStep = false; return [true, mockSetEditing]; }
    return [initial, jest.fn()];
  },
  useEffect: () => undefined,
}));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));
jest.mock('@ui/theme', () => ({
  useThemedStyles: (factory: (theme: unknown) => unknown) => factory(jest.requireActual('@ui/theme').defaultTheme),
}));
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));

type Node = React.ReactElement<{ children?: React.ReactNode }>;
function descendants(root: React.ReactNode): Node[] {
  if (!React.isValidElement<Node['props']>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(descendants)];
}

const address = 'G' + 'A'.repeat(55);

it('shows and copies the full address and encodes that exact address in the QR', async () => {
  const copyPublicText = jest.fn().mockResolvedValue(undefined);
  const root = ReceiveSheet({
    address,
    networkId: 'stellar-testnet',
    accountLabel: 'Daily wallet',
    copyPublicText,
    onShareAddress: jest.fn(),
    onClose: jest.fn(),
    renderRequest: jest.fn(),
  });
  const nodes = descendants(root);
  const copy = nodes.find(node => node.type === CopyAddressButton) as React.ReactElement<
    React.ComponentProps<typeof CopyAddressButton>
  >;
  const qr = nodes.find(node => node.type === QRCode);

  expect(root.type).toBe(BottomSheet);
  expect(root.props.title).toBe('Receive');
  expect(root.props.variant).toBe('content');
  expect(nodes.some(node => node.props.children === 'Daily wallet')).toBe(true);
  expect(nodes.some(node => node.props.children === 'Stellar Testnet')).toBe(true);
  expect(copy.props).toMatchObject({ address, numberOfLines: 0, appearance: 'interface-flow' });
  expect(qr?.props).toMatchObject({ value: address, size: 236 });
  expect(nodes.findIndex(node => node.type === QRCode)).toBeLessThan(
    nodes.findIndex(node => node.type === CopyAddressButton),
  );
  await copy.props.copyPublicText(copy.props.address);
  expect(copyPublicText).toHaveBeenCalledWith(address);
});

it('keeps the receive sheet open while switching to Request', () => {
  const order: string[] = [];
  const root = ReceiveSheet({
    address,
    networkId: 'stellar-testnet',
    copyPublicText: jest.fn(),
    onShareAddress: jest.fn(),
    onClose: () => order.push('close'),
    renderRequest: () => null,
  });
  const action = descendants(root).find(
    node => node.type === NativeButton && (node.props as React.ComponentProps<typeof NativeButton>).label === 'Create request link',
  ) as React.ReactElement<
    React.ComponentProps<typeof NativeButton>
  >;

  expect(action.props).toMatchObject({ label: 'Create request link', appearance: 'interface-flow' });
  action.props.onPress?.();
  action.props.onPress?.();
  expect(order).toEqual([]);
});


it('opens public-address sharing only on user press and coalesces rapid duplicate presses', async () => {
  let finish = () => {};
  const onShareAddress = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const renderRequest = jest.fn();
  const root = ReceiveSheet({
    address, networkId: 'stellar-testnet', copyPublicText: jest.fn(), onShareAddress,
    onClose: jest.fn(), renderRequest,
  });
  const action = descendants(root).find(
    node => node.type === NativeButton && (node.props as React.ComponentProps<typeof NativeButton>).label === 'Share address',
  ) as React.ReactElement<React.ComponentProps<typeof NativeButton>>;
  expect(onShareAddress).not.toHaveBeenCalled();
  action.props.onPress?.();
  action.props.onPress?.();
  expect(onShareAddress).toHaveBeenCalledTimes(1);
  expect(renderRequest).not.toHaveBeenCalled();
  finish();
  await Promise.resolve();
});

it('fits the QR to a narrow viewport and keeps design close separate from scroll content', () => {
  mockWidth = 250;
  const onClose = jest.fn();
  const root = ReceiveSheet({
    address, networkId: 'stellar-mainnet', copyPublicText: jest.fn(), onShareAddress: jest.fn(),
    onClose, renderRequest: jest.fn(),
  });
  const header = descendants(renderBottomSheetFrame(root.props).props.swipeHeader);
  const close = header.find(node => node.type === Pressable) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  const icon = header.find(node => node.type === AppIcon);
  const body = descendants(root);
  const scroll = body.find(node => node.type === ScrollView) as React.ReactElement<
    React.ComponentProps<typeof ScrollView>
  >;
  expect(body.find(node => node.type === QRCode)?.props).toMatchObject({ value: address, size: 218 });
  expect(close.props.accessibilityLabel).toBe('Close');
  expect(icon?.props).toMatchObject({ name: 'close', size: 20 });
  const closeStyle = close.props.style;
  expect(typeof closeStyle === 'function' && StyleSheet.flatten(closeStyle({ pressed: false }))).toMatchObject({
    width: 44,
    height: 44,
    borderRadius: 12,
  });
  expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  close.props.onPress?.({} as never);
  root.props.onClose();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('Request step Back returns to Receive without closing; header Close retires the entire sheet', () => {
  mockRequestStep = true;
  mockSetEditing.mockClear();
  const onClose = jest.fn();
  const renderRequest = jest.fn(() => null);
  try {
    const root = ReceiveSheet({ address, networkId: 'stellar-testnet', copyPublicText: jest.fn(),
      onShareAddress: jest.fn(), onClose, renderRequest });
    expect(root.props).toMatchObject({ title: 'Request', closeLabel: 'Close', backAction: { label: 'Back' } });
    expect(renderRequest).toHaveBeenCalledTimes(1);
    root.props.backAction.onPress();
    expect(mockSetEditing).toHaveBeenCalledWith(false);
    expect(onClose).not.toHaveBeenCalled();
    root.props.onClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    mockRequestStep = false;
  }
});
