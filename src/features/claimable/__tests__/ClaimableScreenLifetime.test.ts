import { ParticipantCard } from '../../contacts/ParticipantCard';
import type { ContactBook } from '../../contacts/contactBook';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { TokenAssetIcon } from '@features/assets/TokenAssetIcon';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { ReviewAssetSummary } from '@features/assets/ReviewAssetSummary';
import { ReviewDetails } from '@ui/components/ReviewDetails/ReviewDetails';
import React from 'react';
import { ActivityIndicator, AppState, type AppStateStatus } from 'react-native';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { ClaimableProduct } from '../../../capabilities/claimable/createClaimableProduct';
import type { ClaimableRecord } from '../../../capabilities/claimable/records';
import { BottomSheet } from '@ui/components/BottomSheet';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { TransactionResult } from '@ui/components/TransactionResult';
import { NativeButton } from '@ui/components/NativeButton';
import type {
  ClaimableReview,
  ClaimableTransactionDependencies,
} from '../../../capabilities/claimable/claimableTransaction';
import { prepareClaimableReview, readClaimableRecoveryOutcome, submitClaimableReview } from '../../../capabilities/claimable/claimableTransaction';
import { createLocalization as mockCreateLocalization } from '../../../locale/localization';
import { ClaimableScreen } from '../ClaimableScreen';

let mockStateCursor = 0;
let mockRefCursor = 0;
let mockStateValues: unknown[] = [];
let mockRefs: { current: unknown }[] = [];
let mockBlur: (() => void) | undefined;
let mockActiveEffect: (() => void | (() => void)) | undefined;
let mockNativeEffect = false;
let mockEffectIndex = 0;
let mockStateSetters: jest.Mock[] = [];
let mockFlow: { kind: 'review'; review: ClaimableReview } | { kind: 'list' } | { kind: 'result'; result: { status: 'uncertain'; transactionHash: string } };
let mockSelectedId: string | undefined;
let mockRecords: readonly ClaimableRecord[] = [];
let mockTimingLocale = 'en';
let mockTokenMetadataEnabled = true;
const mockReadDomain = jest.fn((_asset: unknown): string | undefined => undefined);

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const index = mockStateCursor++;
    if (!(index in mockStateValues)) {
      mockStateValues[index] = index === 9
        ? mockFlow
        : index === 4
          ? mockSelectedId
          : typeof initial === 'function'
            ? (initial as () => unknown)()
            : initial;
    }
    const setter = mockStateSetters[index] ??= jest.fn((next: unknown) => {
      mockStateValues[index] = typeof next === 'function'
        ? (next as (mockPrevious: unknown) => unknown)(mockStateValues[index])
        : next;
    });
    return [mockStateValues[index], setter];
  },
  useRef: (initial: unknown) => {
    const index = mockRefCursor++;
    return mockRefs[index] ??= { current: initial };
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    if (mockNativeEffect && mockEffectIndex === 0) effect();
    mockEffectIndex += 1;
    mockActiveEffect = effect;
  },
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useFocusEffect: (callback: () => () => void) => {
    mockBlur = callback();
  },
}));
jest.mock('@ui/components', () => ({ Screen: () => null, AppModal: () => null }));
jest.mock('@ui/components/NativeButton', () => ({ NativeButton: () => null }));
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: { readDomain: mockReadDomain },
    snapshot: { enabled: mockTokenMetadataEnabled },
  }),
}));
jest.mock('../../assets/TokenAssetIcon', () => ({ TokenAssetIcon: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string, params?: { time?: string }) => (params?.time ? mockCreateLocalization(mockTimingLocale).t(key, params) : key),
  }),
}));
jest.mock('../../../capabilities/claimable/claimableTransaction', () => ({
  prepareClaimableReview: jest.fn(),
  readClaimableRecoveryOutcome: jest.fn(),
  submitClaimableReview: jest.fn(),
}));

