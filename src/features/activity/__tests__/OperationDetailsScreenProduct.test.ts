import { TransactionDetailSkeleton } from '../TransactionDetailSkeleton';
import { TransactionDetailsSection } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { TransactionDetailAction } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { effectsRecord, effectsSource } from '../../../capabilities/history/__tests__/claimableEffects.fixtures';
import { CONTRACT_HOST_FUNCTIONS } from '../../../capabilities/history/contractHistory';
import { controlCases, controlRecord, controlSource } from '../../../capabilities/history/__tests__/classicControlHistory.fixtures';
const mockReadDomain = jest.fn(() => 'circle.com');
let mockEnabled = false;
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({ snapshot: { enabled: mockEnabled }, service: { readDomain: mockReadDomain } }),
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, Text } from 'react-native';

import type { AccountRecord } from '../../../capabilities/account/types';
import type { HistoryProductDependencies } from '../../../capabilities/history/HistoryCacheHydration';
import { claimPredicateSummary } from '../claimPredicateSummary';
import { mapHistoryEntry } from '../../../capabilities/history/loadHistoryPage';
import {
  trustSponsorshipRecord,
  trustSponsorshipTypes,
  trustIssuer,
} from '../../../capabilities/history/__tests__/trustSponsorshipHistory.fixtures';
import {
  maintenanceRecord,
  maintenanceSource,
  maintenanceTypes,
} from '../../../capabilities/history/__tests__/maintenanceHistory.fixtures';
import {
  contractRecord,
  transfer,
  contractId,
  source,
} from '../../../capabilities/history/__tests__/contractHistory.fixtures';
import type { HistoryClaimPredicate } from '../../../capabilities/history/types';
import type { HistoryAsset, HistoryEntry } from '../../../capabilities/history/types';
import { createLocalization } from '../../../locale/localization';
import { ParticipantCard } from '../../contacts/ParticipantCard';
import type { ContactBook, ContactScanner } from '../../contacts/contactBook';
import { StateView } from '../../../ui/components';
import { defaultTheme } from '../../../ui/theme';
import { AssetAmount, OperationDetailsScreen, OperationExplorerAction } from '../OperationDetailsScreen';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { CopyAddressButton } from '../../accounts/CopyAddressButton';

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useCallback: (callback: unknown) => callback,
    useEffect: jest.fn(),
    useMemo: (factory: () => unknown) => factory(),
    useRef: (initial: unknown) => ({ current: initial }),
    useState: jest.fn(),
  };
});

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => {
  const actual = jest.requireActual('../../../locale/localization') as typeof import('../../../locale/localization');
  return {
    useLocalization: () => actual.createLocalization('en'),
  };
});

const mockedUseState = useState as unknown as jest.Mock;
const mockedUseEffect = useEffect as unknown as jest.Mock;

const now = new Date('2026-09-21T00:00:00.000Z');
const account: AccountRecord = {
  id: 'account-a',
  address: 'GACCOUNT-A',
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Primary',
  sortOrder: 0,
  hidden: false,
  createdAt: now,
  updatedAt: now,
};
const dependencies = {
  now: () => now,
} as unknown as HistoryProductDependencies;
const transactionHash = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
const trustedUrl = `https://stellar.expert/explorer/testnet/tx/${transactionHash}`;

function unsupported(reason: 'operation-type' | 'operation-shape' = 'operation-type'): Extract<HistoryEntry, { kind: 'unsupported' }> {
  return {
    id: 'operation-1',
    pagingToken: 'operation-1',
    operationType: reason === 'operation-type' ? 'future_operation' : 'payment',
    occurredAt: '2026-09-21T00:00:00Z',
    transactionHash,
    sourceAccount: 'GSOURCE',
    kind: 'unsupported',
    reason,
  };
}

type NodeProps = Readonly<{
  address?: string;
  memo?: unknown;
  displayMemo?: unknown;
  editable?: boolean;
  accessible?: boolean;
  accessibilityLabel?: string;
  accessibilityLiveRegion?: string;
  accessibilityRole?: string;
  accessibilityState?: Readonly<{ busy?: boolean; disabled?: boolean }>;
  actionLabel?: string;
  children?: React.ReactNode;
  rows?: React.ReactNode;
  label?: string;
  value?: string;
  disabled?: boolean;
  failed?: boolean;
  message?: string;
  onAction?: () => void;
  onOpen?: () => void;
  opening?: boolean;
  title?: string;
  testID?: string;
  visible?: boolean;
}>;

