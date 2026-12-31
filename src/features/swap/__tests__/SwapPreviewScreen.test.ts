import { ParticipantCard } from '../../contacts/ParticipantCard';
import type { ContactBook } from '../../contacts/contactBook';
import { ActivityRow } from '../../activity/ActivityScreen';
import { ReviewDetails } from '@ui/components/ReviewDetails/ReviewDetails';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { PassphrasePrompt } from '../../../ui/components/PassphrasePrompt/PassphrasePrompt';
import React from 'react';
import { FlatList, Modal, Text } from 'react-native';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { PreparedPathPaymentReview } from '../../../capabilities/path-payment/types';
import { NativeButton } from '../../../ui/components/NativeButton';
import { SwapResultScreen } from '../SwapResultScreen';
import { SwapAmountInput } from '../SwapAmountInput';
import type { SwapTerminalResult } from '../SwapResultScreen';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null, Screen: () => null }));
jest.mock('../swapSubmissionProductFlow', () => ({
  submitSwapReview: jest.fn(),
  listSwapHistory: jest.fn(() => []),
  reconcileSwapPending: jest.fn(),
}));
jest.mock('../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

const react = jest.requireActual<typeof import('react')>('react');
const stateSlots: Array<{ current: unknown }> = [];
const refSlots: Array<{ current: unknown }> = [];
let stateCursor = 0;
let refCursor = 0;
jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const index = stateCursor++;
  if (!stateSlots[index])
    stateSlots[index] = { current: typeof initial === 'function' ? (initial as () => unknown)() : initial };
  return [
    stateSlots[index].current,
    (value: unknown) => {
      const current = stateSlots[index].current;
      stateSlots[index].current = typeof value === 'function' ? (value as (prev: unknown) => unknown)(current) : value;
    },
  ];
}) as typeof react.useState);
jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  const index = refCursor++;
  if (!refSlots[index]) refSlots[index] = { current: initial };
  return refSlots[index];
}) as typeof react.useRef);
jest.spyOn(react, 'useEffect').mockImplementation((() => undefined) as typeof react.useEffect);
jest.spyOn(react, 'useCallback').mockImplementation(((callback: unknown) => callback) as typeof react.useCallback);

const { SwapPreviewScreen } = require('../SwapPreviewScreen') as typeof import('../SwapPreviewScreen');
const { submitSwapReview, listSwapHistory } = require('../swapSubmissionProductFlow') as jest.Mocked<
  typeof import('../swapSubmissionProductFlow')
>;
const account: AccountRecord = {
  id: 'a',
  address: 'GSOURCE',
  networkId: 'stellar-testnet',
  identityKind: 'classic',
  hidden: false,
  label: 'Main',
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const issued = { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' };
const review = {
  transactionXdrBase64: 'UNSIGNED',
  networkId: account.networkId,
  source: account.address,
  destination: account.address,
  sourceAsset: { kind: 'native' },
  destinationAsset: issued,
  quotedSourceAmount: '5.0000000',
  quotedDestinationAmount: '10.0000000',
  path: [issued],
  quote: { request: { mode: 'strict_send' }, expiresAtUnixMs: 1782000030000 },
  mode: 'strict_send',
  sendAmount: '5.0000000',
  destinationMinimum: '9.9000000',
  slippageBps: 100,
  fee: '100',
  expiresAtUnixSeconds: 1782000180,
} as unknown as PreparedPathPaymentReview;

type NodeProps = Readonly<{
  children?: React.ReactNode;
  value?: string;
  label?: string;
  onPress?: () => void;
  onConfirm?: () => Promise<void>;
  onBack?: () => void;
  title?: string;
  secureTextEntry?: boolean;
  disabled?: boolean;
  result?: SwapTerminalResult;
  onChangeAmount?: (value: string) => void;
}>;
function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, item => visit(item, callback));
}
function render(overrides: Partial<React.ComponentProps<typeof SwapPreviewScreen>> = {}) {
  stateCursor = 0;
  refCursor = 0;
  return SwapPreviewScreen({
    account,
    active: true,
    foreground: true,
    selectedAccountId: account.id,
    dependencies: {} as never,
    execution: {} as never,
    captureSession: () => () => true,
    onDone: jest.fn(),
    copyPublicText: jest.fn(async () => undefined),
    openExternalUrl: jest.fn(async () => undefined),
    ...overrides,
  });
}
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(1782000000000);
  stateSlots.length = 0;
  refSlots.length = 0;
  submitSwapReview.mockReset();
  listSwapHistory.mockReset().mockReturnValue([]);
});

