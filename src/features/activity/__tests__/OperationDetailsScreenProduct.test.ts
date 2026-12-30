import { TransactionDetailSkeleton } from '../TransactionDetailSkeleton';
import { fixtureWallet, historyCases } from './historyCases';
import { TransactionDetailsSection } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { TransactionDetailAction } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { CenteredPageHeader, HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { effectsRecord, effectsSource } from '../../../capabilities/history/__tests__/claimableEffects.fixtures';
import { CONTRACT_HOST_FUNCTIONS } from '../../../capabilities/history/contractHistory';
import { controlCases, controlRecord, controlSource } from '../../../capabilities/history/__tests__/classicControlHistory.fixtures';
const mockReadDomain = jest.fn(() => 'circle.com');
const mockReadName = jest.fn(() => 'USD Coin');
let mockEnabled = false;
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({ snapshot: { enabled: mockEnabled }, service: { readDomain: mockReadDomain, readName: mockReadName } }),
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text } from 'react-native';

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
import { AccountIdentityCard, StateView } from '../../../ui/components';
import { defaultTheme } from '../../../ui/theme';
import { AssetAmount, OperationDetailsScreen, DetailIdentifierRow, AssetIdentityRow } from '../OperationDetailsScreen';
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
  asset?: unknown;
  swapHero?: boolean;
  inverse?: string;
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

function singleDetails(root: React.ReactNode): React.ReactElement<NodeProps> {
  const sections: React.ReactElement<NodeProps>[] = [];
  visit(root, e => { if (e.type === TransactionDetailsSection) sections.push(e); });
  expect(sections).toHaveLength(1);
  expect(sections[0].props.label).toBeUndefined();
  expect(findElement(root, e => e.props.label === 'Technical details')).toBeUndefined();
  return sections[0];
}
function detailLabels(root: React.ReactNode): string[] {
  const labels: string[] = [];
  visit(root, e => { if (e.props.label) labels.push(e.props.label); });
  return labels;
}
function verifyDetailsOrder(root: React.ReactNode, entry: HistoryEntry, local?: React.ComponentProps<typeof OperationDetailsScreen>['localSwap']) {
  const section = singleDetails(root);
  const t = createLocalization('en').t;
  const labels = detailLabels(section);
  expect(labels).not.toContain(t('activity.detail.occurredAt'));
  expect(findElement(root, e => String(e.props.accessibilityLabel).startsWith(t('activity.detail.occurredAt') + ', '))?.props.children).toBeTruthy();
  const feeLabel = t('activity.detail.transactionFee');
  const fee = labels.indexOf(feeLabel);
  expect(fee).toBeGreaterThanOrEqual(0);
  expect(labels.filter(label => label === feeLabel)).toHaveLength(1);
  const net = labels.indexOf(t('settings.network'));
  if (net >= 0) expect(net).toBeGreaterThan(fee);
  const memo = local ? local.payment?.memo : entry.recipientMemo?.memo ?? entry.transactionEvidence?.memo;
  const memoRow = findElement(section, e => e.props.label === t('contacts.memo'));
  const payer = labels.indexOf(t('activity.detail.transactionFeePayer'));
  if (payer >= 0) expect(payer).toBe(fee + 1);
  if (memo) {
    expect(labels[fee - 1]).toBe(t('contacts.memo'));
    expect(memoRow?.props.value).toBe(`${t(`send.memo.type.${memo.type}`)}: ${memo.value}`);
    expect(labels.filter(label => label === t('contacts.memo'))).toHaveLength(1);
  } else expect(memoRow).toBeUndefined();
  const ledger = local ? local.ledger : entry.transactionEvidence?.ledger;
  const expected = [
    ...(!local ? [t('activity.detail.operationType')] : []),
    ...(ledger === undefined ? [] : [t('send.result.ledger')]),
    ...(!local && (entry.transactionEvidence?.operationCount ?? 0) > 1 ? [t('activity.detail.transactionOperationCount')] : []),
    t('activity.detail.transactionHash'),
  ];
  expect(labels.slice(-expected.length)).toEqual(expected);
  expect(labels).not.toContain(t('activity.detail.operationId'));
  expect(findElement(section, e => e.type === DetailIdentifierRow && e.props.label === t('activity.detail.transactionHash'))?.props.value).toBe(entry.transactionHash);
  expect(findElement(section, e => e.props.label === t('activity.detail.operationType'))?.props.value).toBe(local ? undefined : entry.operationType);
  return { section, labels };

}

function explorerHeaderAction(root: React.ReactNode) {
  const header = findElement(root, element => element.type === CenteredPageHeader);
  const actions = (header?.props as React.ComponentProps<typeof CenteredPageHeader> | undefined)?.actions;
  return actions?.find(action => React.isValidElement<{ name: string }>(action.icon) && action.icon.props.name === 'externalLink');
}