function visit(node: React.ReactNode, callback: (element: React.ReactElement<NodeProps>) => void): void {
  if (!React.isValidElement<NodeProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.rows, child => visit(child, callback));
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

function findElement(
  root: React.ReactNode,
  predicate: (element: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps> | undefined {
  let match: React.ReactElement<NodeProps> | undefined;
  visit(root, element => {
    if (!match && predicate(element)) match = element;
  });
  return match;
}

function renderWithState(
  loadState: unknown,
  explorerState: 'idle' | 'opening' | 'failed' = 'idle',
  openExternalUrl: (url: string) => Promise<void> = jest.fn(async () => undefined),
  projectExplorerUrl: jest.Mock<string | undefined, [string]> = jest.fn((_transactionHash: string) => trustedUrl),
  contacts?: ContactBook,
  accounts?: readonly AccountRecord[],
  scanner?: ContactScanner,
  detailProps?: Pick<React.ComponentProps<typeof OperationDetailsScreen>, 'localSwap' | 'loadingLayout'>,
) {
  const loadSetter = jest.fn();
  const explorerSetter = jest.fn();
  let stateCall = 0;
  mockedUseState.mockImplementation((initial: unknown) => {
    const result = stateCall === 0 ? [loadState, loadSetter] : [explorerState ?? initial, explorerSetter];
    stateCall += 1;
    return result;
  });

  const root = OperationDetailsScreen({
    ...detailProps,
    account,
    accounts: accounts ?? [account],
    contacts,
    scanner,
    operationId: 'operation-1',
    dependencies,
    active: true,
    invalidationRevision: 0,
    onBack: jest.fn(),
    openExternalUrl,
    copyPublicText: jest.fn(async () => undefined),
    projectExplorerUrl,
  });

  return { root, explorerSetter, projectExplorerUrl };
}

describe('OperationDetailsScreen product hardening', () => {
  beforeEach(() => {
    mockedUseState.mockReset();
    mockedUseEffect.mockReset();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['standard', 'swap'] as const)('shows the transaction header and %s hero/card skeleton on cold entry', layout => {
    const { root } = renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined, { loadingLayout: layout });
    expect(findElement(root, e => e.props.title === 'Transaction details')).toBeDefined();
    const skeleton = findElement(root, e => e.type === TransactionDetailSkeleton);
    if (!React.isValidElement<React.ComponentProps<typeof TransactionDetailSkeleton>>(skeleton)) throw Error('missing detail skeleton');
    expect(skeleton.props.layout).toBe(layout);
    const shape = TransactionDetailSkeleton(skeleton.props);
    expect(shape.props).toMatchObject({ accessible: true, accessibilityRole: 'progressbar', accessibilityLabel: 'Loading transaction details…', accessibilityState: { busy: true } });
    expect(shape.props.children.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    expect(Boolean(findElement(shape, e => e.props.testID === 'transaction-skeleton-swap-legs'))).toBe(layout === 'swap');
    expect(findElement(shape, e => e.type === TransactionDetailsSection)).toBeDefined();
    expect(findElement(root, e => e.type === StateView || e.props.label === 'Status')).toBeUndefined();
  });

  it.each([[true, 'Successful'], [false, 'Failed'], [undefined, 'Unknown']] as const)(
    'displays ledger outcome %s without inferring it from a hash', (successful, value) => {
      const { root } = renderWithState({
        kind: 'loaded', source: 'cache', stale: true, refreshing: true, refreshFailed: false,
        result: { status: 'ready', entry: { ...unsupported(), successful } },
      });
      expect(findElement(root, e => e.props.label === 'Status')?.props.value).toBe(value);
      expect(findElement(root, e => e.type === TransactionDetailSkeleton)).toBeUndefined();
    },
  );

  it.each([
    ['confirmed', 'Successful'], ['rejected', 'Failed (rejected)'],
    ['submitting', 'Pending confirmation'], ['uncertain', 'Unconfirmed'],
  ] as const)('renders local Swap journal state %s without waiting for an indexed operation', (state, value) => {
    const localSwap = {
      entry: unsupported('operation-shape'), state,
      ...(state === 'rejected' ? { resultCode: 'op_under_destmin' } : {}),
    };
    const { root } = renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined, { localSwap });
    expect(findElement(root, e => e.props.label === 'Status')?.props.value).toBe(value);
    expect(findElement(root, e => e.props.label === 'Transaction hash')?.props.value).toBe(transactionHash);
    expect(findElement(root, e => e.props.label === 'Network result code')?.props.value).toBe(localSwap.resultCode);
    expect(findElement(root, e => e.type === AssetAmount || e.type === TransactionDetailSkeleton)).toBeUndefined();
  });

  it('projects the ready transaction hash and exposes the explorer action', () => {
    const entry = unsupported();
    const { root, projectExplorerUrl } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });

    const action = findElement(root, element => element.type === OperationExplorerAction);

    expect(projectExplorerUrl).toHaveBeenCalledWith(transactionHash);
    expect(action?.props).toMatchObject({
      visible: true,
      opening: false,
      failed: false,
    });
  });

  it('shows the operation type and transaction hash without an operation ID detail row', () => {
    const entry = unsupported();
    const { root } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });
    const { t } = createLocalization('en');

    expect(findElement(root, node => node.props.label === t('activity.detail.operationId'))).toBeUndefined();
    expect(findElement(root, node => node.props.label === t('activity.detail.operationType'))?.props.value).toBe(
      entry.operationType,
    );
    expect(findElement(root, node => node.props.label === t('activity.detail.transactionHash'))?.props.value).toBe(
      transactionHash,
    );
  });

  it('hides the explorer action when Network Capability returns no trusted projection', () => {
    const projectExplorerUrl = jest.fn<string | undefined, [string]>(() => undefined);
    const { root } = renderWithState(
      {
        kind: 'loaded',
        result: { status: 'ready', entry: unsupported() },
        source: 'online',
        stale: false,
        refreshing: false,
        refreshFailed: false,
      },
      'idle',
      jest.fn(async () => undefined),
      projectExplorerUrl,
    );
    const action = findElement(root, element => element.type === OperationExplorerAction);

    expect(projectExplorerUrl).toHaveBeenCalledWith(transactionHash);
    expect(action?.props.visible).toBe(false);
  });

  it('blocks duplicate external opens while the explorer action is already busy', async () => {
    const openExternalUrl = jest.fn(async () => undefined);
    const { root } = renderWithState(
      {
        kind: 'loaded',
        result: { status: 'ready', entry: unsupported() },
        source: 'online',
        stale: false,
        refreshing: false,
        refreshFailed: false,
      },
      'opening',
      openExternalUrl,
    );
    const action = findElement(root, element => element.type === OperationExplorerAction);

    await action?.props.onOpen?.();

    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('keeps explorer failure outside History state and announces localized retry copy', async () => {
    const openExternalUrl = jest.fn(async () => {
      throw new Error('os-open-failed');
    });
    const { root, explorerSetter } = renderWithState(
      {
        kind: 'loaded',
        result: { status: 'ready', entry: unsupported() },
        source: 'online',
        stale: false,
        refreshing: false,
        refreshFailed: false,
      },
      'idle',
      openExternalUrl,
    );
    const action = findElement(root, element => element.type === OperationExplorerAction);

    await action?.props.onOpen?.();

    expect(openExternalUrl).toHaveBeenCalledWith(trustedUrl);
    expect(explorerSetter).toHaveBeenNthCalledWith(1, 'opening');
    expect(explorerSetter).toHaveBeenNthCalledWith(2, 'failed');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Couldn’t open the explorer. Try again.');
  });

  it('renders localized unsupported-shape warning and keeps common detail surface ready', () => {
    const { root } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry: unsupported('operation-shape') },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });

    expect(
      findElement(
        root,
        element =>
          typeof element.props.children === 'string' &&
          element.props.children.includes('Details are unavailable for this operation shape'),
      ),
    ).toBeDefined();
  });

  it('keeps transport failure on the existing retryable detail state', () => {
    const { root } = renderWithState({
      kind: 'error',
      message: 'The operation could not be loaded. Check the connection and try again.',
    });
    const stateView = findElement(root, element => element.type === StateView);

    expect(stateView?.props).toMatchObject({
      title: 'Unable to load operation',
      message: 'The operation could not be loaded. Check the connection and try again.',
    });
  });

  it('renders accessible busy and failure states without grouping the action into one element', () => {
    const { t } = createLocalization('en');
    const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);

    const opening = OperationExplorerAction({
      visible: true,
      opening: true,
      failed: false,
      onOpen: jest.fn(),
      t,
      styles,
    });
    const openingChildren = React.Children.toArray(opening?.props.children).filter(
      React.isValidElement,
    ) as React.ReactElement<NodeProps>[];
    const openingButton = openingChildren[0];

    expect(opening?.props.accessible).toBeUndefined();
    expect(openingButton?.type).toBe(TransactionDetailAction);
    expect(openingButton?.props).toMatchObject({
      label: 'Opening explorer…',
      busy: true,
      disabled: true,
    });

    const failed = OperationExplorerAction({
      visible: true,
      opening: false,
      failed: true,
      onOpen: jest.fn(),
      t,
      styles,
    });
    const failedChildren = React.Children.toArray(failed?.props.children).filter(
      React.isValidElement,
    ) as React.ReactElement<NodeProps>[];
    const failedButton = failedChildren[0];
    const failureText = failedChildren[1];

    expect(failed?.props.accessible).toBeUndefined();
    expect(failedButton?.type).toBe(TransactionDetailAction);
    expect(failedButton?.props).toMatchObject({
      label: 'View transaction in explorer',
      busy: false,
      disabled: false,
    });
    expect(failureText?.type).toBe(Text);
    expect(failureText?.props.accessibilityLiveRegion).toBeUndefined();
    expect(failureText?.props.children).toBe('Couldn’t open the explorer. Try again.');
  });
});

