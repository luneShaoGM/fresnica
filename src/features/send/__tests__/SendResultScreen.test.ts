import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { CopyAddressButton } from '../../accounts/CopyAddressButton';
import type { AccountRecord } from '@capabilities/account/types';
import { Screen, TransactionResult } from '@ui/components';
import type { SendTerminalResult } from '../SendResultScreen';

jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
const react = jest.requireActual<typeof import('react')>('react');
let cursor = 0;
let refCursor = 0;
const states: unknown[] = [];
const refs: Array<{ current: unknown }> = [];
let cleanups: Array<() => void> = [];
jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const index = cursor++;
  if (!(index in states)) states[index] = initial;
  return [
    states[index],
    (value: unknown) => {
      states[index] = value;
    },
  ];
}) as typeof react.useState);
jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  const index = refCursor++;
  if (!refs[index]) refs[index] = { current: initial };
  return refs[index];
}) as typeof react.useRef);
jest.spyOn(react, 'useEffect').mockImplementation(effect => {
  const cleanup = effect();
  if (cleanup) cleanups.push(cleanup);
});
const { SendResultScreen } = require('../SendResultScreen') as typeof import('../SendResultScreen');
const account = { id: 'a', address: 'GSOURCE', networkId: 'stellar-testnet' } as AccountRecord;
const hash = 'a'.repeat(64);
function setup(result: SendTerminalResult, enteredAmount?: string, exactAmount = '0.0000001') {
  const copy = jest.fn(async (_text: string): Promise<void> => undefined);
  const open = jest.fn(async (_url: string): Promise<void> => undefined);
  const done = jest.fn();
  let current = true;
  const props = {
    account,
    result,
    enteredAmount,
    payment: { amount: exactAmount, asset: { kind: 'native' as const } },
    recipientCard: 'recipient',
    captureSession: () => () => current,
    copyPublicText: copy,
    openExternalUrl: open,
    onDone: done,
  };
  const render = () => {
    cursor = 0;
    refCursor = 0;
    return SendResultScreen(props);
  };
  return {
    render,
    copy,
    open,
    done,
    expire: () => {
      current = false;
    },
  };
}
function resultPanel(screen: ReturnType<typeof SendResultScreen>) {
  const panel = react.Children.toArray(screen.props.children).find(
    child => react.isValidElement(child) && child.type === TransactionResult,
  );
  if (!react.isValidElement<import('react').ComponentProps<typeof TransactionResult>>(panel)) throw new Error('missing result');
  return panel;
}
function hashCopy(detail: import('@ui/components').TransactionResultDetail) {
  if (!react.isValidElement<import('react').ComponentProps<typeof CopyAddressButton>>(detail.valueContent))
    throw new Error('missing inline copy');
  expect(detail.valueContent.type).toBe(CopyAddressButton);
  expect(detail.valueContent.props).toMatchObject({ address: hash, fullHash: true, kind: 'transaction-hash' });
  return detail.valueContent.props.copyPublicText;
}
async function settle() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
beforeEach(() => {
  states.length = 0;
  refs.length = 0;
  cleanups = [];
});
afterEach(() => cleanups.forEach(cleanup => cleanup()));

it('places the shared result and its fixed Done footer inside the full screen safe area', () => {
  const h = setup({ status: 'watch-only' });
  const screen = h.render();
  expect(screen.type).toBe(Screen);
  expect(screen.props).toMatchObject({ scrollable: false, contentInset: 'none' });
  expect(screen.props.safeAreaEdges).toBeUndefined();
  const header = react.Children.toArray(screen.props.children)[0];
  if (!react.isValidElement<import('react').ComponentProps<typeof CenteredPageHeader>>(header)) throw new Error('missing header');
  expect(header).toMatchObject({
    type: CenteredPageHeader,
    props: expect.objectContaining({ title: 'send.result.pageTitle', contentAligned: true, iconStyle: 'lucide', onBack: h.done }),
  });
  header.props.onBack?.();
  expect(h.done).toHaveBeenCalledTimes(1);
  expect(resultPanel(screen).props.primaryAction.label).toBe('send.navigation.done');
});