const address = 'G' + 'A'.repeat(55);
const issuer = 'G' + 'B'.repeat(55);
const account: AccountRecord = {
  id: 'wallet-A',
  address,
  networkId: 'stellar-testnet',
  identityKind: 'classic',
  hidden: false,
  label: 'Account A',
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const creditReview: ClaimableReview = {
  id: '00000000' + 'a'.repeat(64),
  asset: { kind: 'credit', code: 'USD', issuer },
  amount: '3.0000000',
  source: address,
  sponsor: address,
  risk: 'SUSPECT',
  predicate: { unconditional: true },
  transactionXdrBase64: 'exact-reviewed-xdr',
  fee: '100',
  networkId: 'stellar-testnet',
};
const cached = () => ({
  stale: false,
  refreshFailed: false,
  snapshot: { networkId: 'stellar-testnet', address, savedAt: Date.now(), records: mockRecords },
});
const product = {
  readCached: cached,
  refresh: jest.fn(async () => cached()),
  userSpam: () => undefined,
} as unknown as ClaimableProduct;
const transaction = {} as ClaimableTransactionDependencies;

const recover = jest.fn(async () => undefined);
function renderReview(isCurrentAccount: () => boolean = () => true, discreet = false, hideBalances?: boolean, canSign = true, contacts?: ContactBook) {
  mockStateCursor = 0;
  mockRefCursor = 0;
  mockEffectIndex = 0;
  const tree = ClaimableScreen({
    account,
    contacts,
    product,
    transaction,
    active: true,
    discreet,
    hideBalances,
    canSign,
    invalidationRevision: 0,
    onRecover: recover,
    isCurrentAccount,
  });
  const elements: React.ReactElement[] = [];
  const visit = (node: React.ReactNode): void => {
    React.Children.forEach(node, child => {
      if (!React.isValidElement(child)) return;
      elements.push(child);
      visit((child.props as { children?: React.ReactNode }).children);
    });
  };
  visit(tree);
  return elements;
}

describe('S11 Claimable final review and captured route lifetime', () => {
  it('uses the compact participant card for the matched wallet in claim review', () => {
    const contacts = { network: { id: account.networkId } } as ContactBook;
    expect(renderReview(undefined, false, undefined, true, contacts).find(node => node.type === ParticipantCard)?.props)
      .toMatchObject({ address, compact: true, details: 'review', editable: false, externalLabel: true });
    const foreign = { network: { id: 'foreign' } } as ContactBook;
    expect(renderReview(undefined, false, undefined, true, foreign).some(node => node.type === ParticipantCard)).toBe(false);
  });

  beforeEach(() => {
    mockTimingLocale = 'en';
    mockTokenMetadataEnabled = true;
    mockReadDomain.mockReset();
    jest.clearAllMocks();
    mockFlow = { kind: 'review', review: creditReview };
    mockSelectedId = undefined;
    mockRecords = [];
    mockBlur = undefined;
    mockActiveEffect = undefined;
    mockNativeEffect = false;
    mockStateSetters = [];
    mockStateValues = [];
    mockRefs = [];
  });

  it('renders and rechecks the original uncertain result without a resubmit', async () => {
    mockFlow = { kind: 'result', result: { status: 'uncertain', transactionHash: 'original' } };
    jest.mocked(readClaimableRecoveryOutcome).mockReturnValueOnce('confirmed');
    const result = () => renderReview().find(node => node.type === TransactionResult)?.props as
      React.ComponentProps<typeof TransactionResult>;
    expect(result()).toMatchObject({ tone: 'unverified', details: [{ value: 'original' }] });
    const check = result().actions[0];
    check.onPress();
    check.onPress();
    await Promise.resolve();
    expect(recover).toHaveBeenCalledTimes(1);
    expect(readClaimableRecoveryOutcome).toHaveBeenCalledWith(transaction, account, 'original');
    expect(result()).toMatchObject({ tone: 'success', actions: [], details: [{ value: 'original' }] });
    expect(submitClaimableReview).not.toHaveBeenCalled();
  });

  it('prepares a safe row directly when balances are visible', () => {
    mockFlow = { kind: 'list' };
    mockRecords = [{ ...creditReview, risk: 'SAFE', claimant: address, riskFlags: [] }] as unknown as ClaimableRecord[];
    const row = renderReview().find(node => node.key === creditReview.id);
    (row?.props as { onPress: () => void }).onPress();
    expect(prepareClaimableReview).toHaveBeenCalledTimes(1);
    expect(submitClaimableReview).not.toHaveBeenCalled();
  });

  it('shows a cold skeleton only until an initial read finishes or fails', async () => {
    mockFlow = { kind: 'list' };
    jest.spyOn(product, 'readCached').mockReturnValueOnce(undefined);
    jest.mocked(product.refresh).mockRejectedValueOnce(new Error('offline'));
    const first = renderReview();
    expect(first.some(node => node.type === ListLoadingPlaceholder)).toBe(true);
    expect(first.some(node => node.type === ActivityIndicator)).toBe(false);
    const cleanup = mockActiveEffect?.();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const failed = renderReview();
    expect(failed.some(node => node.type === ListLoadingPlaceholder)).toBe(false);
    expect(failed.some(node => (node.props as { children?: string }).children === 'claimable.loadError')).toBe(true);
    if (typeof cleanup === 'function') cleanup();
  });

  it('keeps retained rows silent but non-actionable during passive refresh, then signals a real failure', async () => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [{ ...creditReview, claimant: address, riskFlags: [] }] as unknown as ClaimableRecord[];
    jest.mocked(product.refresh).mockRejectedValueOnce(new Error('offline'));
    const first = renderReview();
    const claim = (tree: ReturnType<typeof renderReview>) => tree.find(node =>
      node.type === NativeButton && (node.props as { label?: string }).label === 'claimable.claim')?.props as
      React.ComponentProps<typeof NativeButton>;
    expect(claim(first).disabled).toBe(false);
    const cleanup = mockActiveEffect?.();
    const during = renderReview();
    expect(during.some(node => node.type === ActivityIndicator)).toBe(false);
    expect(during.some(node => (node.props as { children?: string }).children === 'claimable.stale')).toBe(false);
    // Focus resets the selected detail; reopening a retained row cannot start a claim.
    const row = during.find(node => node.key === creditReview.id);
    (row?.props as { onPress: () => void }).onPress();
    expect(claim(renderReview()).disabled).toBe(true);
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const failed = renderReview();
    expect(claim(failed).disabled).toBe(true);
    expect(failed.some(node => (node.props as { children?: string }).children === 'claimable.stale')).toBe(true);
    if (typeof cleanup === 'function') cleanup();
  });

  it('leaves shape to the token icon in both the claimable row and its detail', () => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [{ ...creditReview, claimant: address, riskFlags: [] }] as unknown as ClaimableRecord[];
    const frames = renderReview().flatMap(node => {
      const { children, style } = node.props as { children?: React.ReactNode; style?: unknown };
      return React.isValidElement<React.ComponentProps<typeof TokenAssetIcon>>(children) && children.type === TokenAssetIcon
        ? [{ size: children.props.size, style }]
        : [];
    });
    expect(frames).toEqual(expect.arrayContaining([
      { size: 36, style: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' } },
      { size: 52, style: { width: 52, height: 52 } },
    ]));
  });

  it('clears retired submission controls on a new foreground/focus activation', () => {
    renderReview();
    // A newly activated route with a reset load epoch must not keep a
    // suspended review, stale passphrase prompt or disabled submit slide.
    const cleanup = mockActiveEffect?.();
    expect(mockStateSetters[11]).toHaveBeenCalledWith(false);
    expect(mockStateSetters[12]).toHaveBeenCalledWith(false);
    expect(mockStateSetters[13]).toHaveBeenCalledWith(undefined);
    const flowUpdater = mockStateSetters[9].mock.calls[0][0] as (previous: {
      kind: string;
      review?: ClaimableReview;
    }) => { kind: string };
    expect(flowUpdater({ kind: 'review', review: creditReview })).toEqual({ kind: 'list' });
    expect(flowUpdater({ kind: 'result' })).toEqual({ kind: 'result' });
    if (typeof cleanup === 'function') cleanup();
  });

  it('embeds a risk-banded list within Home rather than creating a second navigation page', () => {
    mockFlow = { kind: 'list' };
    mockRecords = [
      {
        id: creditReview.id,
        asset: creditReview.asset,
        amount: creditReview.amount,
        sponsor: address,
        claimant: address,
        predicate: { unconditional: true },
        risk: 'SUSPECT',
        riskFlags: ['untrusted-credit-asset'],
      },
    ];
    const elements = renderReview(() => true);
    expect(
      elements.some(element =>
        (element.props as { accessibilityLabel?: string }).accessibilityLabel?.startsWith('USD 3 '),
      ),
    ).toBe(true);
    expect(
      elements.some(
        element =>
          (element.props as { accessibilityState?: { expanded?: boolean } }).accessibilityState?.expanded === true,
      ),
    ).toBe(true);
    expect(elements.some(element => element.type === BottomSheet)).toBe(false);
  });

  it('uses cached issuer domains in the list and details without replacing the exact issuer', () => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockReadDomain.mockReturnValue('issuer.example');
    mockRecords = [{
      id: creditReview.id,
      asset: creditReview.asset,
      amount: creditReview.amount,
      sponsor: address,
      claimant: address,
      predicate: { unconditional: true },
      risk: 'SUSPECT',
      riskFlags: [],
    }];
    const read = () => renderReview().map(node => node.props as { children?: React.ReactNode; accessibilityLabel?: string });
    const shown = read();
    expect(shown.filter(node => node.children === 'issuer.example')).toHaveLength(2);
    expect(shown.some(node => node.children === 'issuer.example' && node.accessibilityLabel === issuer)).toBe(true);
    expect(shown.some(node => node.accessibilityLabel?.startsWith('USD 3 ') && node.accessibilityLabel.endsWith(issuer))).toBe(true);
    mockReadDomain.mockClear();
    mockTokenMetadataEnabled = false;
    expect(read().some(node => node.children === 'issuer.example')).toBe(false);
    expect(mockReadDomain).not.toHaveBeenCalled();
  });

  it('explains why Claim is disabled when the account cannot sign', () => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [{
      id: creditReview.id,
      asset: creditReview.asset,
      amount: creditReview.amount,
      sponsor: address,
      claimant: address,
      predicate: { unconditional: true },
      risk: 'SAFE',
      riskFlags: [],
    }];
    const elements = renderReview(() => true, false, false, false);
    const claim = elements.find(node => node.type === NativeButton &&
      (node.props as { label?: string }).label === 'claimable.claim');
    expect(claim?.props).toMatchObject({ disabled: true });
    expect(elements.some(node => (node.props as { children?: React.ReactNode }).children === 'claimable.readOnly')).toBe(false);
  });

  it('does not render or announce claimable amounts or issuer addresses in discreet Home lists', () => {
    mockFlow = { kind: 'list' };
    mockRecords = [
      {
        id: creditReview.id,
        asset: creditReview.asset,
        amount: creditReview.amount,
        sponsor: address,
        claimant: address,
        predicate: { unconditional: true },
        risk: 'SUSPECT',
        riskFlags: ['untrusted-credit-asset'],
      },
    ];
    const props = renderReview(() => true, true).map(node => node.props as {
      children?: React.ReactNode;
      accessibilityLabel?: string;
    });
    expect(props.some(node => node.accessibilityLabel?.startsWith('USD home.privacy.balanceHidden'))).toBe(true);
    expect(props.some(node => node.children === '••••')).toBe(true);
    expect(props.some(node => node.accessibilityLabel?.includes(issuer))).toBe(false);
    expect(mockReadDomain).not.toHaveBeenCalled();
    expect(props.some(node => node.accessibilityLabel?.includes(creditReview.amount))).toBe(false);
    expect(props.some(node => typeof node.children === 'string' && node.children.startsWith(issuer.slice(0, 4)))).toBe(false);
    const shown = renderReview(() => true, true, false).map(node => node.props as {
      children?: React.ReactNode;
      accessibilityLabel?: string;
    });
    expect(shown.some(node => node.accessibilityLabel?.startsWith('USD 3 '))).toBe(true);
    expect(shown.some(node => typeof node.children === 'string' && node.children.startsWith(issuer.slice(0, 4)))).toBe(false);
  });

  it('opens shared content details and keeps Claim disabled when the displayed account has an unknown predicate', () => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [
      {
        id: creditReview.id,
        asset: creditReview.asset,
        amount: creditReview.amount,
        sponsor: address,
        claimant: address,
        predicate: { rel_before: '500' },
        risk: 'SUSPECT',
        riskFlags: ['untrusted-credit-asset'],
      },
    ];
    const elements = renderReview(() => true);
    const dialog = elements.find(element => element.type === BottomSheet);
    expect(dialog).toBeDefined();
    expect((dialog!.props as { visible?: boolean; presentation?: string }).visible).toBe(true);
    expect(dialog!.props).toMatchObject({ title: 'claimable.details', variant: 'content' });
    expect(
      elements.some(
        element =>
          (element.props as { label?: string; disabled?: boolean }).label === 'claimable.claim' &&
          (element.props as { disabled?: boolean }).disabled === true,
      ),
    ).toBe(true);
  });

  const timingScenarios = [
    {
      predicate: { abs_before: '1893456005' },
      claimDisabled: false,
      labels: ['Claim deadline: ', '领取截止：', '領取截止：'],
    },
    {
      predicate: { abs_before: '2030-01-01T00:00:05Z', abs_before_epoch: '1893456005' },
      claimDisabled: true,
      labels: ['Claim deadline: ', '领取截止：', '領取截止：'],
    },
    {
      predicate: { not: { absBefore: '2030-01-01T00:00:05Z', absBeforeEpoch: '1893456005' } },
      claimDisabled: true,
      labels: ['Claim window starts: ', '领取起始：', '領取起始：'],
    },
    {
      predicate: { and: [{ not: { abs_before: '1893456005' } }, { abs_before: '1893456015' }] },
      claimDisabled: true,
      labels: ['Expected to be available at ', '预计可领取时间：', '預計可領取時間：'],
    },
  ];
  it.each(timingScenarios.flatMap(({ predicate, labels, claimDisabled }) =>
    ['en', 'zh', 'zh-TW'].map((locale, index) => ({ locale, predicate, label: labels[index], claimDisabled })),
  ))('shows the localized UTC timing in the $locale row and detail without changing eligibility for $predicate', ({
    locale, predicate, label, claimDisabled,
  }) => {
    mockTimingLocale = locale;
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [
      {
        id: creditReview.id,
        asset: creditReview.asset,
        amount: creditReview.amount,
        sponsor: address,
        claimant: address,
        predicate,
        risk: 'SUSPECT',
        riskFlags: [],
      },
    ];
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_893_455_000_000);
    try {
      const elements = renderReview();
      const timing = label + '2030-01-01 00:00:05 UTC';
      expect(
        elements.some(node => (node.props as { accessibilityLabel?: string }).accessibilityLabel?.includes(timing)),
      ).toBe(true);
      expect(elements.filter(node => (node.props as { children?: React.ReactNode }).children === timing)).toHaveLength(2);
      const claim = elements.find(node => node.type === NativeButton &&
        (node.props as { label: string }).label === 'claimable.claim');
      expect((claim?.props as { disabled?: boolean }).disabled).toBe(claimDisabled);
    } finally {
      now.mockRestore();
    }
  });

  it.each([
    { rel_before: '500' },
    { and: [{ unconditional: true }, { abs_before: '1893456005' }] },
    { abs_before: '2030-01-01T00:00:05Z', abs_before_epoch: '1893456006' },
  ])('does not infer timing from a modification timestamp, composition, or disagreeing fields', predicate => {
    mockFlow = { kind: 'list' };
    mockSelectedId = creditReview.id;
    mockRecords = [{
      id: creditReview.id,
      asset: creditReview.asset,
      amount: creditReview.amount,
      sponsor: address,
      claimant: address,
      predicate,
      ledgerTime: '2026-12-03T12:34:56Z',
      risk: 'SUSPECT',
      riskFlags: [],
    }];
    const rendered = renderReview().map(node => node.props as {
      accessibilityLabel?: string;
      children?: React.ReactNode;
    });
    expect(rendered.some(({ accessibilityLabel, children }) =>
      [accessibilityLabel, children].some(value => typeof value === 'string' && value.includes(' UTC')),
    )).toBe(false);
  });

  it('passes the exact credit identity and amount to the compact asset summary', () => {
    const elements = renderReview();
    const summary = elements.find(element => element.type === ReviewAssetSummary);
    expect(summary?.props).toMatchObject({ asset: creditReview.asset, amount: '3' });
    expect(elements.find(element => element.type === ReviewDetails)).toBeDefined();
  });

  it('does not invent an issuer for native XLM', () => {
    mockFlow = { kind: 'review', review: { ...creditReview, asset: { kind: 'native', code: 'XLM' } } };
    const summary = renderReview().find(element => element.type === ReviewAssetSummary);
    expect(summary?.props).toMatchObject({ asset: { kind: 'native', code: 'XLM' } });
    expect((summary?.props as React.ComponentProps<typeof ReviewAssetSummary>).asset).not.toHaveProperty('issuer');
  });

  it('shows only Continue on review and clears a cancelled prompt before a retry', () => {
    const elements = renderReview();
    const next = elements.find(element => element.type === NativeButton && (element.props as { label?: string }).label === 'claimable.claim')!;
    const hidden = elements.find(element => element.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>;
    expect(hidden.visible).toBe(false);
    expect((next.props as { disabled?: boolean }).disabled).toBe(false);
    (next.props as { onPress(): void }).onPress();
    const first = renderReview().find(element => element.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>;
    expect(first.visible).toBe(true);
    const clear = jest.fn();
    first.inputRef.current = { clear, consume: jest.fn(() => 'test passphrase') };
    first.onPresenceChange(true);
    first.onCancel();
    expect(clear).toHaveBeenCalled();
    expect(submitClaimableReview).not.toHaveBeenCalled();
    expect((renderReview().find(element => element.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>).visible).toBe(false);
    first.onConfirm();
    expect(submitClaimableReview).not.toHaveBeenCalled();
  });

  it('retires the open prompt on a native inactive event before a rerender', () => {
    let onAppState!: (state: AppStateStatus) => void;
    const listener = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
      onAppState = callback;
      return { remove: jest.fn() };
    });
    // The first effect is the native lifecycle listener, not the later refresh effect.
    mockNativeEffect = true;
    const elements = renderReview();
    const next = elements.find(element => element.type === NativeButton && (element.props as { label?: string }).label === 'claimable.claim')!;
    (next.props as { onPress(): void }).onPress();
    const authorization = renderReview().find(element => element.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>;
    expect(authorization.visible).toBe(true);
    const consume = jest.fn(() => 'test passphrase');
    const clear = jest.fn();
    authorization.inputRef.current = { consume, clear };
    onAppState('inactive');
    onAppState('active');
    authorization.onConfirm();
    expect(clear).toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(submitClaimableReview).not.toHaveBeenCalled();
    listener.mockRestore();
  });

  it('does not resurrect a cancelled review from a late Continue callback', () => {
    const elements = renderReview();
    const header = elements.find(element => element.type === TransactionReviewSheet);
    const slide = elements.find(element => element.type === NativeButton && (element.props as { label?: string }).label === 'claimable.claim');
    expect(header?.props).toMatchObject({ closeLabel: 'common.close' });
    expect(slide).toBeDefined();
    if (!React.isValidElement<React.ComponentProps<typeof TransactionReviewSheet>>(header)) {
      throw new Error('Missing claim review header');
    }
    header.props.onClose();
    (slide!.props as { onPress: () => void }).onPress();
    expect(submitClaimableReview).not.toHaveBeenCalled();
  });

  it('passes a live predicate to Claim even if the account or navigation focus changes after authorization', async () => {
    let selectedAccount = 'wallet-A';
    let complete!: (value: Awaited<ReturnType<typeof submitClaimableReview>>) => void;
    const pending = new Promise<Awaited<ReturnType<typeof submitClaimableReview>>>(resolve => {
      complete = resolve;
    });
    jest.mocked(submitClaimableReview).mockReturnValue(pending);
    const elements = renderReview(() => selectedAccount === 'wallet-A');
    const slide = elements.find(element => element.type === NativeButton && (element.props as { label?: string }).label === 'claimable.claim');
    expect(slide).toBeDefined();
    (slide!.props as { onPress: () => void }).onPress();
    expect(submitClaimableReview).not.toHaveBeenCalled();
    const prompt = renderReview(() => selectedAccount === 'wallet-A').find(element => element.type === PassphrasePrompt);
    const authorization = prompt!.props as React.ComponentProps<typeof PassphrasePrompt>;
    expect(authorization.visible).toBe(true);
    authorization.inputRef.current = { consume: jest.fn(() => 'fresh test passphrase'), clear: jest.fn() };
    authorization.onPresenceChange(true);
    authorization.onConfirm();
    expect(submitClaimableReview).toHaveBeenCalledTimes(1);
    expect(jest.mocked(submitClaimableReview).mock.calls[0][5]).toBe('fresh test passphrase');
    const isCurrent = jest.mocked(submitClaimableReview).mock.calls[0][4];
    expect(isCurrent()).toBe(true);

    selectedAccount = 'wallet-B';
    expect(isCurrent()).toBe(false);
    selectedAccount = 'wallet-A';
    expect(isCurrent()).toBe(true);
    // Blur must permanently invalidate this attempt even after returning
    // to the same account/focused route.
    expect(mockBlur).toBeDefined();
    mockBlur!();
    expect(isCurrent()).toBe(false);

    complete({ status: 'passphrase-required' });
    await Promise.resolve();
  });
});