it('provides all current-network wallet identities for Activity participant cards, not only the viewed wallet', () => {
  const recipient = { ...account, id: 'account-b', address: 'GVALID', label: 'Wallet B' };
  const contacts = {
    network: { id: account.networkId },
    isClassicAccountAddress: (address: string) => address === recipient.address,
  } as unknown as ContactBook;
  const { root } = renderWithState(
    {
      kind: 'loaded',
      result: { status: 'ready', entry: { ...unsupported(), sourceAccount: recipient.address } },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    },
    'idle',
    jest.fn(),
    jest.fn<string | undefined, [string]>(() => trustedUrl),
    contacts,
    [account, recipient],
  );
  const card = findElement(root, element => element.type === ParticipantCard);
  expect(card?.props.address).toBe(recipient.address);
  expect((card?.props as { accounts?: readonly AccountRecord[] }).accounts).toEqual([account, recipient]);
});

it.each(['GVALID', 'CCONTRACT', 'MMUXED'])(
  'only makes exact Classic account identities actionable in Activity (%s)',
  identity => {
    const entry = { ...unsupported(), sourceAccount: identity };
    const contacts = {
      network: { id: account.networkId },
      isClassicAccountAddress: (value: string) => value === 'GVALID',
    } as unknown as ContactBook;
    const { root } = renderWithState(
      {
        kind: 'loaded',
        result: { status: 'ready', entry },
        source: 'online',
        stale: false,
        refreshing: false,
        refreshFailed: false,
      },
      'idle',
      jest.fn(),
      jest.fn<string | undefined, [string]>(() => trustedUrl),
      contacts,
    );
    const card = findElement(root, element => element.type === ParticipantCard);
    if (identity === 'GVALID') {
      expect(card?.props.address).toBe(identity);
      expect(card?.props.memo).toBeUndefined();
    } else expect(card).toBeUndefined();
  },
);

it('shows signed exact path legs and only the two explicit muxed participant identities', () => {
  mockedUseState.mockReset();
  const entry: HistoryEntry = {
    ...unsupported(),
    kind: 'path-payment',
    successful: true,
    operationType: 'path_payment_strict_receive',
    direction: 'outgoing',
    sourceAmount: '922337203685.4775807',
    sourceAsset: { kind: 'credit', code: 'USD', issuer: 'GSOURCEISSUER' },
    destinationAmount: '0.0000001',
    destinationAsset: { kind: 'credit', code: 'EUR', issuer: 'GDESTISSUER' },
    counterparty: 'MDESTINATION',
    participants: [
      { role: 'sender', identity: 'MSENDER', baseAccount: 'GSOURCE' },
      { role: 'recipient', identity: 'MDESTINATION', baseAccount: 'GDESTINATION' },
    ],
  };
  const { root } = renderWithState({
    kind: 'loaded',
    result: { status: 'ready', entry },
    source: 'online',
    stale: false,
    refreshing: false,
    refreshFailed: false,
  });
  const values: string[] = [];
  visit(root, element => {
    const props = element.props as Readonly<{ label?: string; value?: string }>;
    if (props.value) values.push(props.value);
    if (props.label) values.push(props.label);
  });
  expect(values).toEqual(
    expect.arrayContaining([
      'Sent',
      '−922,337,203,685.4775807 USD',
      'Received',
      '+0.0000001 EUR',
    ]),
  );
  for (const value of ['Direction', 'Outgoing', 'Sent asset issuer', 'Received asset issuer', 'Source account', 'Counterparty']) {
    expect(values).not.toContain(value);
  }
  // ParticipantRows receives full display identities; the base is never used for contact selection.
  const participantRows = findElement(root, element => 'participants' in element.props);
  const props = participantRows?.props as unknown as { participants: readonly { identity: string }[] };
  expect(props.participants.map(participant => participant.identity)).toEqual(['MSENDER', 'MDESTINATION']);
});

