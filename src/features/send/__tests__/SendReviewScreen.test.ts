import React from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PassphrasePrompt } from '../../../ui/components/PassphrasePrompt/PassphrasePrompt';
let mockAuthorizing = false;
let mockPrevious: { current: boolean } | undefined;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: (initial: boolean) => (mockPrevious ??= { current: initial }),
  useEffect: (callback: () => void) => callback(),
  useState: () => [
    mockAuthorizing,
    (v: boolean) => {
      mockAuthorizing = v;
    },
  ],
}));
beforeEach(() => {
  mockAuthorizing = false;
  mockPrevious = undefined;
});

import type { PaymentReview } from '../../../capabilities/payment/buildPaymentReview';
import { NativeButton } from '@ui/components/NativeButton';
import { SendReviewScreen } from '../SendReviewScreen';
import { ReviewDetails } from '@ui/components/ReviewDetails/ReviewDetails';
import { defaultTheme } from '@ui/theme';
import { ReviewAssetSummary } from '../../assets/ReviewAssetSummary';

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
        'send.memo.type.none': 'None',
        'send.memo.type.text': 'Text',
        'send.authorization.passphraseRequired': 'localized:passphrase-required',
        'send.authorization.passphraseHint': 'localized:passphrase-hint',
        'passphrase.review.continue': 'localized:continue',
        'send.authorization.appPassphrase': 'localized:app-passphrase',
      })[key] ?? key,
  }),
}));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  accessibilityHint?: string;
  hint?: string;
  accessibilityLabel?: string;
  accessibilityLiveRegion?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  label?: string;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  mono?: boolean;
  value?: string;
  appearance?: string;
}>;
function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

const review: PaymentReview = {
  transactionXdrBase64: 'AAAA',
  networkId: 'testnet',
  source: 'GSOURCE',
  fee: '100',
  operation: 'payment',
  destination: 'GDESTINATION',
  amount: '1.0000000',
  asset: { kind: 'native' },
  memo: { type: 'text', value: 'hello' },
};

const baseProps: Parameters<typeof SendReviewScreen>[0] = {
  review,
  submitting: false,
  passphraseRequired: false,
  passphraseInput: { current: null },
  hasPassphrase: false,
  onPassphrasePresenceChange: jest.fn(),
  onConfirm: jest.fn(),
  onBack: jest.fn(),
};

function renderReview(overrides: Partial<Parameters<typeof SendReviewScreen>[0]> = {}) {
  return SendReviewScreen({ ...baseProps, ...overrides });
}
describe('SendReviewScreen authorization stages', () => {
  it('opens the password prompt only after Continue, and cancellation returns to review', () => {
    const inputRef = { current: { clear: jest.fn(), consume: jest.fn() } };
    let root = renderReview({ passphraseRequired: true, passphraseInput: inputRef });
    let slide: React.ReactElement<{ onPress(): void }> | undefined;
    let prompt: React.ReactElement<Parameters<typeof PassphrasePrompt>[0]> | undefined;
    visit(root, e => {
      if (e.type === NativeButton) slide = e as typeof slide;
      if (e.type === PassphrasePrompt) prompt = e as typeof prompt;
    });
    expect(prompt?.props.visible).toBe(false);
    slide?.props.onPress();
    root = renderReview({ passphraseRequired: true, passphraseInput: inputRef });
    visit(root, e => {
      if (e.type === PassphrasePrompt) prompt = e as typeof prompt;
    });
    expect(prompt?.props.visible).toBe(true);
    expect(prompt?.props.inputRef).toBe(inputRef);
    prompt?.props.onCancel();
    expect(inputRef.current.clear).toHaveBeenCalled();
    expect(mockAuthorizing).toBe(false);
    expect(baseProps.onConfirm).not.toHaveBeenCalled();
  });

  it('labels Return distinctly from Hash while rendering the canonical transaction memo', () => {
    const memo = 'ab'.repeat(32);
    const root = renderReview({ review: { ...review, memo: { type: 'return', value: memo } } });
    let memoRow: React.ReactElement<NodeProps> | undefined;
    visit(root, element => {
      if (element.props.label === 'send.review.memo') memoRow = element;
    });
    expect(memoRow?.props.value).toBe('send.memo.type.return · ' + memo);
    expect(memoRow?.props.value).not.toBe('send.memo.type.hash · ' + memo);
    expect(memoRow?.props.mono).toBe(true);
  });

  it('keeps Continue available without an inline passphrase', () => {
    const root = renderReview();
    let input: React.ReactElement<NodeProps> | undefined;
    let slider: React.ReactElement<NodeProps> | undefined;

    visit(root, element => {
      if (element.type === NativeButton) slider = element;
    });

    expect(input).toBeUndefined();
    expect(slider?.props.label).toBe('localized:continue');
    expect(slider?.props.disabled).toBe(false);
  });
});

