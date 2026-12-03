import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { ScrollView } from 'react-native';

import { Screen } from '@ui/components';
import { defaultTheme } from '@ui/theme';

import type { RequestPaymentIntent } from '../../../capabilities/request/requestUri';
import { RequestDeepLinkScreen, type RequestDeepLinkViewState } from '../RequestDeepLinkScreen';

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: () => ({ current: undefined }),
  useState: () => [undefined, jest.fn()],
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('react-native-qrcode-svg', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  label?: string;
  onPress?: () => void;
  onClose?: () => void;
  onContinue?: () => void;
  size?: string;
  variant?: string;
  disabled?: boolean;
  style?: unknown;
  scrollable?: boolean;
  contentInset?: string;
  showsVerticalScrollIndicator?: boolean;
  state?: RequestDeepLinkViewState;
  intent?: RequestPaymentIntent;
  reason?: string;
}>;

const intent: RequestPaymentIntent = {
  syntax: 'sep7-pay',
  destination: `G${'A'.repeat(55)}`,
  asset: { kind: 'native' },
  amount: '1',
  networkId: 'stellar-testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
};

describe('RequestDeepLinkScreen Native Close', () => {
  it.each([
    { state: { kind: 'ready' as const, intent, payers: [{ id: 'current-testnet-account', address: `G${'B'.repeat(55)}`, label: 'Wallet' }], incomplete: false } },
    { state: { kind: 'blocked' as const, reason: 'network-mismatch' as const } },
  ])('keeps localized Close on the original onClose and preserves the %p title', ({ state }) => {
    const onClose = jest.fn();
    const onContinue = jest.fn();
    const root = RequestDeepLinkScreen({ state, onClose, onContinue, onRetry: jest.fn() });
    expect(root.type).toBe(Screen);
    expect(root.props).toMatchObject({ scrollable: false, contentInset: 'none' });

    const [header, scroller] = React.Children.toArray(root.props.children).filter(
      (child): child is React.ReactElement<NodeProps> => React.isValidElement<NodeProps>(child),
    );
    expect(header?.type).toBe(CenteredPageHeader);
    expect(scroller?.type).toBe(ScrollView);
    expect(scroller?.props.showsVerticalScrollIndicator).toBe(false);
    expect(header?.props).toMatchObject({ title: 'request.deepLink.title', backLabel: 'request.deepLink.close', onBack: onClose, close: true });
    if (!React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(header)) throw new Error('Missing header');
    expect(header.props.backDisabled).not.toBe(true);
    header.props.onBack?.();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();

    const [content] = React.Children.toArray(scroller?.props.children).filter(
      (child): child is React.ReactElement<NodeProps> => React.isValidElement<NodeProps>(child),
    );
    if (state.kind === 'ready') {
      expect(content?.props).toMatchObject({ state, busy: false, onChoose: expect.any(Function) });
    } else {
      expect(content?.props).toMatchObject({ reason: 'network-mismatch' });
      expect(content?.props.onContinue).toBeUndefined();
    }

  });
});