it.each(['manage_buy_offer', 'manage_sell_offer', 'create_passive_sell_offer'])(
  'denominates %s order quantity explicitly without implying settlement',
  operationType => {
    mockedUseState.mockReset();
    const entry: HistoryEntry = {
      ...unsupported(),
      kind: 'offer',
      successful: true,
      operationType,
      buyingAsset: { kind: 'credit', code: 'USD', issuer: 'GBUYISSUER' },
      sellingAsset: { kind: 'native', code: 'XLM' },
      amount: '922337203685.4775807',
      price: { n: 2147483647, d: 3 },
      offerId: '9223372036854775807',
      cancellation: false,
    };
    const { root } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });
    const values: string[] = [];
    visit(root, element => {
      const props = element.props as Readonly<{ label?: string; value?: string; children?: unknown }>;
      if (props.label) values.push(props.label);
      if (props.value) values.push(props.value);
      if (typeof props.children === 'string') values.push(props.children);
    });
    expect(values).toEqual(
      expect.arrayContaining([
        'Order quantity',
        `922,337,203,685.4775807 ${operationType === 'manage_buy_offer' ? 'USD' : 'XLM'}`,
        'Buying asset',
        'Selling asset',
        'GBUYISSUER',
        'Order price',
        '2147483647/3',
        '9223372036854775807',
        'Order quantity is an instruction. It does not prove executed volume or the remaining order state.',
      ]),
    );
    expect(values).not.toContain('Direction');
  },
);
it.each(['liquidity_pool_deposit', 'liquidity_pool_withdraw'])(
  'exposes %s actual ordered reserves, full issuers, pool ID and shares',
  operationType => {
    mockedUseState.mockReset();
    const entry: HistoryEntry = {
      ...unsupported(),
      kind: 'liquidity-pool',
      successful: true,
      operationType,
      poolId: 'a'.repeat(64),
      shares: '0.0000001',
      reserves: [
        { asset: { kind: 'native', code: 'XLM' }, amount: '0' },
        { asset: { kind: 'credit', code: 'USD', issuer: 'GRESERVEISSUER' }, amount: '922337203685.4775807' },
      ],
    };
    const { root } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });
    const values: string[] = [];
    visit(root, element => {
      const props = element.props as Readonly<{ label?: string; value?: string }>;
      if (props.label) values.push(props.label);
      if (props.value) values.push(props.value);
    });
    expect(values).toEqual(
      expect.arrayContaining([
        'Pool ID',
        'a'.repeat(64),
        '0 XLM',
        '922,337,203,685.4775807 USD',
        'GRESERVEISSUER',
        '0.0000001',
        operationType === 'liquidity_pool_deposit' ? 'Shares received' : 'Shares redeemed',
      ]),
    );
  },
);

it.each(['create', 'claim', 'clawback', 'clawback-reference'])(
  'renders %s historical evidence and localized warnings without claim/burn actions',
  family => {
    mockedUseState.mockReset();
    let entry: HistoryEntry;
    if (family === 'create')
      entry = {
        ...unsupported(),
        kind: 'claimable-create',
        successful: true,
        operationType: 'create_claimable_balance',
        asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
        amount: '922337203685.4775807',
        role: 'claimant',
        claimants: [
          {
            destination: 'GCLAIMANT',
            predicate: { and: [{ abs_before: '+39121901036-03-29T15:30:22Z' }, { rel_before: '-1' }] },
          },
        ],
      };
    else if (family === 'clawback')
      entry = {
        ...unsupported(),
        kind: 'clawback',
        successful: true,
        operationType: 'clawback',
        asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
        amount: '0',
        role: 'holder',
        holder: 'MMUXEDHOLDER',
        holderBase: 'GBASEHOLDER',
      };
    else
      entry = {
        ...unsupported(),
        kind: 'claimable-reference',
        successful: true,
        operationType: family === 'claim' ? 'claim_claimable_balance' : 'clawback_claimable_balance',
        balanceId: `00000000${'a'.repeat(64)}`,
      };
    const { root } = renderWithState({
      kind: 'loaded',
      result: { status: 'ready', entry },
      source: 'online',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });
    const values: string[] = [];
    visit(root, element => {
      const props = element.props as Readonly<{ label?: string; value?: string; children?: unknown }>;
      if (props.label) values.push(props.label);
      if (props.value) values.push(props.value);
      if (typeof props.children === 'string') values.push(props.children);
    });
    if (family === 'create') {
      expect(values).toEqual(
        expect.arrayContaining([
          'Claimable quantity',
          'Creator',
          'Claimant',
          'GCLAIMANT',
          '922,337,203,685.4775807 USD',
        ]),
      );
      expect(values.some(value => value.includes('+39121901036-03-29T15:30:22Z') && value.includes('-1'))).toBe(true);
      expect(values).toContain(
        'This historical creation record does not establish current claim eligibility or whether the balance is still available.',
      );
    } else if (family === 'clawback') {
      expect(values).toEqual(
        expect.arrayContaining([
          'Quantity removed',
          'Holder',
          'MMUXEDHOLDER',
          'Holder base account',
          'GBASEHOLDER',
          '0 USD',
        ]),
      );
    } else {
      expect(values).toContain(`00000000${'a'.repeat(64)}`);
      expect(values).toContain(
        'This operation records the balance ID only. Its historical asset and quantity are unavailable without additional ledger evidence.',
      );
    }
    if (family.includes('clawback'))
      expect(values).toContain('The issuer removed and burned these tokens. They were not paid to the issuer.');
    expect(values).not.toContain('Claim now');
    expect(values).not.toContain('Direction');
  },
);