describe('SendReviewScreen gutters', () => {
  it.each(['payment', 'create-account'] as const)(
    'insets the %s content and Continue with one shared gutter',
    operation => {
      const sourceCard = React.createElement(View, { accessibilityLabel: 'fixture:source-card' });
      const recipientCard = React.createElement(View, { accessibilityLabel: 'fixture:recipient-card' });
      const root = renderReview({
        review: { ...review, operation, memo: operation === 'payment' ? undefined : review.memo },
        sourceCard,
        recipientCard,
      });
      const gutter = defaultTheme.spacing.lg;
      let scroller: React.ReactElement<NodeProps> | undefined;
      let footer: React.ReactElement<NodeProps> | undefined;
      visit(root, element => {
        if (element.type === ScrollView) scroller = element;
        if (
          element.type === View &&
          React.isValidElement(element.props.children) &&
          element.props.children.type === NativeButton
        )
          footer = element;
      });
      expect(StyleSheet.flatten(scroller?.props.contentContainerStyle)?.paddingHorizontal).toBe(gutter);
      expect(StyleSheet.flatten(footer?.props.style)?.paddingHorizontal).toBe(gutter);

      let parties: React.ReactElement<NodeProps> | undefined;
      let hero: React.ReactElement<NodeProps> | undefined;
      let rowGroup: React.ReactElement<NodeProps> | undefined;
      let details: React.ReactElement<NodeProps> | undefined;
      visit(scroller, element => {
        const children = React.Children.toArray(element.props.children);
        if (
          element.type === View &&
          children.some(child => React.isValidElement(child) && child.type === ReviewAssetSummary)
        )
          hero = element;
        if (
          element.type === View &&
          children.some(child => React.isValidElement<NodeProps>(child) && child.props.label === 'review.network')
        )
          rowGroup = element;
        if (element.type === View && children.some(child =>
          React.isValidElement(child) && child.props === sourceCard.props,
        )) parties = element;
        if (element.type === ReviewDetails) details = element;
      });
      expect(hero).toBeDefined();
      expect(StyleSheet.flatten(hero?.props.style)?.paddingHorizontal).toBeUndefined();
      expect(React.Children.toArray(parties?.props.children)).toEqual([
        expect.objectContaining({ props: sourceCard.props }),
        expect.objectContaining({ props: recipientCard.props }),
      ]);
      expect(StyleSheet.flatten(rowGroup?.props.style)).toMatchObject({
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: defaultTheme.spacing.md,
      });
      expect(details?.props.appearance).toBe('card');
      expect(React.Children.toArray(details?.props.children)).toContainEqual(
        expect.objectContaining({ props: expect.objectContaining({ label: 'send.review.operation' }) }),
      );
    },
  );
});

it('shows the source and issued asset identity in full when their 4+4 abbreviations match', () => {
  const source = 'GABC' + 'A'.repeat(48) + 'CDEF';
  const issuer = 'GABC' + 'B'.repeat(48) + 'CDEF';
  const sourceCard = React.createElement(View, { accessibilityLabel: 'fixture:compact-source-card' });
  const root = renderReview({
    review: { ...review, source, asset: { kind: 'credit', code: 'USD', issuer } },
    sourceCard,
  });
  const publicRows: Array<{ label?: string; value?: string; forceFull?: boolean }> = [];
  let heroForcesFull: boolean | undefined;
  let compactSourceShown = false;
  visit(root, node => {
    const props = node.props as typeof node.props & { forceFull?: boolean; forceFullIssuer?: boolean };
    if (node.type === ReviewAssetSummary) heroForcesFull = props.forceFullIssuer;
    if (props.value === source || props.value === review.destination) publicRows.push(props);
    if (props.accessibilityLabel === 'fixture:compact-source-card') compactSourceShown = true;
  });
  expect(heroForcesFull).toBe(true);
  expect(compactSourceShown).toBe(false);
  expect(publicRows).toEqual(expect.arrayContaining([
    expect.objectContaining({ value: source, forceFull: true }),
    expect.objectContaining({ value: review.destination, forceFull: false }),
  ]));
});

it('presents explicit wallet-password input after a typed biometric fallback, not on first render', () => {
  renderReview({ passphraseRequired: false });
  expect(mockAuthorizing).toBe(false);
  renderReview({ passphraseRequired: true });
  expect(mockAuthorizing).toBe(true);
});

it.each([['1', '0.0000001 XLM'], ['100', '0.00001 XLM'], ['10000001', '1.0000001 XLM']])(
  'displays the actual reviewed fee %s in exact XLM without rounding',
  (fee, formatted) => {
    let feeValue: string | undefined;
    visit(renderReview({ review: { ...review, fee } }), element => {
      if (element.props.label === 'send.review.fee') feeValue = element.props.value;
    });
    expect(feeValue).toBe(formatted);
  },
);


it.each([['1.2000000', '1.2', '1.2'], ['1.2000000', '1.20', '1.20'], ['1.2000000', '1.23', '1.2'],
  ['1.0000000', '1', '1'], ['0.0000001', '0.0000001', '0.0000001']])(
  'renders entered precision %s only when it equals the exact envelope amount',
  (exactAmount, enteredAmount, expected) => {
    let amount: unknown;
    visit(renderReview({ review: { ...review, amount: exactAmount }, enteredAmount }), element => {
      if (element.type === ReviewAssetSummary) amount = (element.props as { amount?: string }).amount;
    });
    expect(amount).toBe(expected);
  },
);

it('expands the selected issuer when another selectable issuer shares its compact preview', () => {
  const issuer = 'GABC' + 'A'.repeat(48) + 'CDEF';
  const sibling = 'GABC' + 'B'.repeat(48) + 'CDEF';
  const r = renderReview({
    review: { ...review, asset: { kind: 'credit', code: 'USD', issuer } },
    knownIssuers: [issuer, sibling],
  });
  let summary: unknown;
  visit(r, node => { if (node.type === ReviewAssetSummary) summary = node.props; });
  expect(summary).toMatchObject({ asset: { issuer }, forceFullIssuer: true });
});
