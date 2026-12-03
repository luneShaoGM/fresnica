import type { BalanceLine } from '../../../capabilities/balance/types';
import { maxSendAmount } from '../sendProductFlow';

const native = { kind: 'native', code: 'XLM' } as const;
const usd = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
const line: BalanceLine = { asset: usd, isAuthorized: true, balance: '922337203685.4775807', sellingLiabilities: '0.0000001' };
const snapshot = { balances: [{ asset: native, balance: '999' }, line], canPayFee: true, nativeAvailable: '2.0000001' };
it('uses net reserve/fee-adjusted native amount, not gross XLM; credit keeps the final stroop even above JS safe integer range', () => {
  expect(maxSendAmount(snapshot, native)).toBe('2.0000001');
  expect(maxSendAmount(snapshot, usd)).toBe('922337203685.4775806');
});
it('never guesses a maximum from an unrelated issuer, blocked trustline, missing liabilities, missing native fee or zero amount', () => {
  expect(maxSendAmount(snapshot, { ...usd, issuer: 'GOTHER' })).toBeUndefined();
  for (const fields of [{ isAuthorized: false }, { sellingLiabilities: undefined }, { sellingLiabilities: line.balance }]) {
    expect(maxSendAmount({ ...snapshot, balances: [{ ...line, ...fields }] }, usd)).toBeUndefined();
  }
  expect(maxSendAmount({ ...snapshot, canPayFee: false }, usd)).toBeUndefined();
  expect(maxSendAmount({ ...snapshot, nativeAvailable: '0' }, native)).toBeUndefined();
});