function renderWithState(
  loadState: unknown,
  explorerState: 'idle' | 'opening' | 'failed' = 'idle',
  openExternalUrl: (url: string) => Promise<void> = jest.fn(async () => undefined),
  projectExplorerUrl: jest.Mock<string | undefined, [string]> = jest.fn((_transactionHash: string) => trustedUrl),
  contacts?: ContactBook,
  accounts?: readonly AccountRecord[],
  scanner?: ContactScanner,
  detailProps?: Pick<React.ComponentProps<typeof OperationDetailsScreen>, 'localSwap' | 'loadingLayout' | 'onRefreshLocal'> & Partial<Pick<React.ComponentProps<typeof OperationDetailsScreen>, 'active'>>,
  manualPending = false,
  viewedAccount = account,
  checkFailed = false,
) {
  const loadSetter = jest.fn();
  const explorerSetter = jest.fn();
  let stateCall = 0;
  mockedUseState.mockImplementation((initial: unknown) => {
    const result = stateCall === 0 ? [loadState, loadSetter]
      : stateCall === 1 ? [explorerState ?? initial, explorerSetter]
        : stateCall === 2 ? [checkFailed, jest.fn()]
        : stateCall === 3 ? [manualPending, jest.fn()]
          : [initial, jest.fn()];
    stateCall += 1;
    return result;
  });

  const root = OperationDetailsScreen({
    ...detailProps,
    account: viewedAccount,
    accounts: accounts ?? [viewedAccount],
    contacts,
    scanner,
    operationId: 'operation-1',
    dependencies,
    active: detailProps?.active ?? true,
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

  it.each([[true, 'Success'], [false, 'Failed'], [undefined, 'Unknown']] as const)(
    'displays ledger outcome %s without inferring it from a hash', (successful, value) => {
      const { root } = renderWithState({
        kind: 'loaded', source: 'cache', stale: true, refreshing: true, refreshFailed: false,
        result: { status: 'ready', entry: { ...unsupported(), successful } },
      });
      const badge = findElement(root, e => e.props.label === 'Status')!;
      expect(badge.props.value).toBe(value);
      const rendered = (badge.type as (props: NodeProps) => React.ReactElement<{ style: unknown[] }>)(badge.props);
      const tone = rendered.props.style[1];
      if (successful === true) expect(tone).toMatchObject({ opacity: 0.82, fontWeight: '500', color: defaultTheme.colors.positive, backgroundColor: defaultTheme.colors.positiveMuted });
      else expect(tone).not.toEqual(expect.objectContaining({ color: defaultTheme.colors.positive }));
      expect(findElement(root, e => e.type === TransactionDetailSkeleton)).toBeUndefined();
    },
  );

  it.each([
    ['confirmed', 'Success'], ['rejected', 'Failed'],
    ['submitting', 'Pending'], ['uncertain', 'Unconfirmed'],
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

    const action = explorerHeaderAction(root);

    expect(projectExplorerUrl).toHaveBeenCalledWith(transactionHash);
    expect(action).toMatchObject({ label: 'View transaction in explorer', busy: false, disabled: false });
    const header = findElement(root, element => element.type === CenteredPageHeader)!;
    expect((header.props as React.ComponentProps<typeof CenteredPageHeader>).actions?.at(-1)).toBe(action);
  });

  it('keeps exact operation type and hash in one always-visible detail card', () => {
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

    const technical = singleDetails(root);
    expect(findElement(technical, node => node.props.label === t('activity.detail.operationId'))).toBeUndefined();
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
    const action = explorerHeaderAction(root);

    expect(projectExplorerUrl).toHaveBeenCalledWith(transactionHash);
    expect(action).toBeUndefined();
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
    const action = explorerHeaderAction(root);

    await action?.onPress();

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
    const action = explorerHeaderAction(root);

    await action?.onPress();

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
          element.props.children === createLocalization('en').t('activity.detail.warning.unsupportedShape'),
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

  it('renders the shared title-bar busy state and an inline retryable failure notice', () => {
    const ready = { kind: 'loaded', result: { status: 'ready', entry: unsupported() }, source: 'online', stale: false, refreshing: false, refreshFailed: false };
    const opening = renderWithState(ready, 'opening').root;
    const openingAction = explorerHeaderAction(opening)!;
    expect(openingAction).toMatchObject({ label: 'Opening explorer…', busy: true, disabled: true });
    const button = HeaderActionButton({ action: openingAction });
    expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    const failed = renderWithState(ready, 'failed').root;
    expect(explorerHeaderAction(failed)).toMatchObject({ label: 'View transaction in explorer', busy: false, disabled: false });
    const notice = findElement(failed, e => e.type === Text && e.props.children === 'Couldn’t open the explorer. Try again.');
    expect(notice?.props.accessibilityRole).toBe('alert');
    expect(findElement(failed, e => e.type === TransactionDetailAction && e.props.label === 'View transaction in explorer')).toBeUndefined();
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
    if (element.props.address) values.push(element.props.address);
    if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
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
      if (element.props.address) values.push(element.props.address);
      if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
      if (typeof props.children === 'string') values.push(props.children);
    });
    expect(values).toEqual(
      expect.arrayContaining([
        'Rate',
        `922,337,203,685.4775807 ${operationType === 'manage_buy_offer' ? 'USD' : 'XLM'}`,
        '9223372036854775807',
      ]),
    );
    expect(values).not.toContain('Direction');
    for (const asset of [entry.sellingAsset, entry.buyingAsset])
      expect(findElement(root, e => e.type === AssetAmount && e.props.asset === asset)?.props.swapHero).toBe(true);
    expect(findElement(root,e=>e.type===DetailIdentifierRow&&e.props.label==='Offer ID')?.props.value).toBe(entry.offerId);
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
      if (element.props.address) values.push(element.props.address);
      if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
    });
    expect(values).toEqual(
      expect.arrayContaining([
        'Pool ID',
        'a'.repeat(64),
        'XLM', 'USD', '0', (operationType === 'liquidity_pool_deposit' ? '−' : '+') + '922,337,203,685.4775807',
        'GRESERVEISSUER',
        operationType === 'liquidity_pool_deposit' ? '+0.0000001' : '−0.0000001',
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
      if (element.props.address) values.push(element.props.address);
      if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
      if (typeof props.children === 'string') values.push(props.children);
    });
    if (family === 'create') {
      expect(values).toEqual(
        expect.arrayContaining([
          'Creator',
          'Claimant',
          'GCLAIMANT',
          '922,337,203,685.4775807 USD',
        ]),
      );
      expect(values.some(value => value.includes('+39121901036-03-29T15:30:22Z') && value.includes('-1'))).toBe(true);
      expect(values).not.toContain(createLocalization('en').t('activity.detail.claimableExplanation'));
    } else if (family === 'clawback') {
      expect(values).toEqual(
        expect.arrayContaining([
          'Holder',
          'MMUXEDHOLDER',
          'Holder base account',
          'GBASEHOLDER',
          '0 USD',
        ]),
      );
    } else {
      expect(values).toContain(`00000000${'a'.repeat(64)}`);
      expect(values).toContain(createLocalization('en').t('activity.detail.amountUnavailable'));
    }
    if (family.includes('clawback'))
      expect(values).not.toContain(createLocalization('en').t('activity.detail.clawbackWarning'));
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
  const other = renderDetail(t('activity.detail.operationType'));
  const otherValue = findElement(
    other,
    element => element.type === Text && element.props.children === 'create_claimable_balance',
  );
  expect((otherValue?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
  const hash = renderDetail('Transaction hash');
  expect(findElement(hash, element => element.type === Text && element.props.children === 'abcd...6789')?.props.accessibilityLabel).toBe(entry.transactionHash);
  const hashCopy = findElement(hash, element => element.type === CopyAddressButton);
  expect(hashCopy?.props).toMatchObject({ address: entry.transactionHash, kind: 'transaction-hash', iconOnly: true });
  expect(findElement(hash, element => element.type === TransactionDetailAction)).toBeUndefined();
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
    if (element.props.address) values.push(element.props.address);
    if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
    if (typeof props.children === 'string') values.push(props.children);
    if (props.label === 'Extension horizon (ledgers)' || props.label === 'Target sequence' || props.label === 'Data name')
      expect(props.fullValue).toBe(true);
  });
  const { t } = createLocalization('en');
  expect(values).not.toContain(t(`activity.maintenance.explanation.${type}`));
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
    if (element.props.address) values.push(element.props.address);
    if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
    if (typeof props.children === 'string') values.push(props.children);
    if (['Recorded authorization', 'Flags requested on', 'Flags requested off'].includes(props.label ?? ''))
      expect(props.fullValue).toBe(true);
  });
  if (entry.kind === 'sponsorship') {
    expect(values).toEqual(expect.arrayContaining(['Sponsor', 'Beneficiary']));
  } else {
    expect(values).toEqual(expect.arrayContaining(['Asset', 'Trustor']));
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
    if (element.props.address) values.push(element.props.address);
    if (element.type === AssetIdentityRow) { const asset = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; values.push(asset.code); if (asset.kind === 'credit') values.push(asset.issuer); }
    if (typeof props.children === 'string') values.push(props.children);
    if (props.label === 'Asset event') eventCount += 1;
    if (props.label === 'Reported quantity' || props.label === 'Contract ID') {
      if (typeof element.type !== 'function') throw new Error('expected-detail-row');
      const rendered = (element.type as (input: NodeProps) => React.ReactNode)(element.props);
      const text = findElement(rendered, child => child.type === Text && child.props.children === props.value);
      if (props.label === 'Contract ID') {
        expect(findElement(rendered, child => child.type === CopyAddressButton)?.props.address).toBe(props.value);
      } else {
        expect(text).toBeDefined();
        expect((text?.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
      }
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
      '−17,014,118,346,046,923,173,168,730,371,588.4105727',
      '−4',
      '+2',
      '−3',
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
    if (props.label && labels.has(props.label)) {
      const key = Object.keys(parameters).find(k => t(`activity.control.field.${k}`) === props.label)!;
      const original = (parameters as Record<string, unknown>)[key];
      const actual = element.type === AssetIdentityRow ? (() => { const a = (element.props as React.ComponentProps<typeof AssetIdentityRow>).asset; return a.kind === 'credit' ? a.code + ':' + a.issuer : a.code; })() : element.props.address ?? element.props.value;
      expect(actual).toBe(Array.isArray(original) ? original.join(', ') || t('activity.trustControl.none') : String(original));
      seen.add(props.label);
    }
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
    if (props.label === 'Deployer') { expect(element.type).toBe(AccountIdentityCard); expect(element.props.address).toBe(source); expect(element.props).toMatchObject({ presentation: 'detail-field' }); }
  });
  expect(labels).toContain('Deployer');
  expect(findElement(root, e => e.props.label === 'Contract ID')?.props.value).toBe('Not recorded');
  expect(findElement(root, e => e.props.label === 'Contract ID')?.type).not.toBe(DetailIdentifierRow);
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
  expect(messages).not.toContain(createLocalization('en').t('activity.detail.failed'));
  expect(messages).toContain(type === 'payment' ? 'Payment' : 'Path payment');
  expect(findElement(root, e => e.props.label === 'Status')?.props.value).toBe('Failed');
  expect(labels).toContain('From');
  expect(findElement(root, e => e.props.label === 'Transaction hash')?.props.value).toBe(transactionHash);
  expect(findElement(root, e => e.type === AssetAmount)).toBeUndefined();
  for (const label of ['Amount', 'Asset', 'Direction', 'Sent', 'Received']) expect(labels).not.toContain(label);
});
it.each(['claim_claimable_balance', 'clawback_claimable_balance'])('shows verified %s historical quantity without redundant explanations', type => {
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
  if(type === 'claim_claimable_balance') expect(participant?.props).toMatchObject({ address: effectsSource, scanner, accounts: [account], active: true });
  else expect(participant).toBeUndefined(); // issuer is the asset's identity, not a user card
  const labels: string[] = [];
  const messages: string[] = [];
  visit(root, element => {
    const props = element.props as { label?: string; children?: unknown; fullValue?: boolean };
    if (props.label) labels.push(props.label);
    if (typeof props.children === 'string') messages.push(props.children);
    if (props.label === 'Quantity claimed' || props.label === 'Quantity removed') expect(props.fullValue).toBe(true);
  });
  const amount = findElement(root, element => element.type === AssetAmount);
  if (entry.kind !== 'claimable-reference' || !entry.asset || entry.amount === undefined) throw Error('fixture must have verified effect');
  expect(amount?.props).toMatchObject({ asset: entry.asset, direction: type === 'claim_claimable_balance' ? 'incoming' : 'neutral' });
  expect(labels).not.toContain(type === 'claim_claimable_balance' ? 'Quantity claimed' : 'Quantity removed');
  expect(messages).not.toContain(createLocalization('en').t('activity.detail.amountUnavailableExplanation'));
  expect(messages).not.toContain(createLocalization('en').t('activity.detail.clawbackWarning'));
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
        if (element.type === AccountIdentityCard && element.props.address) identities.push(element.props.address);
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
  const card = findElement(root, element => element.type === ParticipantCard);
  expect(card?.props).toMatchObject({inline: true,compact: true});
  expect(findElement(root, element => (element.props as { style?: { marginHorizontal?: number } }).style?.marginHorizontal === 16)).toBeDefined();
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

it.each(['outgoing', 'incoming', 'self', 'neutral'] as const)('shows both exact payment roles inline, with own wallet read-only: %s', direction => {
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
  expect(addresses).toEqual([sender, recipient]);
  visit(rendered, element => {
    if (element.type === ParticipantCard) {
      expect(element.props).toMatchObject({ inline: true, detailPlacement: 'primary', editable: element.props.address !== account.address });
    }
  });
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
  expect(findElement(rendered, element => element.props.address === 'MROUTED')).toBeDefined();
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
  expect(findElement(root, element => String(element.props.accessibilityLabel).startsWith(t('activity.detail.occurredAt') + ', '))?.props.children).toBeTruthy();
  expect(findElement(root, element => element.props.label === t('contacts.memo'))?.props.value).toBe('Text: Invoice 42');
  verifyDetailsOrder(root, entry);
});


it('orders an exact captured local payment memo before the original hash, without inventing indexed operation evidence', () => {
  const entry = unsupported('operation-shape');
  const localSwap = { entry, kind: 'submission', state: 'uncertain',
    payment: { destination: 'GRECIPIENT', amount: '1', asset: { kind: 'native', code: 'XLM' },
      memo: { type: 'id', value: '42' } },
  } as const;
  const { root } = renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined, { localSwap });
  verifyDetailsOrder(root, entry, localSwap);
  expect(findElement(root, e => e.props.label === 'Memo')?.props.value).toBe('ID: 42');
  expect(findElement(root, e => e.type === DetailIdentifierRow && e.props.label === 'Transaction hash')?.props.value).toBe(entry.transactionHash);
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

it('keeps the USDC receipt summary visible with one detail card and full-value copy', () => {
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
  const technical = singleDetails(root);
  expect(findElement(technical, e => e.props.label === 'Operation type')?.props.value).toBe('payment');
  const hashRow = findElement(technical, e => e.type === DetailIdentifierRow && e.props.label === 'Transaction hash')!;
  const drawnHash = DetailIdentifierRow(hashRow.props as React.ComponentProps<typeof DetailIdentifierRow>);
  expect(findElement(drawnHash, e => e.type === CopyAddressButton)?.props).toMatchObject({ address: transactionHash, iconOnly: true });
  expect(findElement(technical, e => e.type === TransactionDetailAction || e.props.label === 'Status')).toBeUndefined();
  expect(detailLabels(root).filter(label => label === 'Operation type')).toHaveLength(1);
  const amount = findElement(root, e => e.type === AssetAmount)!;
  expect(amount.props).toMatchObject({ value: '+250 USDC', direction: 'incoming' });
  const draw = () => (amount.type as (props: NodeProps) => React.ReactNode)(amount.props);
  mockedUseState.mockReturnValue([false, jest.fn()]);
  mockReadDomain.mockClear();
  expect(findElement(draw(), e => e.props.children === 'GAAA...AAAA')).toBeDefined();
  expect(mockReadDomain).not.toHaveBeenCalled();
  mockEnabled = true;
  try {
    // The issuer address, not a network/domain label, is the W45 identity.
    expect(findElement(draw(), e => e.props.children === 'GAAA...AAAA')).toBeDefined();
    expect(mockReadDomain).not.toHaveBeenCalled();
  } finally {
    mockEnabled = false;
  }
});

// Every option in the public W45 right-side selector. The synthetic records
// exercise the real layout; never seed public design samples into a wallet.
const w45Base = { ...unsupported(), successful: true as const };
const w45Native = { kind: 'native', code: 'XLM' } as const;
const w45Credit = { kind: 'credit', code: 'USDC', issuer: 'G' + 'B'.repeat(55) } as const;
const w45Participants = [
  { role: 'sender', identity: account.address },
  { role: 'recipient', identity: 'G' + 'C'.repeat(55) },
] as const;
const w45Payment = { ...w45Base, kind: 'payment', operationType: 'payment', direction: 'incoming', amount: '250', asset: w45Credit, counterparty: w45Participants[1].identity, participants: w45Participants } as const;
const w45Claim = { ...w45Base, kind: 'claimable-create', operationType: 'create_claimable_balance', asset: w45Credit, amount: '25', role: 'funder', claimants: [{ destination: w45Participants[1].identity, predicate: { unconditional: true } }] } as const;
const w45Control = (index: number) => {
  const [type, parameters] = controlCases[index];
  return mapHistoryEntry(controlRecord(type, parameters), controlSource);
};
const w45Contract = (host: keyof typeof CONTRACT_HOST_FUNCTIONS, events = false) => mapHistoryEntry(contractRecord({
  hostFunction: CONTRACT_HOST_FUNCTIONS[host], ...(events ? { assetBalanceChanges: [transfer] } : {}),
}), source);
const w45Cases: readonly [string, HistoryEntry, number, readonly string[]][] = [
  ['received-usdc', w45Payment, 1, []],
  ['sent-xlm', { ...w45Payment, direction: 'outgoing', amount: '45', asset: w45Native }, 1, []],
  ['swapped-xlm', { ...w45Base, operationType: 'path_payment_strict_send', kind: 'path-payment', direction: 'self', sourceAmount: '150', sourceAsset: w45Native, destinationAmount: '22.5', destinationAsset: w45Credit, counterparty: account.address, participants: [{ role: 'sender', identity: account.address }, { role: 'recipient', identity: account.address }] }, 2, []],
  ['trust-usdc', { ...w45Base, kind: 'change-trust', operationType: 'change_trust', asset: w45Credit, limit: '10000', participants: [{ role: 'trustor', identity: account.address }, { role: 'issuer', identity: w45Credit.issuer }] }, 0, ['activity.detail.asset', 'activity.detail.limit']],
  ['offer-usdc', { ...w45Base, kind: 'offer', operationType: 'manage_sell_offer', sellingAsset: w45Credit, buyingAsset: w45Native, amount: '40', price: { n: 20, d: 3 }, offerId: '31742051', cancellation: false }, 2, ['activity.detail.offerId', 'swap.preview.rate']],
  ['pool-exit', { ...w45Base, kind: 'liquidity-pool', operationType: 'liquidity_pool_withdraw', poolId: 'a'.repeat(64), shares: '10', reserves: [{ asset: w45Native, amount: '180' }, { asset: w45Credit, amount: '25.4' }] }, 0, ['activity.detail.poolId', 'activity.detail.sharesRedeemed', 'activity.detail.reserveReceived']],
  ['account-create', { ...w45Base, kind: 'create-account', operationType: 'create_account', direction: 'outgoing', startingBalance: '1.5', participants: [{ role: 'funder', identity: account.address }, { role: 'created-account', identity: w45Participants[1].identity }], counterparty: w45Participants[1].identity }, 1, []],
  ['contract-call', w45Contract('invoke', true), 0, ['activity.contract.identity', 'activity.contract.function', 'activity.contract.eventType', 'activity.contract.quantity']],
  ['failed-payment', { ...w45Base, kind: 'failed', successful: false, operationType: 'payment', relatedAccounts: [w45Base.sourceAccount, w45Participants[1].identity] }, 0, []],
  ['claim-created', w45Claim, 1, ['activity.detail.condition']],
  ['claim-received', mapHistoryEntry(effectsRecord(), effectsSource), 1, ['activity.detail.balanceId']],
  ['claim-unknown', mapHistoryEntry(effectsRecord('claim_claimable_balance', false), effectsSource), 0, ['activity.detail.balanceId']],
  ['claim-clawback', mapHistoryEntry(effectsRecord('clawback_claimable_balance'), effectsSource), 1, ['activity.detail.balanceId']],
  ['clawback', { ...w45Base, kind: 'clawback', operationType: 'clawback', asset: w45Credit, amount: '12', holder: account.address, holderBase: account.address, role: 'holder' }, 1, ['activity.detail.holder']],
  ['trust-authorized', mapHistoryEntry(trustSponsorshipRecord('allow_trust'), trustIssuer), 0, ['activity.detail.asset', 'activity.trustControl.trustor']],
  ['trust-flags', mapHistoryEntry(trustSponsorshipRecord('set_trust_line_flags'), trustIssuer), 0, ['activity.detail.asset', 'activity.trustControl.setFlags', 'activity.trustControl.clearFlags']],
  ['sponsorship-begin', mapHistoryEntry(trustSponsorshipRecord('begin_sponsoring_future_reserves'), trustIssuer), 0, ['activity.sponsorship.sponsor', 'activity.sponsorship.beneficiary']],
  ['sponsorship-end', mapHistoryEntry(trustSponsorshipRecord('end_sponsoring_future_reserves'), trustIssuer), 0, ['activity.sponsorship.sponsor', 'activity.sponsorship.beneficiary']],
  ['account-options', w45Control(0), 0, ['activity.control.field.signer_key']],
  ['account-merge', w45Control(2), 0, ['activity.control.field.account', 'activity.control.field.into']],
  ['sponsorship-revoked', w45Control(1), 0, ['activity.control.field.signer_account_id']],
  ['historical-inflation', w45Control(11), 0, []],
  ['data-change', mapHistoryEntry(maintenanceRecord('manage_data'), maintenanceSource), 0, ['activity.maintenance.dataName']],
  ['extend-ttl', mapHistoryEntry(maintenanceRecord('extend_footprint_ttl'), maintenanceSource), 0, ['activity.maintenance.extendTo']],
  ['restore-entries', mapHistoryEntry(maintenanceRecord('restore_footprint'), maintenanceSource), 0, []],
  ['sequence-bump', mapHistoryEntry(maintenanceRecord('bump_sequence'), maintenanceSource), 0, ['activity.maintenance.bumpTo']],
  ['contract-create', w45Contract('create'), 0, ['activity.contract.deployer']],
  ['contract-constructor', w45Contract('create-v2', true), 0, ['activity.contract.deployer']],
  ['contract-upload', w45Contract('upload'), 0, []],
  ['contract-events-unavailable', w45Contract('invoke'), 0, ['activity.contract.identity']],
  ['unsupported-shape', { ...unsupported('operation-shape'), successful: true }, 0, []],
];

it.each(w45Cases)('W45 selector %s: exact hero and specialized fields, one always-visible card', (_name, entry, expectedAmounts, fieldKeys) => {
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  const labels: string[] = [];
  let amounts = 0;
  visit(root, element => {
    if (element.props.label) labels.push(element.props.label);
    if (element.type === AssetAmount) amounts++;
  });
  const { t } = createLocalization('en');
  expect(amounts).toBe(expectedAmounts);
  for (const key of fieldKeys) expect(labels).toContain(t(key));
  const { labels: orderedLabels } = verifyDetailsOrder(root, entry);
  if (entry.kind === 'change-trust')
    expect(orderedLabels.slice(0, 2)).toEqual([t('activity.detail.asset'), t('activity.detail.limit')]);
  expect(labels).not.toContain('Direction');
});

it.each(['pending', 'reconcile-error'] as const)('W45 pending-swap/%s never claims an actual fill', scenario => {
  const localSwap = { entry: unsupported('operation-shape'), state: scenario === 'pending' ? 'submitting' : 'uncertain' } as const;
  const { root } = renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined, { localSwap });
  const amounts: string[] = [];
  visit(root, element => { if (element.type === Text && element.props.children === 'Not recorded') amounts.push('unknown'); });
  expect(amounts).toHaveLength(2);
  expect(findElement(root, element => element.type === AssetAmount)).toBeUndefined();
  expect(findElement(root, element => element.props.label === 'Operation ID')).toBeUndefined();
  expect(findElement(root, element => element.type === Text && element.props.children === createLocalization('en').t('transaction.result.noResubmit'))).toBeDefined();
});

it('uses one status-check header icon next to Explorer, preserving pending eligibility and one exact recheck', async () => {
  const localSwap = { entry: unsupported('operation-shape'), state: 'uncertain' } as const;
  let resolve!: () => void;
  const onRefreshLocal = jest.fn(() => new Promise<void>(done => { resolve = done; }));
  const make = (state = localSwap.state as 'uncertain' | 'confirmed', active = true, busy = false) =>
    renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined,
      { localSwap: { ...localSwap, state }, onRefreshLocal, active }, busy).root;
  const actions = (root: React.ReactNode) =>
    (findElement(root, e => e.type === CenteredPageHeader)?.props as React.ComponentProps<typeof CenteredPageHeader>).actions!;
  const root = make();
  const [check, explorer] = actions(root);
  expect(check).toMatchObject({ label: createLocalization('en').t('activity.detail.checkStatus'), disabled: false, busy: false });
  expect(React.isValidElement<{ name: string }>(check.icon) && check.icon.props.name).toBe('refresh');
  expect(React.isValidElement<{ name: string }>(explorer.icon) && explorer.icon.props.name).toBe('externalLink');
  expect(findElement(root, el => el.type === TransactionDetailAction)).toBeUndefined();
  check.onPress();
  check.onPress();
  expect(onRefreshLocal).toHaveBeenCalledTimes(1);
  expect(actions(make('uncertain', true, true))[0]).toMatchObject({ disabled: true, busy: true, label: createLocalization('en').t('swap.history.checking') });
  expect(actions(make('uncertain', false))[0]).toMatchObject({ disabled: true });
  expect(actions(make('confirmed'))[0].label).toBe(createLocalization('en').t('activity.detail.refresh'));
  resolve();
  await Promise.resolve();
});

it('shows exactly one combined warning in the reconcile-error fixture, while a retry is loading', () => {
  const localSwap = { entry: unsupported('operation-shape'), state: 'uncertain' } as const;
  const render = (busy: boolean) => renderWithState({ kind: 'loading' }, undefined, undefined, undefined, undefined, undefined, undefined,
    { localSwap, onRefreshLocal: async () => undefined }, busy, account, true).root;
  const t = createLocalization('en').t;
  for (const [busy, expected] of [[false, 'transaction.result.checkFailedNoResubmit'], [true, 'transaction.result.noResubmit']] as const) {
    const messages: React.ReactElement<NodeProps>[] = [];
    visit(render(busy), node => {
      if (node.type === Text && [t('transaction.result.checkFailedNoResubmit'), t('transaction.result.noResubmit'), t('activity.detail.checkFailed')].includes(String(node.props.children))) messages.push(node);
    });
    expect(messages.map(message => message.props.children)).toEqual([t(expected)]);
  }
});

it.each(['not-found', 'not-associated'] as const)('W45 %s never substitutes another transaction', status => {
  const { root } = renderWithState({ kind: 'loaded', result: { status }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  expect(findElement(root, element => element.type === StateView)).toBeDefined();
  expect(findElement(root, element => element.type === AssetAmount || element.type === TransactionDetailsSection)).toBeUndefined();
});


it('shows the asset name and artwork by default and reveals the exact issuer only on demand', () => {
  const asset = { kind: 'credit', code: 'USDC', issuer: 'G' + 'A'.repeat(55) } as const;
  const { t } = createLocalization('en');
  const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);
  const props = { label: 'Selling asset', asset, active: true, t, styles };
  const set = jest.fn(); mockedUseState.mockReturnValue([false, set]); mockEnabled = true;
  try {
    const order: unknown[] = [];
    visit(AssetIdentityRow({ ...props, value: '+25.4' }), e => {
      if (e.type === Text) order.push(e.props.children);
      if (e.type === TokenAssetIcon) order.push('icon');
    });
    expect(order).toEqual(['Selling asset', '+25.4', 'USD Coin · USDC', 'icon']);
    const row = AssetIdentityRow(props);
    expect(findElement(row, e => e.type === TokenAssetIcon)?.props).toMatchObject({ asset, active: true });
    expect(findElement(row, e => e.type === Text && e.props.children === 'USD Coin · USDC')).toBeDefined();
    expect(findElement(row, e => e.type === Text && e.props.children === 'GAAA...AAAA')).toBeUndefined();
    expect(findElement(row, e => e.type === Text && e.props.children === asset.issuer)).toBeUndefined();
    expect(findElement(row, e => e.type === Pressable)?.props.accessibilityState).toMatchObject({ expanded: false });
    expect(findElement(row, e => e.type === ParticipantCard || e.type === AccountIdentityCard)).toBeUndefined();
    expect(findElement(row,e=>e.type===Pressable)?.props.accessibilityLabel).toContain(asset.issuer);
    (findElement(row,e=>e.type===Pressable)?.props as React.ComponentProps<typeof Pressable>).onPress?.({} as never);
    expect(set).toHaveBeenCalledWith(expect.any(Function));
    mockedUseState.mockReturnValue([true, set]);
    expect(findElement(AssetIdentityRow(props), e=>e.type===Text&&e.props.children===`USDC:${asset.issuer}`)).toBeDefined();
  } finally { mockEnabled = false; }
});


it.each([
  ['same code, distinct abbreviations', 'USDC', 'G' + 'B'.repeat(55), 'GAAA...AAAA', false],
  ['same code, colliding abbreviations', 'USDC', 'GAAA' + 'B'.repeat(48) + 'AAAA', 'G' + 'A'.repeat(55), false],
  ['same trusted name, different code', 'USD', 'G' + 'B'.repeat(55), 'GAAA...AAAA', true],
] as const)('disambiguates %s while retaining exact issuer reveal', (_scenario, code, issuer, visible, metadataEnabled) => {
  const asset = { kind: 'credit', code: 'USDC', issuer: 'G' + 'A'.repeat(55) } as const;
  const other = { kind: 'credit', code, issuer } as const;
  const { t } = createLocalization('en');
  const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);
  const props = { label: 'Selling asset', asset, pair: [asset, other], active: true, t, styles };
  const set = jest.fn(); mockedUseState.mockReturnValue([false, set]); mockEnabled = metadataEnabled;
  try {
    expect(findElement(AssetIdentityRow(props), e => e.type === Text && e.props.children === visible)).toBeDefined();
    mockedUseState.mockReturnValue([true, set]);
    expect(findElement(AssetIdentityRow(props), e => e.type === Text && e.props.children === `USDC:${asset.issuer}`)).toBeDefined();
  } finally { mockEnabled = false; }
});

it('shows no issuer for the native asset or repeated copies of one identical credit asset', () => {
  const native = { kind: 'native', code: 'XLM' } as const;
  const credit = { kind: 'credit', code: 'XLM', issuer: 'G' + 'A'.repeat(55) } as const;
  const { t } = createLocalization('en');
  const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);
  mockedUseState.mockReturnValue([false, jest.fn()]);
  const props = { label: 'Asset', active: true, t, styles };
  const nativeRow = AssetIdentityRow({ ...props, asset: native, pair: [native, credit] });
  expect(findElement(nativeRow, e => e.type === TokenAssetIcon)?.props).toMatchObject({ asset: native });
  expect(findElement(nativeRow, e => e.type === Text && e.props.children === 'XLM')).toBeDefined();
  expect(findElement(nativeRow, e => e.type === Text && e.props.children === t('activity.detail.nativeAsset'))).toBeUndefined();
  expect(findElement(nativeRow, e => e.type === Pressable)?.props.disabled).toBe(true);
  expect(findElement(AssetIdentityRow({ ...props, asset: credit, pair: [credit, credit] }), e => e.type === Text && e.props.children === 'GAAA...AAAA')).toBeUndefined();
  // A non-native lookalike with XLM as its asset code must disclose its issuer.
  expect(findElement(AssetIdentityRow({ ...props, asset: credit, pair: [native, credit] }), e => e.type === Text && e.props.children === 'GAAA...AAAA')).toBeDefined();
});

it.each(['offer-id','pool-id','claimable-id','transaction-hash'])('uses the same shortened-ID row and full-value copy icon for %s', name => {
  const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);
  const value = name + '1234567890abcdef';
  const copyPublicText = jest.fn(async () => undefined);
  const row = DetailIdentifierRow({ label: name, value, copyPublicText, styles });
  expect(findElement(row,e=>e.type===Text&&e.props.children===value.slice(0,4)+'...'+value.slice(-4))?.props.accessibilityLabel).toBe(value);
  expect(findElement(row,e=>e.type===CopyAddressButton)?.props).toMatchObject({ address:value, iconOnly:true, copyPublicText });
});

it.each([
  ['manage_sell_offer', '10', { n: 1, d: 2 }, false, '10 XLM', '1 XLM = 0.5 USDC'],
  ['manage_buy_offer', '5', { n: 2, d: 1 }, false, '5 USDC', '1 USDC = 2 XLM'],
  ['manage_sell_offer', '0', { n: 1, d: 2 }, true, '0 XLM', '1 XLM = 0.5 USDC'],
] as const)('presents %s %s as a neutral ordered offer, not executed movement', (operationType, amount, price, cancellation, quantity, displayPrice) => {
  const entry: HistoryEntry = { ...unsupported(), kind: 'offer', successful: true, operationType, amount, price, cancellation,
    sellingAsset: { kind: 'native', code: 'XLM' }, buyingAsset: { kind: 'credit', code: 'USDC', issuer: 'G' + 'A'.repeat(55) }, offerId: '31742051' };
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  const business = findElement(root, e => e.type === TransactionDetailsSection && !e.props.label)!;
  const labels: string[] = [];
  visit(business, e => { if (e.props.label) labels.push(e.props.label); });
  expect(labels.indexOf('Offer ID')).toBeLessThan(labels.indexOf('Transaction hash'));
  if (cancellation) {
    expect(labels.slice(0, 2)).toEqual(['Selling asset', 'Buying asset']);
    expect(findElement(root, e => e.type === AssetAmount)).toBeUndefined();
    expect(labels).not.toContain('Rate');
  } else {
    expect(findElement(root, e => e.type === AssetAmount && e.props.value === quantity)).toBeDefined();
    const rate = findElement(business, e => e.props.label === 'Rate');
    expect(rate?.props.value).toBe(displayPrice);
    expect(rate?.props.inverse).toBe(operationType === 'manage_buy_offer' ? '1 XLM = 0.5 USDC' : '1 USDC = 2 XLM');
    expect(findElement(root, e => e.type === AssetAmount && e.props.asset === entry.sellingAsset)?.props.value).toBe('10 XLM');
    expect(findElement(root, e => e.type === AssetAmount && e.props.asset === entry.buyingAsset)?.props.value).toBe('5 USDC');
  }
  expect(findElement(business, e => e.type === AccountIdentityCard && e.props.label === 'Source account')?.props).toMatchObject({ presentation: 'detail-field' });
  const { section } = verifyDetailsOrder(root, entry);
  expect(findElement(section, e => e.type === DetailIdentifierRow && e.props.label === 'Offer ID')?.props.value).toBe(entry.offerId);
});

it.each(w45Cases)('orders business, time, optional memo and exact chain identifiers for %s', (_name, entry) => {
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online', stale: false, refreshing: false, refreshFailed: false });
  verifyDetailsOrder(root, entry);
});

it.each(historyCases())('retains the presentation and exact identifiers for local fixture $name', ({ entry, result, localSwap }) => {
  const { root } = renderWithState({ kind: 'loaded', result, source: 'online', stale: false, refreshing: false, refreshFailed: false },
    undefined, undefined, undefined, undefined, undefined, undefined, { localSwap });
  if (result.status !== 'ready') {
    expect(findElement(root, e => e.type === StateView)).toBeDefined();
    return;
  }
  const order: string[] = [];
  visit(root, e => {
    if (e.props.label === 'Status') order.push('status');
    if (String(e.props.accessibilityLabel).startsWith('Time, ')) order.push('time');
    if (e.type === TransactionDetailsSection) order.push('fields');
  });
  expect(order).toEqual(['status', 'time', 'fields']);
  const { section: business, labels: allLabels } = verifyDetailsOrder(root, entry, localSwap);
  const { t } = createLocalization('en');
  const identifiers: Array<readonly [string, string]> = [];
  if (entry.kind === 'offer' && entry.offerId !== undefined) identifiers.push([t('activity.detail.offerId'), entry.offerId]);
  if (entry.kind === 'liquidity-pool') identifiers.push([t('activity.detail.poolId'), entry.poolId]);
  if ((entry.kind === 'claimable-create' || entry.kind === 'claimable-reference') && entry.balanceId !== undefined)
    identifiers.push([t('activity.detail.balanceId'), entry.balanceId]);
  if (entry.kind === 'account-control') for (const key of ['claimable_balance_id', 'offer_id', 'trustline_liquidity_pool_id']) {
    const val = entry.parameters[key];
    if (val !== undefined) identifiers.push([t(`activity.control.field.${key}`), String(val)]);
  }
  for (const [label, value] of identifiers) {
    expect(allLabels.indexOf(label)).toBeLessThan(allLabels.indexOf(t('activity.detail.transactionHash')));
    const row = findElement(business, e => e.type === DetailIdentifierRow && e.props.label === label);
    expect(row?.props.value).toBe(value);
    const drawn = DetailIdentifierRow(row!.props as React.ComponentProps<typeof DetailIdentifierRow>);
    expect(findElement(drawn, e => e.type === CopyAddressButton)?.props).toMatchObject({ address: value, iconOnly: true });
  }
  const labels = allLabels;
  visit(business, e => {
    if (e.type === AccountIdentityCard) expect(e.props).toMatchObject({ presentation: 'detail-field' });
  });
  expect(labels.at(-1)).toBe(t('activity.detail.transactionHash'));
  const prefix = (...keys: string[]) => expect(labels.slice(0, keys.length)).toEqual(keys.map(key => t(key)));
  if (!localSwap) {
    switch (entry.kind) {
      case 'payment':
      case 'create-account':
      case 'path-payment': {
        const participants = findElement(root, e => 'participants' in e.props);
        if (participants) expect(participants.props).toMatchObject({ primary: true });
        if (entry.kind === 'path-payment') {
          expect(findElement(business, e => e.type === AssetAmount)).toBeUndefined();
          expect(findElement(root, e => e.props.label === t('activity.detail.actualSent'))?.props.swapHero).toBe(true);
          expect(findElement(root, e => e.props.label === t('activity.detail.actualReceived'))?.props.swapHero).toBe(true);
        }
        break;
      }
      case 'change-trust':
        prefix('activity.detail.asset', 'activity.detail.limit');
        expect(findElement(business, e => e.type === AssetIdentityRow)?.props).toMatchObject({ asset: entry.asset });
        break;
      case 'offer':
        if (entry.cancellation) prefix('activity.detail.sellingAsset', 'activity.detail.buyingAsset');
        else if (entry.order?.sold) prefix('activity.detail.orderPrice', 'activity.detail.orderQuantity');
        else if (entry.order?.remainingSelling) prefix('swap.preview.rate', 'activity.order.remaining');
        else prefix('swap.preview.rate', 'activity.order.transaction', 'activity.detail.sourceAccount');
        for (const asset of [entry.sellingAsset, entry.buyingAsset])
          expect(findElement(root, e => e.props.asset === asset)).toBeDefined();
        break;
      case 'liquidity-pool': {
        const deposit = entry.operationType === 'liquidity_pool_deposit';
        const reserveKey = deposit ? 'activity.detail.reserveDeposited' : 'activity.detail.reserveReceived';
        prefix(reserveKey, reserveKey, deposit ? 'activity.detail.sharesReceived' : 'activity.detail.sharesRedeemed', 'activity.detail.sourceAccount');
        const assets: HistoryAsset[] = [];
        visit(business, e => { if (e.type === AssetIdentityRow) assets.push((e.props as React.ComponentProps<typeof AssetIdentityRow>).asset); });
        expect(assets).toEqual(entry.reserves.map(leg => leg.asset));
        break;
      }
      case 'claimable-create':
        prefix(...entry.claimants.flatMap(() => ['activity.detail.claimant', 'activity.detail.condition']), 'activity.detail.creator');
        break;
      case 'claimable-reference':
        if (!entry.asset || entry.amount === undefined)
          prefix(entry.operationType === 'claim_claimable_balance' ? 'activity.detail.claimedQuantity' : 'activity.detail.removedQuantity');
        break;
      case 'clawback':
        prefix('activity.detail.holder');
        break;
      case 'trust-authorization':
        prefix('activity.detail.asset');
        expect(labels).toContain(t('activity.trustControl.trustor'));
        break;
      case 'trust-flags':
        prefix('activity.detail.asset', 'activity.trustControl.setFlags', 'activity.trustControl.clearFlags', 'activity.trustControl.trustor');
        break;
      case 'sponsorship':
        prefix('activity.sponsorship.sponsor', 'activity.sponsorship.beneficiary');
        break;
      case 'account-control':
        if (entry.parameters.trustline_asset) prefix('activity.control.field.trustline_asset');
        expect(labels.slice(0, labels.indexOf(t('activity.detail.transactionFee')))).toContain(t(entry.operationType === 'account_merge' && entry.parameters.account === entry.sourceAccount
          ? 'activity.control.field.account' : 'activity.detail.sourceAccount'));
        break;
      case 'maintenance':
        expect(labels.slice(0, labels.indexOf(t('activity.detail.transactionFee')))).toContain(t('activity.detail.sourceAccount'));
        break;
      case 'contract':
        if (entry.contractId) prefix('activity.contract.identity');
        if (entry.creationAsset) prefix('activity.contract.originAsset');
        if (entry.functionName) expect(labels.indexOf(t('activity.contract.function'))).toBeGreaterThan(labels.indexOf(t('activity.contract.identity')));
        if (entry.deployer) expect(labels).toContain(t('activity.contract.deployer'));
        break;
      case 'failed':
        expect(findElement(business, e => e.type === AssetAmount || e.type === AssetIdentityRow)).toBeUndefined();
        break;
      case 'unsupported':
        prefix('activity.detail.sourceAccount');
        break;
    }
  }
});

it.each(historyCases())('uses only essential notices and precise missing-data fields in fixture $name', sample => {
  const { entry, result, localSwap, reconcileError } = sample;
  const { root } = renderWithState({ kind: 'loaded', result, source: 'online', stale: false, refreshing: false, refreshFailed: false }, undefined, undefined, undefined, undefined, undefined, undefined,
    { localSwap, onRefreshLocal: localSwap ? async () => undefined : undefined }, false, account, reconcileError);
  const t = createLocalization('en').t;
  const styles = jest.requireActual('../OperationDetailsScreen.styles').createStyles(defaultTheme);
  const warnings: string[] = [];
  visit(root, node => {
    const style = (node.props as { style?: unknown }).style;
    if (node.type === Text && JSON.stringify(style) === JSON.stringify(styles.warning))
      warnings.push(String(node.props.children));
  });
  const expected: string[] = [];
  if (result.status === 'ready') {
    if (localSwap && (localSwap.state === 'submitting' || localSwap.state === 'uncertain'))
      expected.push(t(reconcileError ? 'transaction.result.checkFailedNoResubmit' : 'transaction.result.noResubmit'));
    else if (entry.kind === 'unsupported' && !localSwap)
      expected.push(t(entry.reason === 'operation-shape' ? 'activity.detail.warning.unsupportedShape' : 'activity.detail.warning.unsupportedType'));
  }
  expect(warnings).toEqual(expected);
  if (result.status !== 'ready') {
    expect(findElement(root, e => e.type === StateView)).toBeDefined();
    return;
  }
  if (entry.kind === 'contract') {
    const contract = findElement(root, e => e.props.label === t('activity.contract.identity'));
    if (!entry.contractId && entry.creationOrigin) expect(contract?.props.value).toBe(t('activity.detail.notRecorded'));
    const assetEvents = findElement(root, e => e.props.label === t('activity.contract.assetEvents'));
    if ((entry.hostFunction === 'invoke' || entry.hostFunction === 'create-v2') && !entry.events?.length)
      expect(assetEvents?.props.value).toBe(t(entry.events === undefined ? 'activity.contract.eventsUnavailable' : 'activity.contract.eventsNoneReported'));
    else expect(assetEvents).toBeUndefined();
  }
});


function viewedDetail(entry: HistoryEntry, address = fixtureWallet, localSwap?: React.ComponentProps<typeof OperationDetailsScreen>['localSwap']) {
  return renderWithState({ kind: 'loaded', result: { status: 'ready', entry }, source: 'online',
    stale: false, refreshing: false, refreshFailed: false }, undefined, undefined, undefined,
    undefined, undefined, undefined, { localSwap }, false, { ...account, address }).root;
}

it.each(historyCases().filter(sample => sample.result.status === 'ready'))(
  'omits only redundant own source rows and retains role-specific identities for $name',
  ({ entry, localSwap }) => {
    const root = viewedDetail(entry, fixtureWallet, localSwap);
    const labels = detailLabels(root);
    if (entry.sourceAccount === fixtureWallet) expect(labels).not.toContain('Source account');
    if (entry.kind === 'change-trust') {
      expect(findElement(root, e => 'participants' in e.props)).toBeUndefined();
      expect(labels).toEqual(expect.arrayContaining(['Asset', 'Limit']));
    }
    const t = createLocalization('en').t;
    const role = (key: string) => expect(labels).toContain(t(key));
    if (entry.kind === 'trust-authorization' || entry.kind === 'trust-flags') role('activity.trustControl.trustor');
    if (entry.kind === 'claimable-create') { role('activity.detail.creator'); role('activity.detail.claimant'); }
    if (entry.kind === 'sponsorship') { role('activity.sponsorship.sponsor'); role('activity.sponsorship.beneficiary'); }
    if (entry.kind === 'contract' && entry.deployer) role('activity.contract.deployer');
    if (entry.kind === 'account-control' && entry.operationType === 'account_merge') {
      role('activity.control.field.account'); role('activity.control.field.into');
    }
    if (entry.kind === 'failed' && entry.operationType === 'payment') {
      role('send.review.from'); role('send.review.to'); role('activity.detail.transactionFeePayer');
    }
  },
);

it.each([
  ['same abbreviation', fixtureWallet.slice(0, 20) + 'B' + fixtureWallet.slice(21), fixtureWallet],
  ['routed identity', 'M' + 'A'.repeat(68), fixtureWallet],
  ['incomplete identity', 'GSHORT', 'GSHORT'],
])('preserves the full source with %s', (_, sourceAccount, viewed) => {
  const root = viewedDetail({ ...unsupported(), sourceAccount }, viewed);
  expect(findElement(root, e => e.props.label === 'Source account')?.props.address).toBe(sourceAccount);
});

it('keeps a different trustor and hides only a matching ordinary trustline owner', () => {
  const entry = historyCases().find(sample => sample.name === 'trust-usdc')!.entry;
  const root = viewedDetail(entry, 'G' + 'C'.repeat(55));
  expect(findElement(root, e => 'participants' in e.props)?.props).toMatchObject({
    participants: [{ role: 'trustor', identity: fixtureWallet }],
  });
});

it('keeps the distinct fee payer independently of a hidden source on a failed offer', () => {
  const entry = historyCases().find(sample => sample.name === 'failed-payment')!.entry;
  const root = viewedDetail({ ...entry, operationType: 'manage_sell_offer' });
  expect(detailLabels(root)).not.toContain('Source account');
  expect(findElement(root, e => e.props.label === 'Fee payer')?.props.address).toBe(entry.transactionEvidence!.fee!.payer);
});

it.each(historyCases().filter(({ entry, result, localSwap }) =>
  result.status === 'ready' && !localSwap && typeof entry.successful === 'boolean' && /^G[A-Z2-7]{55}$/.test(entry.sourceAccount),
))('keeps the fee but hides the operation source as payer for $name', ({ entry }) => {
  const hash = 'b'.repeat(64);
  const enriched = { ...entry, transactionHash: hash, transactionEvidence: {
    hash, successful: entry.successful!, ledger: 123, operationCount: 3, fee: { chargedStroops: '100', payer: entry.sourceAccount },
  } };
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry: enriched },
    source: 'online', stale: false, refreshing: false, refreshFailed: false });
  expect(findElement(root, e => e.props.label === 'Transaction fee')?.props.value).toBe('0.00001 XLM');
  expect(findElement(root, e => e.props.label === 'Fee payer')).toBeUndefined();
});