it.each<[SendTerminalResult, string]>([
  [{ status: 'submitted', hash, ledger: 123, authorization: 'system-auth' }, 'success'],
  [{ status: 'uncertain', transactionHash: hash, reason: 'pending-reconciliation' }, 'unverified'],
  [{ status: 'rejected', transactionHash: hash, resultCode: 'tx_bad_seq' }, 'failed'],
  [{ status: 'watch-only' }, 'failed'],
  [{ status: 'unsupported-account-signers' }, 'failed'],
  [{ status: 'unsupported-signer' }, 'failed'],
  [{ status: 'authorization-blocked', reason: 'insufficient-weight', requiredWeight: 2, availableWeight: 1 }, 'failed'],
])('preserves terminal evidence and Done for %s', (result, tone) => {
  const h = setup(result);
  const root = resultPanel(h.render());
  expect(root.type).toBe(TransactionResult);
  expect(root.props.tone).toBe(tone);
  expect(root.props.layout).toBe('inline-status');
  if (result.status === 'submitted') {
    expect(root.props.summary).toMatchObject({
      props: { amount: '0.0000001', asset: { kind: 'native' }, layout: 'centered' },
    });
  } else expect(root.props.summary).toBeUndefined();
  expect(root.props.title).toBe(`send.result.${result.status}.title`);
  expect(root.props.children).toBe('recipient');
  if (result.status === 'submitted') {
    expect(root.props.details).toEqual([]);
    expect(root.props.actions.map((action: { label: string }) => action.label)).toEqual(['activity.detail.explorer.open']);
    expect(root.props.disclosure?.details).toEqual([
      expect.objectContaining({ label: 'send.result.hash', value: hash }),
      { label: 'send.result.ledger', value: '123' },
    ]);
    hashCopy(root.props.disclosure!.details[0]);
    expect(root.props.disclosure?.actions).toEqual([]);
  } else if ('transactionHash' in result) {
    expect(root.props.details).toContainEqual(expect.objectContaining({ label: 'send.result.hash', value: hash }));
    expect(root.props.disclosure).toBeUndefined();
  }
  if (result.status === 'rejected')
    expect(root.props.details).toContainEqual({ label: 'send.result.code', value: 'tx_bad_seq' });
  root.props.primaryAction.onPress();
  expect(h.done).toHaveBeenCalledTimes(1);
});

it('copies the exact hash and opens only the current network explorer', async () => {
  const h = setup({ status: 'uncertain', transactionHash: hash, reason: 'pending-reconciliation' });
  const initial = resultPanel(h.render()).props;
  expect(initial.disclosure).toBeUndefined();
  expect(initial.subtitle).toBe('send.result.uncertain.description');
  await hashCopy(initial.details[0])(hash);
  expect(h.copy).toHaveBeenCalledWith(hash);
  resultPanel(h.render()).props.actions[0].onPress();
  await settle();
  expect(h.open).toHaveBeenCalledWith(`https://stellar.expert/explorer/testnet/tx/${hash}`);
  expect(resultPanel(h.render()).props.tone).toBe('unverified');
});

it('does not start output after session retirement', async () => {
  const h = setup({ status: 'submitted', hash, authorization: 'system-auth' });
  const copy = hashCopy(resultPanel(h.render()).props.disclosure!.details[0]);
  h.expire();
  await expect(copy(hash)).rejects.toThrow('result-session-retired');
  expect(h.copy).not.toHaveBeenCalled();
});

it('omits explorer for an invalid hash', () => {
  const h = setup({ status: 'rejected', transactionHash: 'invalid', resultCode: 'tx_bad_seq' });
  expect(resultPanel(h.render()).props.actions).toHaveLength(0);
});


it.each(['1.2', '1.20'])('keeps the entered precision %s on a matching submitted amount', entered => {
  const h = setup({ status: 'submitted', hash, authorization: 'system-auth' }, entered, '1.2000000');
  expect(resultPanel(h.render()).props.summary).toMatchObject({ props: { amount: entered } });
});