it('wraps complete conditions and detail values without truncating audit information', () => {
  mockedUseState.mockReset();
  let predicate: HistoryClaimPredicate = { abs_before: '+292277026596-12-04T15:30:22.1234567Z' };
  for (let depth = 0; depth < 4; depth += 1) predicate = { and: [predicate, predicate] };
  const entry: HistoryEntry = {
    ...unsupported(),
    kind: 'claimable-create',
    successful: true,
    operationType: 'create_claimable_balance',
    asset: { kind: 'native', code: 'XLM' },
    amount: '1',
    role: 'claimant',
    claimants: [{ destination: 'GCLAIMANT', predicate }],
  };
  const { root } = renderWithState({
    kind: 'loaded',
    result: { status: 'ready', entry },
    source: 'online',
    stale: false,
    refreshing: false,
    refreshFailed: false,
  });
  const { t } = createLocalization('en');
  const summary = claimPredicateSummary(predicate, t);
  expect(summary.length).toBeGreaterThan(1000);
  const renderDetail = (label: string) => {
    const row = findElement(root, element => (element.props as { label?: string }).label === label);
    if (!row || typeof row.type !== 'function') throw new Error('expected-detail-row');
    const component = row.type as (props: NodeProps) => React.ReactNode;
    return component(row.props);
  };
  const condition = renderDetail('Recorded condition');
  const value = findElement(condition, element => element.type === Text && element.props.children === summary);
  expect(value?.props.children).toBe(summary);
  expect((value?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
  const other = renderDetail('Operation type');
  const otherValue = findElement(
    other,
    element => element.type === Text && element.props.children === 'create_claimable_balance',
  );
  expect((otherValue?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
  const hash = renderDetail('Transaction hash');
  expect(findElement(hash, element => element.type === Text && element.props.children === entry.transactionHash)).toBeDefined();
  const hashCopy = findElement(root, element => element.type === CopyAddressButton);
  expect(hashCopy?.props).toMatchObject({ address: entry.transactionHash, kind: 'transaction-hash', buttonOnly: true });
  expect(hashCopy?.key).toBe(entry.transactionHash);
});

it.each(maintenanceTypes)('shows exact %s parameters and historical limits without monetary labels', type => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(maintenanceRecord(type), maintenanceSource);
  const { root } = renderWithState({
    kind: 'loaded',
    result: { status: 'ready', entry },
    source: 'online',
    stale: false,
    refreshing: false,
    refreshFailed: false,
  });
  const values: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; value?: string; fullValue?: boolean; children?: unknown };
    if (props.label) values.push(props.label);
    if (props.value) values.push(props.value);
    if (typeof props.children === 'string') values.push(props.children);
    if (props.label === 'Extension horizon (ledgers)' || props.label === 'Target sequence' || props.label === 'Data name')
      expect(props.fullValue).toBe(true);
  });
  const { t } = createLocalization('en');
  expect(values).toContain(t(`activity.maintenance.explanation.${type}`));
  if (type === 'extend_footprint_ttl') expect(values).toContain('4294967295');
  if (type === 'bump_sequence') expect(values).toContain('9223372036854775807');
  if (type === 'manage_data') expect(values).toContain('config.memo_required');
  for (const label of ['Amount', 'Asset', 'Direction', 'Target expiry date']) expect(values).not.toContain(label);
});

it.each(trustSponsorshipTypes)('shows explicit %s roles/flags and limits without monetary labels', type => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(trustSponsorshipRecord(type), trustIssuer);
  const { root } = renderWithState({
    kind: 'loaded',
    result: { status: 'ready', entry },
    source: 'online',
    stale: false,
    refreshing: false,
    refreshFailed: false,
  });
  const values: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; value?: string; children?: unknown; fullValue?: boolean };
    if (props.label) values.push(props.label);
    if (props.value) values.push(props.value);
    if (typeof props.children === 'string') values.push(props.children);
    if (['Recorded authorization', 'Flags requested on', 'Flags requested off'].includes(props.label ?? ''))
      expect(props.fullValue).toBe(true);
  });
  const { t } = createLocalization('en');
  if (entry.kind === 'sponsorship') {
    expect(values).toEqual(expect.arrayContaining(['Sponsor', 'Beneficiary', t('activity.sponsorship.explanation')]));
  } else {
    expect(values).toEqual(expect.arrayContaining(['Asset', 'Trustor', t('activity.trustControl.explanation')]));
    if (entry.kind === 'trust-flags')
      expect(values).toEqual(expect.arrayContaining(['Maintain liabilities', 'Authorized / Clawback enabled']));
  }
  for (const value of ['Amount', 'Direction', 'Current authorization', 'Claim now', 'Revoke sponsorship'])
    expect(values).not.toContain(value);
});

it('shows every contract event, exact large quantities and full identities without line caps', () => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(
    contractRecord({
      assetBalanceChanges: [
        { ...transfer, amount: '17014118346046923173168730371588.4105727', to: contractId },
        { ...transfer, type: 'mint', from: '', amount: '2', to: source },
        { ...transfer, type: 'burn', to: '', amount: '3' },
        { ...transfer, destinationMuxedId: '42', amount: '4' },
      ],
    }),
    source,
  );
  const { root } = renderWithState({
    kind: 'loaded',
    result: { status: 'ready', entry },
    source: 'online',
    stale: false,
    refreshing: false,
    refreshFailed: false,
  });
  const values: string[] = [];
  let eventCount = 0;
  visit(root, element => {
    const props = element.props as { label?: string; value?: string; children?: unknown; fullValue?: boolean };
    if (props.label) values.push(props.label);
    if (props.value) values.push(props.value);
    if (typeof props.children === 'string') values.push(props.children);
    if (props.label === 'Asset event') eventCount += 1;
    if (props.label === 'Reported quantity' || props.label === 'Contract ID') {
      expect(props.fullValue).toBe(true);
      if (typeof element.type !== 'function') throw new Error('expected-detail-row');
      const rendered = (element.type as (input: NodeProps) => React.ReactNode)(element.props);
      const text = findElement(rendered, child => child.type === Text && child.props.children === props.value);
      expect((text?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
    }
  });
  expect(eventCount).toBe(4);
  expect(values).toEqual(
    expect.arrayContaining([
      contractId,
      'Transfer',
      'Mint',
      'Burn',
      '42',
      '−17,014,118,346,046,923,173,168,730,371,588.4105727 XLM',
      '−4 XLM',
      '+2 XLM',
      '−3 XLM',
    ]),
  );
  expect(values).toContain('Destination routing ID (not a Memo)');
});

it.each(controlCases)('renders exact %s parameters in full with historical limits', (type, parameters) => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(controlRecord(type, parameters), controlSource);
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  const { t } = createLocalization('en');
  const labels = new Set(Object.keys(parameters).map(key => t(`activity.control.field.${key}`)));
  const seen = new Set<string>();
  visit(root, element => {
    const props = element.props as { label?: string; fullValue?: boolean };
    if (props.label && labels.has(props.label)) { expect(props.fullValue).toBe(true); seen.add(props.label); }
  });
  expect(seen).toEqual(labels);
});