it.each(historyCases())('uses data-driven transaction evidence, without inventing fees for local/unknown fixture $name', sample => {
  const hash = 'a'.repeat(64);
  const payer = 'G' + 'C'.repeat(55);
  if (sample.result.status !== 'ready') return;
  const entry = sample.entry;
  const enriched = !sample.localSwap && typeof entry.successful === 'boolean' ? {
    ...entry, transactionHash: hash,
    transactionEvidence: { hash, successful: entry.successful, ledger: 123, operationCount: 3,
      fee: { chargedStroops: '100', payer }, ...(entry.recipientMemo ? {} : { memo: { type: 'id' as const, value: '42' } }) },
  } : entry;
  const { root } = renderWithState({ kind: 'loaded', result: { status: 'ready', entry: enriched }, source: 'online', stale: false, refreshing: false, refreshFailed: false },
    undefined, undefined, undefined, undefined, undefined, undefined, { localSwap: sample.localSwap });
  verifyDetailsOrder(root, enriched, sample.localSwap);
  const t = createLocalization('en').t;
  const fee = findElement(root, e => e.props.label === t('activity.detail.transactionFee'));
  const feePayer = findElement(root, e => e.props.label === t('activity.detail.transactionFeePayer'));
  if (enriched.transactionEvidence && !sample.localSwap) {
    expect(fee?.props.value).toBe('0.00001 XLM');
    if (payer === entry.sourceAccount) expect(feePayer).toBeUndefined();
    else expect(feePayer?.props.address).toBe(payer);
    expect(findElement(root, e => e.props.label === t('activity.detail.transactionOperationCount'))?.props.value).toBe('3');
    expect(findElement(root, e => e.props.label === t('send.result.ledger'))?.props.value).toBe('123');
  } else {
    expect(fee?.props.value).toBe(sample.localSwap && ['submitting', 'uncertain'].includes(sample.localSwap.state) ? 'Unconfirmed' : 'Unavailable');
    expect(feePayer).toBeUndefined();
  }
});

