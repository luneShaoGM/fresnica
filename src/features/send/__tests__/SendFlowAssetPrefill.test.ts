import { useEffect, useState } from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { loadPaymentSourceBalance } from '@capabilities/payment/preparePayment';
import type { BalanceAsset, BalanceLine } from '@capabilities/balance/types';
import { SendFlowScreen } from '../SendFlowScreen';
import type { SendProductDependencies } from '../sendProductFlow';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useState: jest.fn(),
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (fn: unknown) => fn,
}));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@capabilities/payment/preparePayment', () => ({ ...jest.requireActual('@capabilities/payment/preparePayment'), loadPaymentSourceBalance: jest.fn() }));
const load = jest.mocked(loadPaymentSourceBalance);
const account = { id: 'a', address: 'GA', networkId: 'stellar-testnet', identityKind: 'classic' } as AccountRecord;
const dependencies = {
  gateway: {},
  network: { id: account.networkId },
  repository: { isWatchOnly: () => false },
} as unknown as SendProductDependencies;
const usd = { kind: 'credit', code: 'usd', issuer: 'GISSUER' } as const;
const native = { kind: 'native', code: 'XLM' } as const;
async function prepare(
  initialAsset?: BalanceAsset,
  fields: Partial<BalanceLine> = {},
  includeNative = true,
  nativeAvailable = '0.9999900',
) {
  const setters: jest.Mock[] = [];
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const setter = jest.fn();
    setters.push(setter);
    return [initial, setter] as ReturnType<typeof useState>;
  });
  jest.mocked(useEffect).mockClear();
  load.mockResolvedValue({
    status: 'active',
    address: account.address,
    balances: [
      { asset: usd, balance: '2', isAuthorized: true, sellingLiabilities: '0', ...fields },
      ...(includeNative ? [{ asset: native, balance: '1' }] : []),
    ],
    hiddenLiquidityPoolShareCount: 0, nativeAvailable, canPayFee: true,
  });
  const entry = SendFlowScreen({ account, dependencies, initialAsset, onDone: jest.fn() });
  entry.type(entry.props);
  jest.mocked(useEffect).mock.calls[0][0]();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return setters;
}
describe('Send asset-sheet preselection', () => {
  it('defaults to native XLM even when Horizon lists an issued asset first', async () => {
    const setters = await prepare();
    expect(setters[2]).toHaveBeenLastCalledWith(native);
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'ready' }));
  });
  it('defaults an empty form to an eligible asset when XLM is missing', async () => {
    const setters = await prepare(undefined, {}, false);
    expect(setters[2]).toHaveBeenLastCalledWith(usd);
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'ready' }));
  });
  it('skips XLM on an empty form when only the reserve and fee are covered', async () => {
    const setters = await prepare(undefined, {}, true, '0.0000000');
    expect(setters[2]).toHaveBeenLastCalledWith(usd);
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'ready' }));
  });
  it('preserves a one-stroop native default', async () => {
    const setters = await prepare(undefined, {}, true, '0.0000001');
    expect(setters[2]).toHaveBeenLastCalledWith(native);
  });
  it('still opens the form for balance recheck if nothing can be sent yet', async () => {
    const setters = await prepare(undefined, { sellingLiabilities: '2' }, true, '0.0000000');
    expect(setters[2]).toHaveBeenLastCalledWith(native);
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'ready' }));
  });
  it('keeps an explicit XLM choice even when it needs a balance recheck', async () => {
    const setters = await prepare(native, {}, true, '0.0000000');
    expect(setters[2]).toHaveBeenLastCalledWith(native);
  });
  it('uses the exact code/issuer instead of the first balance', async () => {
    const setters = await prepare(usd);
    expect(setters[2]).toHaveBeenLastCalledWith(usd);
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'ready' }));
  });
  it.each([
    { ...usd, code: 'USD' },
    { ...usd, issuer: 'GOTHER' },
  ])('blocks a missing identity rather than changing the intended asset', async asset => {
    const setters = await prepare(asset);
    expect(setters[2]).not.toHaveBeenCalled();
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'blocked' }));
  });
  it.each([
    [{ isAuthorized: undefined }, 'unknown'],
    [{ isAuthorized: false, isAuthorizedToMaintainLiabilities: true }, 'maintain-liabilities'],
    [{ sellingLiabilities: '2' }, 'no-available-balance'],
  ] as const)('blocks direct asset-sheet preselection when credit is unavailable: %s', async (fields, reason) => {
    const setters = await prepare(usd, fields);
    expect(setters[2]).not.toHaveBeenCalled();
    expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'blocked', description: `assets.availability.send.${reason}`,
    }));
  });
});