it.each(['create', 'create-v2'] as const)('labels %s deployer explicitly and never as created contract ID', host => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(contractRecord({ hostFunction: CONTRACT_HOST_FUNCTIONS[host] }), source);
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  const labels: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; value?: string; fullValue?: boolean };
    if (props.label) labels.push(props.label);
    if (props.label === 'Deployer') { expect(props.value).toBe(source); expect(props.fullValue).toBe(true); }
  });
  expect(labels).toContain('Deployer');
  expect(labels).not.toContain('Contract identity');
});

it.each(['payment', 'path_payment_strict_send'])('shows a failed %s transaction without any executed amounts', type => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(controlRecord(type, {}, { successful: false, amount: '999', transactionHash }), controlSource);
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  const labels: string[] = [];
  const messages: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; children?: unknown };
    if (props.label) labels.push(props.label);
    if (typeof props.children === 'string') messages.push(props.children);
  });
  expect(messages).toContain(createLocalization('en').t('activity.detail.failed'));
  expect(findElement(root, e => e.props.label === 'Status')?.props.value).toBe('Failed');
  expect(findElement(root, e => e.props.label === 'Transaction hash')?.props.value).toBe(transactionHash);
  expect(findElement(root, e => e.type === AssetAmount)).toBeUndefined();
  for (const label of ['Amount', 'Asset', 'Direction', 'Sent', 'Received']) expect(labels).not.toContain(label);
});
it.each(['claim_claimable_balance', 'clawback_claimable_balance'])('shows verified %s historical quantity and preserves burn explanation', type => {
  mockedUseState.mockReset();
  const entry = mapHistoryEntry(effectsRecord(type), effectsSource);
  const scanner = { ScannerView: () => null, ingress: {} } as unknown as ContactScanner;
  const contacts = {
    network: { id: account.networkId },
    isClassicAccountAddress: (address: string) => address === effectsSource,
  } as ContactBook;
  const { root } = renderWithState(
    { kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false },
    'idle',
    jest.fn(async () => undefined),
    jest.fn<string | undefined, [string]>(() => trustedUrl),
    contacts,
    [account],
    scanner,
  );
  // Participant actions must coexist with effect-verified historical amounts.
  const participant = findElement(root, element => element.type === ParticipantCard && element.props.address === effectsSource);
  expect(participant?.props).toMatchObject({ address: effectsSource, scanner, accounts: [account], active: true });
  const labels: string[] = [];
  const messages: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; children?: unknown; fullValue?: boolean };
    if (props.label) labels.push(props.label);
    if (typeof props.children === 'string') messages.push(props.children);
    if (props.label === 'Quantity claimed' || props.label === 'Quantity removed') expect(props.fullValue).toBe(true);
  });
  expect(labels).toContain(type === 'claim_claimable_balance' ? 'Quantity claimed' : 'Quantity removed');
  expect(messages).not.toContain(createLocalization('en').t('activity.detail.amountUnavailableExplanation'));
  if (type === 'clawback_claimable_balance') expect(messages).toContain(createLocalization('en').t('activity.detail.clawbackWarning'));
});

it.each(['payment', 'create-account'] as const)(
  'shows %s quantity once, with direction signs and only its two exact participant roles',
  kind => {
    for (const [direction, sign] of [['incoming', '+'], ['outgoing', '−'], ['self', ''], ['neutral', '']] as const) {
      const participants = [
        { role: kind === 'payment' ? 'sender' : 'funder', identity: 'GSENDER' },
        { role: kind === 'payment' ? 'recipient' : 'created-account', identity: 'GRECIPIENT' },
      ] as const;
      const entry: HistoryEntry = {
        ...unsupported(),
        direction,
        counterparty: 'GRECIPIENT',
        participants,
        ...(kind === 'payment'
          ? { kind, amount: '0.0000001', asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' } }
          : { kind, startingBalance: '0.0000001' }),
      };
      const { root } = renderWithState({
        kind: 'loaded', result: { status: 'ready', entry }, source: 'online',
        stale: false, refreshing: false, refreshFailed: false,
      });
      const labels: string[] = [];
      const texts: unknown[] = [];
      visit(root, element => {
        const props = element.props as { label?: string; children?: unknown };
        if (props.label) labels.push(props.label);
        if (element.type === Text) texts.push(props.children);
        if (element.type === AssetAmount) texts.push((element.props as { value?: string }).value);
      });
      expect(texts.filter(text => text === sign + '0.0000001 ' + (kind === 'payment' ? 'USD' : 'XLM'))).toHaveLength(1);
      for (const label of ['Direction', 'Amount', 'Asset', 'Issuer', 'Source account', 'Counterparty', 'Starting balance']) {
        expect(labels).not.toContain(label);
      }
      const rows = findElement(root, element => 'participants' in element.props)!;
      expect((rows.props as unknown as { participants: unknown }).participants).toEqual(participants);
      const renderRows = rows.type as (props: typeof rows.props) => React.ReactNode;
      const identities: string[] = [];
      visit(React.createElement(React.Fragment, {}, renderRows(rows.props)), element => {
        const props = element.props as { value?: string };
        if (props.value) identities.push(props.value);
      });
      // ParticipantRows returns an array, wrapped above so the lightweight visitor traverses it.
      expect(identities).toEqual(['GSENDER', 'GRECIPIENT']);
    }
  },
);

it('insets actionable participant cards to align with the detail page content', () => {
  const contacts = {
    network: { id: account.networkId }, isClassicAccountAddress: () => true,
  } as unknown as ContactBook;
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry: unsupported() },
    source: 'online', stale: false, refreshing: false, refreshFailed: false,
  }, 'idle', jest.fn(), jest.fn<string | undefined, [string]>(() => trustedUrl), contacts);
  const wrapper = findElement(root, element => {
    const children = React.Children.toArray(element.props.children);
    return children.some(child => React.isValidElement(child) && child.type === ParticipantCard);
  });
  expect((wrapper?.props as { style?: { marginHorizontal?: number } }).style?.marginHorizontal).toBe(defaultTheme.spacing.lg);
});