describe('Swap Preview user-visible scope', () => {
  it('shows a compact exact wallet in self-swap review only when the account and network match', () => {
    render();
    const source = 'GABC' + 'A'.repeat(48) + 'WXYZ';
    const issuer = 'GABC' + 'B'.repeat(48) + 'WXYZ';
    const exact = { ...account, address: source };
    stateSlots[8].current = {
      kind: 'review', review: { ...review, source, destination: source, destinationAsset: { ...issued, issuer } },
    };
    const book = { network: { id: exact.networkId } } as ContactBook;
    const cards: NodeProps[] = [];
    visit(render({ account: exact, contacts: book }), node => {
      if (node.type === ParticipantCard) cards.push(node.props);
    });
    expect(cards).toEqual([expect.objectContaining({
      accounts: [exact], address: source, label: 'swap.preview.account', compact: true,
      inline: true, detailPlacement: 'primary', externalLabel: true, details: 'review',
      editable: false, forceFullAddress: true,
    })]);
    for (const contacts of [undefined, { network: { id: 'other' } } as ContactBook]) {
      visit(render({ account: exact, contacts }), node => expect(node.type).not.toBe(ParticipantCard));
    }
  });

  it('offers a quote action before transaction review', () => {
    render();
    stateSlots[0].current = [{ kind: 'native' }, issued];
    stateSlots[1].current = false;
    stateSlots[6].current = '5';
    const root = render();
    const buttons: string[] = [];
    visit(root, node => {
      if (node.type === NativeButton) buttons.push(node.props.label ?? '');
    });
    expect(buttons).not.toContain('swap.preview.getQuotes');
    expect(buttons).toContain('swap.preview.review');
  });

  it('shows exact reviewed XDR with explicit Continue and no direct-send button', () => {
    render();
    stateSlots[0].current = [{ kind: 'native' }, issued];
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review: { ...review, path: [] } };
    const root = render();
    const buttons: string[] = [];
    const texts: unknown[] = [];
    const accountRows: Array<{ label?: string; value?: string; publicIdentity?: boolean }> = [];
    let details: React.ComponentProps<typeof ReviewDetails> | undefined;
    const values: string[] = [];
    const slides: string[] = [];
    visit(root, node => {
      if (node.type === NativeButton) buttons.push(node.props.label ?? '');
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm')
        slides.push(node.props.label ?? '');
      if (node.type === Text) texts.push(node.props.children);
      if (node.props.label === 'swap.preview.account') accountRows.push(node.props);
      if (node.type === ReviewDetails) details = node.props as React.ComponentProps<typeof ReviewDetails>;
      if (typeof node.props.value === 'string') values.push(node.props.value);
    });
    expect(slides).toEqual(['swap.preview.confirm']);
    expect(buttons).not.toContain('swap.preview.done');
    expect(buttons).not.toContain('swap.preview.review');
    expect(buttons).not.toContain('swap.preview.getQuotes');
    expect(texts).not.toContain('swap.execution.authorizationNotice');
    expect(details?.appearance).toBe('card');
    expect(details?.alwaysOpen).toBeFalsy();
    expect(accountRows).toHaveLength(1);
    expect(accountRows[0]).toMatchObject({ value: account.address });
    expect(accountRows[0].publicIdentity).toBeUndefined();
    expect(values).toContain('XLM → USD · GISSUER');
    expect(values).toContain('9.9 USD');
    expect(values).toContain('0.00001 XLM');
  });

  it('returns from Review to the same Swap draft without leaving or signing', () => {
    const onDone = jest.fn();
    render({ onDone });
    stateSlots[0].current = [{ kind: 'native' }, issued];
    stateSlots[1].current = false;
    stateSlots[6].current = '5.25';
    stateSlots[8].current = { kind: 'review', review };
    let reviewBack: (() => void) | undefined;
    let staleContinue: (() => void) | undefined;
    visit(render({ onDone }), node => {
      if (node.type === CenteredPageHeader && node.props.title === 'swap.preview.exactReview')
        reviewBack = node.props.onBack;
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm')
        staleContinue = node.props.onPress;
    });
    expect(reviewBack).toBeDefined();
    expect(staleContinue).toBeDefined();
    reviewBack?.();
    staleContinue?.();

    expect(onDone).not.toHaveBeenCalled();
    expect(stateSlots[6].current).toBe('5.25');
    expect(stateSlots[8].current).toEqual({ kind: 'form' });
    const titles: string[] = [];
    visit(render({ onDone }), node => {
      if (node.type === CenteredPageHeader) titles.push(node.props.title ?? '');
      if (node.type === PassphrasePrompt) expect(node.props).toMatchObject({ visible: false });
    });
    expect(titles).toEqual(['swap.preview.title']);
    expect(submitSwapReview).not.toHaveBeenCalled();
  });

  it.each(['live', 'quote expired', 'transaction expired'] as const)(
    'handles fingerprint cancellation without falling back to password: %s',
    async outcome => {
      const onDone = jest.fn();
      render({ onDone });
      stateSlots[1].current = false;
      stateSlots[6].current = '5.25';
      stateSlots[8].current = { kind: 'review', review };
      stateSlots[11].current = false; // This review offers native biometric authorization.
      submitSwapReview.mockImplementationOnce(async () => {
        if (outcome === 'quote expired') jest.mocked(Date.now).mockReturnValue(review.quote.expiresAtUnixMs);
        if (outcome === 'transaction expired') jest.mocked(Date.now).mockReturnValue(review.expiresAtUnixSeconds * 1000);
        throw Object.assign(new Error('user-cancel'), { code: 'user-cancel' });
      });
      const continueReview = () => {
        let press: (() => void) | undefined;
        visit(render({ onDone }), node => {
          if (node.type === NativeButton && node.props.label === 'swap.preview.confirm') press = node.props.onPress;
          if (node.type === PassphrasePrompt) expect(node.props).toMatchObject({ visible: false });
        });
        expect(press).toBeDefined();
        return press?.();
      };
      continueReview();
      await Promise.resolve();
      expect(submitSwapReview).toHaveBeenCalledTimes(1);
      expect(onDone).not.toHaveBeenCalled();
      expect(stateSlots[6].current).toBe('5.25');

      if (outcome === 'live') {
        expect(stateSlots[8].current).toEqual({ kind: 'review', review });
        submitSwapReview.mockRejectedValueOnce(Object.assign(new Error('user-cancel'), { code: 'user-cancel' }));
        continueReview();
        await Promise.resolve();
        expect(submitSwapReview).toHaveBeenCalledTimes(2);
        expect(submitSwapReview.mock.calls[1][2]).toBe(review);
      } else {
        expect(stateSlots[8].current).toEqual({ kind: 'form' });
        expect(stateSlots[9].current).toBe(outcome === 'quote expired'
          ? 'swap.error.expired' : 'swap.error.expiredTransaction');
      }
    },
  );

  it('opens the password prompt after Continue without signing', () => {
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    let slide: React.ReactElement<NodeProps> | undefined;
    let prompt: React.ReactElement<Parameters<typeof PassphrasePrompt>[0]> | undefined;
    visit(render(), node => {
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm') slide = node;
      if (node.type === PassphrasePrompt) prompt = node as unknown as typeof prompt;
    });
    expect(prompt?.props.visible).toBe(false);
    slide?.props.onPress?.();
    visit(render(), node => {
      if (node.type === PassphrasePrompt) prompt = node as unknown as typeof prompt;
    });
    expect(prompt?.props.visible).toBe(true);
    expect(submitSwapReview).not.toHaveBeenCalled();
    prompt?.props.onCancel();
    visit(render(), node => {
      if (node.type === PassphrasePrompt) prompt = node as unknown as typeof prompt;
    });
    expect(prompt?.props.visible).toBe(false);
  });

  it('shows uncertain transaction hash without offering a second submit after broadcast uncertainty', () => {
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = {
      kind: 'result',
      result: {
        status: 'uncertain',
        transactionHash: 'hash-unknown',
        reason: 'pending-reconciliation',
      },
    };
    const root = render();
    const texts: unknown[] = [];
    const slides: string[] = [];
    const values: string[] = [];
    visit(root, node => {
      if (node.type === Text) texts.push(node.props.children);
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm')
        slides.push(node.props.label ?? '');
      if (typeof node.props.value === 'string') values.push(node.props.value);
    });
    let result: SwapTerminalResult | undefined;
    visit(root, node => {
      if (node.type === SwapResultScreen) result = node.props.result;
    });
    expect(result).toMatchObject({ status: 'uncertain', transactionHash: 'hash-unknown' });
    expect(slides).toEqual([]);
  });

  it('blocks Continue while a prior same-account Swap is unresolved', () => {
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    stateSlots[14].current = [
      {
        id: 'stellar-testnet:hash-pending',
        accountId: account.id,
        networkId: account.networkId,
        sourceAddress: account.address,
        transactionHash: 'hash-pending',
        intentKind: 'path-payment',
        intentKey: 'swap:1',
        state: 'uncertain',
        updatedAt: new Date(0),
        createdAt: new Date(0),
      },
    ];
    const root = render();
    let slide: React.ReactElement<NodeProps> | undefined;
    const labels: string[] = [];
    visit(root, node => {
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm') slide = node;
      if (node.type === NativeButton) labels.push(node.props.label ?? '');
    });
    expect(slide?.props.disabled).toBe(true);
    expect(labels).toContain('swap.history.title');
    expect(labels).not.toContain('swap.history.check');
  });

  it('opens persisted terminal status from the top-right button without placing it on the form', () => {
    render();
    stateSlots[1].current = false;
    stateSlots[14].current = [
      {
        id: 'stellar-testnet:hash-confirmed',
        accountId: account.id,
        networkId: account.networkId,
        sourceAddress: account.address,
        transactionHash: 'hash-confirmed',
        intentKind: 'path-payment',
        intentKey: 'swap:2',
        state: 'confirmed',
        updatedAt: new Date(0),
        createdAt: new Date(0),
        ledger: 74,
      },
    ];
    const root = render();
    let action: React.ComponentProps<typeof CenteredPageHeader>['action'];
    let rowVisibleOnForm = false;
    visit(root, node => {
      if (React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(node) && node.type === CenteredPageHeader)
        action = node.props.actions?.[0];
      if (node.type === Text && node.props.children === 'hash-confirmed') rowVisibleOnForm = true;
    });
    expect(rowVisibleOnForm).toBe(false);
    expect(action?.label).toBe('swap.history.title');
    action?.onPress();
    let modal: React.ComponentProps<typeof Modal> | undefined;
    let list: React.ComponentProps<typeof FlatList<import('@capabilities/history/types').HistoryEntry>> | undefined;
    visit(render(), node => {
      if (React.isValidElement<React.ComponentProps<typeof Modal>>(node) && node.type === Modal) modal = node.props;
      if (React.isValidElement<React.ComponentProps<typeof FlatList<import('@capabilities/history/types').HistoryEntry>>>(node) && node.type === FlatList) list = node.props;
    });
    expect(modal).toMatchObject({ visible: true, presentationStyle: 'fullScreen' });
    const currentList = list;
    const item = currentList?.data?.[0];
    if (!item || !currentList.renderItem) throw Error('missing Activity history item');
    const element = currentList.renderItem({ item, index: 0, separators: { highlight() {}, unhighlight() {}, updateProps() {} } });
    visit(element, node => {
      if (React.isValidElement<React.ComponentProps<typeof ActivityRow>>(node) && node.type === ActivityRow)
        expect(node.props.localSwap?.state).toBe('confirmed');
      expect(node.props.children).not.toBe('hash-confirmed');
    });
    modal?.onRequestClose?.({} as never);
    visit(render(), node => expect(node.type).not.toBe(Modal));
    expect(submitSwapReview).not.toHaveBeenCalled();
  });
  it('calls reviewed D1 once even if the authorization slide callback fires twice rapidly', async () => {
    submitSwapReview.mockResolvedValue({ status: 'submitted', authorization: 'passphrase', hash: 'sent-hash' });
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    refSlots[4].current = { consume: jest.fn().mockReturnValueOnce('password'), clear: jest.fn() };
    stateSlots[12].current = true;
    const root = render();
    let slide: React.ReactElement<NodeProps> | undefined;
    visit(root, node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    const first = slide?.props.onConfirm?.();
    const second = slide?.props.onConfirm?.();
    await Promise.all([first, second]);
    expect(submitSwapReview).toHaveBeenCalledTimes(1);
    expect(submitSwapReview).toHaveBeenCalledWith(expect.anything(), account, review, expect.any(Function), 'password');
    expect(stateSlots[8].current).toMatchObject({
      kind: 'result',
      result: { status: 'submitted', hash: 'sent-hash' },
    });
  });

  it('renders the original unknown hash instead of a retryable review after a broadcast result', async () => {
    submitSwapReview.mockResolvedValueOnce({
      status: 'uncertain',
      transactionHash: 'HASH_FROM_ORIGINAL_BROADCAST',
    });
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    refSlots[4].current = { consume: jest.fn().mockReturnValueOnce('password'), clear: jest.fn() };
    stateSlots[12].current = true;
    let slide: React.ReactElement<NodeProps> | undefined;
    visit(render(), node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    await slide?.props.onConfirm?.();
    expect(stateSlots[8].current).toMatchObject({
      kind: 'result',
      result: { status: 'uncertain', transactionHash: 'HASH_FROM_ORIGINAL_BROADCAST' },
    });
    const values: string[] = [];
    const slides: string[] = [];
    visit(render(), node => {
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm')
        slides.push(node.props.label ?? '');
      if (typeof node.props.value === 'string') values.push(node.props.value);
    });
    const results: SwapTerminalResult[] = [];
    visit(render(), node => {
      if (node.type === SwapResultScreen && node.props.result) results.push(node.props.result);
    });
    expect(results).toContainEqual({ status: 'uncertain', transactionHash: 'HASH_FROM_ORIGINAL_BROADCAST' });
    expect(slides).toEqual([]);
    expect(submitSwapReview).toHaveBeenCalledTimes(1);
  });

  it('still offers original-hash check-only recovery if the post-broadcast Realm read fails', async () => {
    submitSwapReview.mockResolvedValueOnce({ status: 'uncertain', transactionHash: 'ORIGINAL_HASH' });
    listSwapHistory.mockImplementationOnce(() => {
      throw new Error('realm-read-failed');
    });
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    refSlots[4].current = { consume: jest.fn().mockReturnValueOnce('password'), clear: jest.fn() };
    stateSlots[12].current = true;
    let slide: React.ReactElement<NodeProps> | undefined;
    visit(render(), node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    await slide?.props.onConfirm?.();
    const buttons: string[] = [];
    const slides: string[] = [];
    visit(render(), node => {
      if (node.type === NativeButton) buttons.push(node.props.label ?? '');
      if (node.type === NativeButton && node.props.label === 'swap.preview.confirm')
        slides.push(node.props.label ?? '');
    });
    expect(stateSlots[8].current).toMatchObject({
      kind: 'result',
      result: { status: 'uncertain', transactionHash: 'ORIGINAL_HASH' },
    });
    expect(slides).toEqual([]);
    expect(buttons).toContain('swap.history.check');
  });

  it('keeps the same reviewed transaction across passphrase re-entry and a second explicit authorization', async () => {
    submitSwapReview
      .mockResolvedValueOnce({ status: 'passphrase-required' })
      .mockResolvedValueOnce({ status: 'submitted', authorization: 'passphrase', hash: 'signed-hash' });
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    refSlots[4].current = { consume: jest.fn().mockReturnValueOnce('password'), clear: jest.fn() };
    stateSlots[12].current = true;
    let slide: React.ReactElement<NodeProps> | undefined;
    visit(render(), node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    await slide?.props.onConfirm?.();
    expect(stateSlots[11].current).toBe(true);
    const consume = jest.fn(() => 'password');
    const clear = jest.fn();
    refSlots[4].current = { consume, clear };
    stateSlots[12].current = true;
    visit(render(), node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    expect(slide?.props).toMatchObject({ visible: true, confirmLabel: 'passphrase.prompt.sign' });
    await slide?.props.onConfirm?.();
    expect(submitSwapReview).toHaveBeenCalledTimes(2);
    expect(submitSwapReview).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      account,
      review,
      expect.any(Function),
      'password',
    );
    expect(submitSwapReview).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      account,
      review,
      expect.any(Function),
      'password',
    );
    expect(consume).toHaveBeenCalledTimes(1);
    expect(stateSlots[12].current).toBe(false);
    expect(stateSlots.map(slot => slot.current)).not.toContain('password');
    expect(stateSlots[8].current).toMatchObject({ kind: 'result', result: { status: 'submitted' } });
  });

  it('never mislabels an accepted broadcast as a submission error when local history reading fails', async () => {
    submitSwapReview.mockResolvedValue({ status: 'submitted', authorization: 'passphrase', hash: 'confirmed-hash' });
    listSwapHistory.mockImplementationOnce(() => {
      throw new Error('realm-read-unavailable');
    });
    render();
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    refSlots[4].current = { consume: jest.fn().mockReturnValueOnce('password'), clear: jest.fn() };
    stateSlots[12].current = true;
    let slide: React.ReactElement<NodeProps> | undefined;
    visit(render(), node => {
      if (node.type === PassphrasePrompt) slide = node;
    });
    await slide?.props.onConfirm?.();
    expect(stateSlots[8].current).toMatchObject({
      kind: 'result',
      result: { status: 'submitted', hash: 'confirmed-hash' },
    });
    expect(stateSlots[9].current).toBeUndefined();
    expect(stateSlots[15].current).toBe('swap.error.historyUnavailable');
  });

  it('clears the transient input on Back/Cancel instead of preserving a React password snapshot', () => {
    const onDone = jest.fn();
    const clear = jest.fn();
    render({ onDone });
    refSlots[4].current = { clear, consume: jest.fn() };
    stateSlots[1].current = false;
    stateSlots[8].current = { kind: 'review', review };
    let back: React.ReactElement<React.ComponentProps<typeof CenteredPageHeader>> | undefined;
    visit(render({ onDone }), node => {
      if (
        React.isValidElement<React.ComponentProps<typeof CenteredPageHeader>>(node) &&
        node.type === CenteredPageHeader
      )
        back ??= node;
    });
    expect(back?.props.backLabel).toBe('common.back');
    back?.props.onBack?.();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(stateSlots[12].current).toBe(false);
  });

  it('does not show form or review actions when the external selected account differs', () => {
    const root = render({ selectedAccountId: 'other' });
    const buttons: string[] = [];
    visit(root, node => {
      if (node.type === NativeButton) buttons.push(node.props.label ?? '');
      if (node.type === CenteredPageHeader) {
        const props = node.props as React.ComponentProps<typeof CenteredPageHeader>;
        if (props.onBack) buttons.push(props.backLabel);
      }
    });
    expect(buttons).toEqual(['common.back']);
  });
});

it('blocks invalid amounts in the current form and preserves quote-only entry', () => {
  render();
  stateSlots[0].current = [{ kind: 'native' }, issued];
  stateSlots[1].current = false;
  stateSlots[6].current = '-5';
  let input: React.ReactElement<NodeProps> | undefined;
  let quote: React.ReactElement<NodeProps> | undefined;
  const inspect = () =>
    visit(render(), node => {
      if (node.type === SwapAmountInput) input = node;
      if (node.type === NativeButton && node.props.label === 'swap.preview.review') quote = node;
    });
  inspect();
  expect(quote?.props.disabled).toBe(true);
  input?.props.onChangeAmount?.('5.0000000');
  inspect();
  expect(quote?.props.disabled).toBe(true);
  expect(stateSlots[8].current).toEqual({ kind: 'form' });
});