it.each(['swapped-xlm', 'path-payment', 'offer-usdc', 'buy-offer', 'passive-offer'])(
  'distinguishes actual signed legs from neutral order intent: %s', name => {
    const entry = historyCases().find(item => item.name === name)!.entry;
    const root = viewedDetail(entry);
    const order = entry.kind === 'offer';
    const legs: React.ReactElement<NodeProps>[] = [];
    visit(root, node => { if (node.type === AssetAmount) legs.push(node); });
    expect(legs).toHaveLength(2);
    legs.forEach((leg, index) => {
      const { label, value } = leg.props;
      expect(Boolean(findElement(root, e => e.type === Text && e.props.children === label))).toBe(order);
      if (order) expect(value).not.toMatch(/^[+−]/);
      else expect(value).toMatch(index ? /^\+/ : /^−/);
      mockedUseState.mockReturnValue([false, jest.fn()]);
      const drawn = AssetAmount(leg.props as React.ComponentProps<typeof AssetAmount>);
      const amountText = findElement(drawn, e => e.type === Text && e.props.children === value)!;
      expect(StyleSheet.flatten((amountText.props as { style: import('react-native').TextStyle }).style)?.color)
        .toBe(order ? defaultTheme.colors.textPrimary : index === 1 ? defaultTheme.colors.positive : defaultTheme.colors.negativeStrong);
      expect(findElement(drawn, e => e.type === Pressable)?.props.accessibilityLabel).toContain(label);
    });
  },
);

it.each([
  ['offer-partial', 'Partially filled', '−60 XLM', '+15 USDC', '40 XLM'],
  ['offer-filled', 'Fully filled', '−100 XLM', '+26 USDC', undefined],
  ['offer-open', 'Order open', '100 XLM', '25 USDC', '100 XLM'],
  ['offer-after-cancel', 'Cancelled', '−40 XLM', '+10 USDC', undefined],
  ['offer-replaced', 'Replaced', '100 XLM', '25 USDC', undefined],
] as const)('separates execution status from transaction success in %s', (name, status, sold, received, remaining) => {
  const entry = historyCases().find(sample => sample.name === name)!.entry;
  const root = viewedDetail(entry);
  expect(findElement(root, e => e.props.label === 'Status')?.props.value).toBe(status);
  expect(findElement(root, e => e.props.label === 'Transaction status')?.props.value).toBe('Success');
  expect(findElement(root, e => e.props.label === 'Remaining to sell')?.props.value).toBe(remaining);
  for (const value of [sold, received])
    expect(findElement(root, e => e.type === AssetAmount && e.props.value === value)).toBeDefined();
});