const assetIdentityCases: ReadonlyArray<readonly [HistoryAsset, string]> = [
  [{ kind: 'native', code: 'XLM' }, 'XLM · Native asset'],
  [{ kind: 'credit', code: 'XLM', issuer: 'G' + 'A'.repeat(55) }, 'XLM:G' + 'A'.repeat(55)],
  [{ kind: 'credit', code: 'USD', issuer: 'G' + 'A'.repeat(55) }, 'USD:G' + 'A'.repeat(55)],
  [{ kind: 'credit', code: 'USD', issuer: 'G' + 'B'.repeat(55) }, 'USD:G' + 'B'.repeat(55)],
];

it.each(assetIdentityCases)('retains the full payment asset identity for %j without adding account cards', (asset, identity) => {
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'payment', direction: 'outgoing', amount: '0.0000001', asset,
    counterparty: 'GRECIPIENT',
    participants: [{ role: 'sender', identity: 'GSENDER' }, { role: 'recipient', identity: 'GRECIPIENT' }],
  };
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online',
    stale: false, refreshing: false, refreshFailed: false,
  });
  const amount = findElement(root, element => element.type === AssetAmount)!;
  expect(amount.props).toMatchObject({ asset, value: '−0.0000001 ' + asset.code, active: true });
  expect(findElement(root, element => element.type === TokenAssetIcon)?.props).toMatchObject({ asset, active: true, size: 46 });
  expectExpandableAsset(amount, asset, identity);
  const rows = findElement(root, element => 'participants' in element.props)!;
  expect((rows.props as unknown as { participants: unknown }).participants).toEqual(entry.participants);
  expect(findElement(root, element => element.type === ParticipantCard)).toBeUndefined();
});

it.each([
  [assetIdentityCases[0], assetIdentityCases[1]],
  [assetIdentityCases[1], assetIdentityCases[0]],
  [assetIdentityCases[2], assetIdentityCases[3]],
  [assetIdentityCases[3], assetIdentityCases[2]],
])('retains both complete path asset identities for %j → %j', ([sourceAsset, sourceIdentity], [destinationAsset, destinationIdentity]) => {
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'path-payment', successful: true, direction: 'self',
    sourceAmount: '922337203685.4775807', sourceAsset,
    destinationAmount: '0.0000001', destinationAsset, counterparty: 'GSENDER',
    participants: [{ role: 'sender', identity: 'GSENDER' }, { role: 'recipient', identity: 'GSENDER' }],
  };
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online',
    stale: false, refreshing: false, refreshFailed: false,
  });
  for (const [label, value, asset, identity] of [
    ['Sent', '−922,337,203,685.4775807 ' + sourceAsset.code, sourceAsset, sourceIdentity],
    ['Received', '+0.0000001 ' + destinationAsset.code, destinationAsset, destinationIdentity],
  ] as const) {
    const row = findElement(root, element => element.type === AssetAmount && element.props.label === label)!;
    expect(row.props).toMatchObject({ value, asset, active: true });
    expectExpandableAsset(row, asset, identity);
  }
  const rows = findElement(root, element => 'participants' in element.props)!;
  expect((rows.props as unknown as { participants: unknown }).participants).toEqual(entry.participants);
  expect(findElement(root, element => element.type === ParticipantCard)).toBeUndefined();
});

function expectExpandableAsset(row: React.ReactElement<NodeProps>, asset: HistoryAsset, identity: string) {
  const setExpanded = jest.fn();
  const renderRow = row.type as (props: typeof row.props) => React.ReactNode;
  mockedUseState.mockReturnValue([false, setExpanded]);
  const collapsed = renderRow(row.props);
  const inlineIcon = findElement(collapsed, element => element.type === TokenAssetIcon);
  if (row.props.label === undefined) expect(inlineIcon).toBeUndefined();
  else expect(inlineIcon?.props).toMatchObject({
    asset, active: true, size: (row.props as { swapHero?: boolean }).swapHero ? 24 : 22,
  });
  if (row.props.label === undefined) {
    expect(findElement(collapsed, element => element.type === Text && element.props.children === asset.code)).toBeDefined();
    expect(findElement(collapsed, element => element.type === Pressable)?.props.accessibilityLabel).toContain(row.props.value);
  } else {
    expect(findElement(collapsed, element => element.type === Text && element.props.children === row.props.value)).toBeDefined();
  }
  expect(findElement(collapsed, element => element.type === Text && element.props.children === identity)).toBeUndefined();
  const button = findElement(collapsed, element => element.type === Pressable)!;
  expect(button.props.accessibilityState).toEqual({ expanded: false });
  (button.props as unknown as { onPress: () => void }).onPress();
  expect(setExpanded).toHaveBeenCalledTimes(1);
  mockedUseState.mockReturnValue([true, setExpanded]);
  const expanded = renderRow(row.props);
  const text = findElement(expanded, element => element.type === Text && element.props.children === identity);
  expect(text).toBeDefined();
  expect((text?.props as { selectable?: boolean }).selectable).toBe(true);
  expect((text?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
}

it.each(['outgoing', 'incoming', 'self', 'neutral'] as const)('shows only exact non-viewed payment participants: %s', direction => {
  const other = { ...account, id: 'other', address: 'GOTHER', label: 'Other wallet' };
  const sender = direction === 'incoming' || direction === 'neutral' ? other.address : account.address;
  const recipient = direction === 'incoming' || direction === 'self' ? account.address : 'GDESTINATION';
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'payment', direction, amount: '1', asset: { kind: 'native', code: 'XLM' },
    counterparty: recipient, participants: [{ role: 'sender', identity: sender }, { role: 'recipient', identity: recipient }],
  };
  const contacts = {
    network: { id: account.networkId }, isClassicAccountAddress: () => true,
  } as unknown as ContactBook;
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false,
  }, 'idle', jest.fn(), jest.fn<string | undefined, [string]>(() => trustedUrl), contacts, [account, other]);
  const rows = findElement(root, element => 'participants' in element.props)!;
  const rendered = (rows.type as (props: typeof rows.props) => React.ReactNode)(rows.props);
  const addresses: string[] = [];
  visit(rendered, element => {
    if (element.type === ParticipantCard) {
      expect(element.props).toMatchObject({ compact: true, accounts: [account, other] });
      addresses.push(element.props.address!);
    }
  });
  expect(addresses).toEqual([sender, recipient].filter(address => address !== account.address));
  const own = findElement(rendered, element => 'participants' in element.props);
  const ownParticipants = entry.participants.filter(participant => participant.identity === account.address);
  if (!ownParticipants.length) {
    expect(own).toBeUndefined();
  } else {
    expect(own?.props).toMatchObject({ participants: ownParticipants });
    mockedUseState.mockReturnValue([false, jest.fn()]);
    const collapsed = (own!.type as (props: NodeProps) => React.ReactNode)(own!.props);
    expect(findElement(collapsed, element => element.props.value === account.address)).toBeUndefined();
    mockedUseState.mockReturnValue([true, jest.fn()]);
    const expanded = (own!.type as (props: NodeProps) => React.ReactNode)(own!.props);
    const roles: string[] = [];
    visit(expanded, element => {
      if (element.props.value === account.address) roles.push(element.props.label!);
    });
    expect(roles).toHaveLength(ownParticipants.length);
  }
});

