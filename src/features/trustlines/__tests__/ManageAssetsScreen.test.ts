import { ParticipantCard } from '../../contacts/ParticipantCard';
import type { ContactBook } from '../../contacts/contactBook';
import { TokenAssetIcon } from '@features/assets/TokenAssetIcon';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { TransactionResult } from '@ui/components/TransactionResult/TransactionResult';
import { NativeButton } from '@ui/components/NativeButton';
import React, { useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, TextInput, type ViewStyle } from 'react-native';

import type { AccountRecord } from '../../../capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { loadBalanceSnapshot } from '../../../capabilities/balance/loadBalanceSnapshot';
import type { TrustlineReview } from '../../../capabilities/trustline/buildTrustlineReview';
import { defaultTheme } from '../../../ui/theme';
import { ManageAssetsScreen } from '../ManageAssetsScreen';
import { createManageAssetsStyles } from '../styles';
import {
  submitTrustlineProductReview,
  type TrustlineProductDependencies,
  type TrustlineSubmissionResult,
} from '../trustlineProductFlow';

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

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useFocusEffect: jest.fn() }));

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useCallback: (callback: unknown) => callback,
    useEffect: jest.fn(),
    useRef: (initial: unknown) => ({ current: initial }),
    useState: jest.fn(),
  };
});

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => {
  const actual = jest.requireActual('../../../locale/localization') as typeof import('../../../locale/localization');
  return {
    useLocalization: () => actual.createLocalization('en'),
  };
});

jest.mock('../../../capabilities/balance/loadBalanceSnapshot', () => ({
  loadBalanceSnapshot: jest.fn(),
}));

jest.mock('../trustlineProductFlow', () => {
  const actual = jest.requireActual('../trustlineProductFlow') as typeof import('../trustlineProductFlow');
  return {
    ...actual,
    submitTrustlineProductReview: jest.fn(),
  };
});

const mockedUseState = useState as unknown as jest.Mock;
const mockedLoadBalanceSnapshot = loadBalanceSnapshot as jest.MockedFunction<typeof loadBalanceSnapshot>;
const mockedSubmitTrustlineProductReview = submitTrustlineProductReview as jest.MockedFunction<
  typeof submitTrustlineProductReview
>;

const now = new Date('2026-09-18T00:00:00.000Z');
const account: AccountRecord = {
  id: 'account-a',
  address: 'GSOURCE',
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Primary',
  sortOrder: 0,
  hidden: false,
  createdAt: now,
  updatedAt: now,
};

const isWatchOnly = jest.fn(() => false);
const dependencies = {
  gateway: {},
  sdk: {},
  repository: { isWatchOnly },
  recovery: {},
  network: {
    id: 'stellar-testnet',
    networkPassphrase: 'Test SDF Network ; September 2015',
  },
} as unknown as TrustlineProductDependencies;

