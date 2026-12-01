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
function setup(result: SendTerminalResult) {
  const copy = jest.fn(async (_text: string): Promise<void> => undefined);
  const open = jest.fn(async (_url: string): Promise<void> => undefined);
  const done = jest.fn();
  let current = true;
  const props = {
    account,
    result,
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
  const screen = setup({ status: 'watch-only' }).render();
  expect(screen.type).toBe(Screen);
  expect(screen.props).toMatchObject({ scrollable: false, contentInset: 'none' });
  expect(screen.props.safeAreaEdges).toBeUndefined();
  expect(screen.props.children.type).toBe(TransactionResult);
  expect(screen.props.children.props.primaryAction.label).toBe('send.navigation.done');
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
  const root = h.render().props.children;
  expect(root.type).toBe(TransactionResult);
  expect(root.props.tone).toBe(tone);
  expect(root.props.title).toBe(`send.result.${result.status}.title`);
  expect(root.props.children).toBe('recipient');
  if ('hash' in result || 'transactionHash' in result)
    expect(root.props.details).toContainEqual({ label: 'send.result.hash', value: hash });
  if (result.status === 'rejected')
    expect(root.props.details).toContainEqual({ label: 'send.result.code', value: 'tx_bad_seq' });
  root.props.primaryAction.onPress();
  expect(h.done).toHaveBeenCalledTimes(1);
});

it('copies the exact hash and opens only the current network explorer', async () => {
  const h = setup({ status: 'uncertain', transactionHash: hash, reason: 'pending-reconciliation' });
  h.render().props.children.props.actions[0].onPress();
  await settle();
  expect(h.copy).toHaveBeenCalledWith(hash);
  h.render().props.children.props.actions[1].onPress();
  await settle();
  expect(h.open).toHaveBeenCalledWith(`https://stellar.expert/explorer/testnet/tx/${hash}`);
  expect(h.render().props.children.props.tone).toBe('unverified');
});

it('does not start output after session retirement', () => {
  const h = setup({ status: 'submitted', hash, authorization: 'system-auth' });
  const action = h.render().props.children.props.actions[0];
  h.expire();
  action.onPress();
  expect(h.copy).not.toHaveBeenCalled();
});

it('omits explorer for an invalid hash', () => {
  const h = setup({ status: 'rejected', transactionHash: 'invalid', resultCode: 'tx_bad_seq' });
  expect(h.render().props.children.props.actions).toHaveLength(1);
});