it('does not hide a distinct muxed identity that shares the viewed base account', () => {
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'path-payment', successful: true, direction: 'self',
    sourceAmount: '1', sourceAsset: { kind: 'native', code: 'XLM' },
    destinationAmount: '2', destinationAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    counterparty: 'MROUTED', participants: [
      { role: 'sender', identity: account.address },
      { role: 'recipient', identity: 'MROUTED', baseAccount: account.address },
    ],
  };
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false,
  });
  const rows = findElement(root, element => 'participants' in element.props)!;
  const rendered = (rows.type as (props: typeof rows.props) => React.ReactNode)(rows.props);
  expect(findElement(rendered, element => element.props.value === 'MROUTED')).toBeDefined();
  expect(findElement(rendered, element => element.type === ParticipantCard)).toBeUndefined();
});

it('keeps the recorded time and recipient memo visible without inferring a fee', () => {
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'payment', direction: 'outgoing', amount: '1', asset: { kind: 'native', code: 'XLM' },
    counterparty: 'GRECIPIENT', participants: [{ role: 'sender', identity: account.address }, { role: 'recipient', identity: 'GRECIPIENT' }],
    recipientMemo: { recipient: 'GRECIPIENT', memo: { type: 'text', value: 'Invoice 42' } },
  };
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false,
  });
  const { t } = createLocalization('en');
  expect(findElement(root, element => element.props.label === t('activity.detail.occurredAt'))?.props.value).toBeTruthy();
  expect(findElement(root, element => element.props.label === t('contacts.memo'))?.props.value).toBe('Text: Invoice 42');
});


it('passes the historical memo only as recipient display context, never as an actionable memo', () => {
  const recipientMemo = { recipient: 'GRECIPIENT', memo: { type: 'id' as const, value: '7' } };
  const entry: HistoryEntry = {
    ...unsupported(), kind: 'payment', direction: 'outgoing', amount: '1', asset: { kind: 'native', code: 'XLM' },
    counterparty: recipientMemo.recipient,
    participants: [
      { role: 'sender', identity: 'GSENDER' },
      { role: 'recipient', identity: recipientMemo.recipient },
    ],
    recipientMemo,
  };
  const book = {
    network: { id: account.networkId },
    isClassicAccountAddress: () => true,
  } as unknown as ContactBook;
  const { root } = renderWithState(
    { kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false },
    'idle', undefined, undefined, book,
  );
  const rows = findElement(root, element => 'participants' in element.props)!;
  const rendered = (rows.type as (props: typeof rows.props) => React.ReactNode)(rows.props);
  const recipient = findElement(rendered, node => node.type === ParticipantCard && node.props.address === recipientMemo.recipient);
  expect(recipient?.props).toMatchObject({ displayMemo: recipientMemo.memo, editable: false });
  expect(recipient?.props.memo).toBeUndefined();
  const sender = findElement(rendered, node => node.type === ParticipantCard && node.props.address === 'GSENDER');
  expect(sender?.props.editable).toBe(true);
  expect(sender?.props.displayMemo).toBeUndefined();
});

it('keeps the USDC receipt summary visible and groups exact identifiers under technical details', () => {
  const asset = { kind: 'credit', code: 'USDC', issuer: 'G' + 'A'.repeat(55) } as const;
  const entry = {
    ...unsupported(), kind: 'payment', operationType: 'payment', successful: true,
    direction: 'incoming', amount: '250', asset, counterparty: 'GSENDER',
    participants: [{ role: 'sender', identity: 'GSENDER' }, { role: 'recipient', identity: account.address }],
  } as const;
  const { root } = renderWithState({
    kind: 'loaded', result: { status: 'ready', entry }, source: 'online',
    stale: false, refreshing: false, refreshFailed: false,
  });
  const technical = findElement(root, e => e.type === TransactionDetailsSection && e.props.label === 'Technical details')!;
  expect(findElement(technical, e => e.props.label === 'Operation code')?.props.value).toBe('payment');
  expect(findElement(technical, e => e.type === CopyAddressButton)?.props.address).toBe(transactionHash);
  expect(findElement(technical, e => e.type === OperationExplorerAction || e.props.label === 'Status')).toBeUndefined();
  expect(findElement(root, e => e.props.label === 'Operation type')?.props.value).toBe('Payment');
  const amount = findElement(root, e => e.type === AssetAmount)!;
  expect(amount.props).toMatchObject({ value: '+250 USDC', direction: 'incoming' });
  const draw = () => (amount.type as (props: NodeProps) => React.ReactNode)(amount.props);
  mockedUseState.mockReturnValue([false, jest.fn()]);
  mockReadDomain.mockClear();
  expect(findElement(draw(), e => e.props.children === 'GAAA...AAAA')).toBeDefined();
  expect(mockReadDomain).not.toHaveBeenCalled();
  mockEnabled = true;
  try {
    expect(findElement(draw(), e => e.props.children === 'circle.com')).toBeDefined();
    expect(mockReadDomain).toHaveBeenCalledWith(asset);
  } finally {
    mockEnabled = false;
  }
});