const readyLoadState = {
  kind: 'ready' as const,
  trustlines: [
    {
      asset: { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' },
      balance: '2.5000000',
      limit: '1000.0000000',
    },
  ],
};

const review: TrustlineReview = {
  transactionXdrBase64: 'AAAA',
  networkId: 'stellar-testnet',
  source: 'GSOURCE',
  fee: '100',
  operation: 'set-limit',
  asset: { code: 'USD', issuer: 'GISSUER' },
  limit: '1200.0000000',
  expectedAuthorization: 'full',
  expectedClawbackEnabled: false,
};

type StateOverrides = Readonly<{
  loadState?: unknown;
  flow?: Readonly<{ kind: string; review?: TrustlineReview; result?: TrustlineSubmissionResult }>;
  assetCode?: string;
  assetIssuer?: string;
  limitEditor?: unknown;
  building?: boolean;
  submitting?: boolean;
  passphraseRequired?: boolean;
  appPassphrase?: string;
  error?: string;
}>;

type NodeProps = Readonly<{
  children?: React.ReactNode;
  accessibilityHint?: string;
  hint?: string;
  accessibilityLabel?: string;
  accessibilityLiveRegion?: string;
  accessibilityRole?: string;
  accessibilityState?: Readonly<{ disabled?: boolean }>;
  actionLabel?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  importantForAutofill?: string;
  label?: string;
  loading?: boolean;
  loadingLabel?: string;
  onAction?: () => void;
  onComplete?: () => void;
  onPress?: () => void;
  placeholder?: string;
  spellCheck?: boolean;
  value?: string;
}>;

function renderWithState(overrides: StateOverrides = {}, contacts?: ContactBook) {
  const setters = Array.from({ length: 12 }, () => jest.fn());
  const values = [
    overrides.loadState ?? readyLoadState,
    overrides.flow ? { isCurrent: () => true, ...overrides.flow } : { kind: 'manage' },
    false,
    overrides.limitEditor,
    overrides.building ?? false,
    overrides.submitting ?? false,
    overrides.passphraseRequired ?? false,
    Boolean(overrides.appPassphrase),
    overrides.error,
  ];

  let call = 0;
  mockedUseState.mockImplementation((initial: unknown) => {
    const index = call;
    call += 1;
    return [values[index] === undefined ? initial : values[index], setters[index]];
  });

  return {
    root: ManageAssetsScreen({
      account,
      contacts,
      dependencies,
      balanceDependencies: {} as BalanceProductDependencies,
      catalog: { read: jest.fn() },
      foreground: true,
      selectionRevision: 0,
      captureSession: focus => focus,
      invalidationRevision: 0,
      onDone: jest.fn(),
    }),
    setters,
  };
}

function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

function elementsWithLabel(root: React.ReactNode, label: string): React.ReactElement<NodeProps>[] {
  const matches: React.ReactElement<NodeProps>[] = [];
  visit(root, element => {
    if (element.props.accessibilityLabel === label) matches.push(element);
  });
  return matches;
}

function renderedText(root: React.ReactNode): string[] {
  const values: string[] = [];
  const collect = (node: React.ReactNode): void => {
    if (typeof node === 'string' || typeof node === 'number') {
      values.push(String(node));
      return;
    }
    if (!React.isValidElement<NodeProps>(node)) return;
    React.Children.forEach(node.props.children, collect);
  };
  collect(root);
  return values;
}

describe('ManageAssetsScreen Stage 4 hardening', () => {
  it('shows the exact matched wallet in the trustline review and retains a raw address otherwise', () => {
    const lookup = (networkId: string) => {
      const book = { network: { id: networkId } } as ContactBook;
      const { root } = renderWithState({ flow: { kind: 'review', review } }, book);
      const cards: NodeProps[] = [];
      visit(root, node => {
        if (node.type === ParticipantCard) cards.push(node.props);
      });
      return cards;
    };
    expect(lookup(account.networkId)).toEqual([expect.objectContaining({
      address: review.source, compact: true, details: 'review', editable: false,
    })]);
    expect(lookup('foreign')).toEqual([]);
  });

  beforeEach(() => {
    isWatchOnly.mockReset().mockReturnValue(false);
    mockedUseState.mockReset();
    mockedLoadBalanceSnapshot.mockReset();
    mockedSubmitTrustlineProductReview.mockReset();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('blocks inactive accounts without repeating activation instructions', () => {
    const { root } = renderWithState({ loadState: { kind: 'inactive' } });
    expect(root.props.title).toBe('Account not activated');
    expect(root.props.message).toBeUndefined();
    expect(root.props.actionLabel).toBeUndefined();
    expect(root.props.onAction).toBeUndefined();
  });

  it('exposes a localized retry after load failure and retries the authoritative balance path', async () => {
    mockedLoadBalanceSnapshot.mockRejectedValue(new Error('offline'));
    const { root, setters } = renderWithState({ loadState: { kind: 'error' } });

    expect(root.props.actionLabel).toBe('Retry');
    expect(typeof root.props.onAction).toBe('function');

    root.props.onAction?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(mockedLoadBalanceSnapshot).toHaveBeenCalledWith(
      { gateway: dependencies.gateway, networkId: 'stellar-testnet' },
      account,
    );
    expect(setters[0]).toHaveBeenNthCalledWith(1, { kind: 'loading' });
    expect(setters[0]).toHaveBeenLastCalledWith({ kind: 'error' });
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Unable to load trustlines. Retry is available.',
    );
  });

  it('localizes Add, Set Limit and Remove controls with explicit accessibility contracts', () => {
    const { root } = renderWithState({
      limitEditor: {
        code: 'USD',
        issuer: 'GISSUER',
        currentLimit: '1000.0000000',
        value: '1200.0000000',
      },
    });

    let add: React.ReactElement<NodeProps> | undefined;
    visit(root, element => {
      if (element.type === NativeButton && element.props.label === 'Add asset') add = element;
    });
    const setLimit = elementsWithLabel(root, 'Set limit for USD')[0];
    const remove = elementsWithLabel(root, 'Remove USD trustline')[0];
    const reviewLimit = elementsWithLabel(root, 'Review limit')[0];
    const limitInput = elementsWithLabel(root, 'New USD trustline limit')[0];

    expect(add?.props).toMatchObject({ label: 'Add asset', variant: 'primary', onPress: expect.any(Function) });
    expect(setLimit?.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityState: { disabled: false },
    });
    expect(remove?.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityState: { disabled: false },
    });
    expect(reviewLimit?.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityState: { disabled: false },
    });
    expect(limitInput?.type).toBe(TextInput);
    expect(limitInput?.props.placeholder).toBe('New positive limit');
    expect(limitInput?.props).toHaveProperty('placeholderTextColor', defaultTheme.colors.textSecondary);
  });

  it('keeps balances and limits visible without write controls for read-only accounts', () => {
    isWatchOnly.mockReturnValue(true);
    const { root } = renderWithState({
      limitEditor: { code: 'USD', issuer: 'GISSUER', currentLimit: '1000', value: '1200' },
    });
    const content = renderedText(root).join(' ');
    expect(content).not.toContain('You can view assets and limits.');
    expect(content).toContain('Balance 2.5');
    expect(content).toContain('Limit 1000');
    expect(content).not.toContain('Add asset');
    expect(elementsWithLabel(root, 'Set limit for USD')).toHaveLength(0);
    expect(elementsWithLabel(root, 'Remove USD trustline')).toHaveLength(0);
    expect(elementsWithLabel(root, 'New USD trustline limit')).toHaveLength(0);
  });

  it('shows Continue and a hidden shared password prompt before authorization', () => {
    const { root, setters } = renderWithState({
      flow: { kind: 'review', review },
      passphraseRequired: true,
      appPassphrase: '',
    });
    let prompt: React.ReactElement<React.ComponentProps<typeof PassphrasePrompt>> | undefined;
    let next: React.ReactElement<NodeProps> | undefined;
    let iconFrame: unknown;
    visit(root, element => {
      if (React.isValidElement(element.props.children) && element.props.children.type === TokenAssetIcon) {
        iconFrame = (element.props as { style?: unknown }).style;
      }
      if (element.type === PassphrasePrompt) prompt = element as unknown as typeof prompt;
      if (element.type === NativeButton && element.props.label === 'Set trustline limit') next = element;
    });
    expect(prompt?.props).toMatchObject({
      visible: false,
      hasValue: false,
    });
    expect(iconFrame).toEqual({
      width: 60, height: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 5,
    });
    expect(next?.props).toMatchObject({ label: 'Set trustline limit', loadingLabel: 'Submitting…', disabled: false, loading: false });
    next?.props.onPress?.();
    expect(typeof setters[10].mock.calls[0][0]).toBe('symbol');
    expect(mockedSubmitTrustlineProductReview).not.toHaveBeenCalled();
  });

  it('localizes the authorization value and Native System Auth reason', async () => {
    mockedSubmitTrustlineProductReview.mockResolvedValue({ status: 'watch-only' });
    const { root } = renderWithState({ flow: { kind: 'review', review } });
    let authorizationRow: React.ReactElement<NodeProps> | undefined;
    let slider: React.ReactElement<NodeProps> | undefined;

    visit(root, element => {
      if (element.props.label === 'Expected authorization') authorizationRow = element;
      if (element.type === NativeButton && element.props.label === 'Set trustline limit') slider = element;
    });

    expect(authorizationRow?.props.value).toBe('Authorized');

    slider?.props.onPress?.();
    await Promise.resolve();

    expect(mockedSubmitTrustlineProductReview).toHaveBeenCalledWith(
      dependencies,
      account,
      review,
      'Set USD trustline limit',
      undefined,
      expect.any(Function),
    );
  });

  it.each<[TrustlineSubmissionResult, string, string]>([
    [
      {
        status: 'submitted',
        authorization: 'system-auth',
        hash: 'abc123',
        ledger: 456,
      },
      'Asset change submitted',
      'Accepted as abc123 in ledger 456. Return to Wallet to refresh asset state.',
    ],
    [
      {
        status: 'rejected',
        transactionHash: 'def456',
        resultCode: 'tx_bad_seq',
      },
      'Transaction rejected',
      'Horizon deterministically rejected def456 (tx_bad_seq).',
    ],
    [
      { status: 'uncertain', transactionHash: 'ghi789' },
      'Status uncertain',
      'The network outcome for ghi789 is uncertain. Verify the hash before retrying.',
    ],
  ])('renders localized %s result state', (result, expectedTitle, expectedDescription) => {
    const { root } = renderWithState({ flow: { kind: 'result', result } });
    let sharedResult: React.ReactElement<React.ComponentProps<typeof TransactionResult>> | undefined;
    visit(root, element => {
      if (element.type === TransactionResult) sharedResult = element as typeof sharedResult;
    });
    expect(sharedResult?.props).toMatchObject({
      title: expectedTitle,
      subtitle: expectedDescription,
      primaryAction: { label: 'Done', onPress: expect.any(Function) },
      tone: result.status === 'submitted' ? 'success' : result.status === 'uncertain' ? 'unverified' : 'failed',
    });
  });

  it('uses minimum heights for localized action controls so dynamic type can expand them', () => {
    const styles = createManageAssetsStyles(defaultTheme);
    const controls = [
      styles.limitButton,
      styles.removeButton,
      styles.cancelLimitButton,
      styles.reviewLimitButton,
      styles.messageAction,
    ];

    for (const style of controls) {
      const flattened = StyleSheet.flatten(style) as ViewStyle;
      expect(flattened.height).toBeUndefined();
      expect(flattened.minHeight).toBeGreaterThan(0);
    }
  });

  it('uses the design’s card frame and horizontally paired asset amounts', () => {
    const styles = createManageAssetsStyles(defaultTheme);
    expect(StyleSheet.flatten(styles.assetCard)).toMatchObject(surfaceGroupChrome(defaultTheme).card);
    expect(StyleSheet.flatten(styles.assetSummary)).toMatchObject({ flexDirection: 'row', paddingHorizontal: 14 });
    expect(StyleSheet.flatten(styles.limitText)).toMatchObject({ textAlign: 'right' });
  });

  it('keeps inline async errors passive because failures use one proactive announcement path', () => {
    const { root } = renderWithState({ error: 'Unable to manage this asset.' });
    let error: React.ReactElement<NodeProps> | undefined;

    visit(root, element => {
      if (element.type === Text && element.props.children === 'Unable to manage this asset.') {
        error = element;
      }
    });

    expect(error).toBeDefined();
    expect(error?.props.accessibilityLiveRegion).toBeUndefined();
  });
});


it('uses a cached domain in the asset list but keeps issuer identity in the trustline review', () => {
  mockTokenMetadata.enabled = true;
  mockTokenMetadata.readDomain.mockReturnValue('issuer.example');
  const { root } = renderWithState();
  expect(renderedText(root)).toContain('issuer.example');
  expect(elementsWithLabel(root, 'GISSUER').some(node => node.props.children === 'issuer.example')).toBe(true);
  const reviewPage = renderWithState({ flow: { kind: 'review', review } }).root;
  expect(renderedText(reviewPage)).not.toContain('issuer.example');
});
