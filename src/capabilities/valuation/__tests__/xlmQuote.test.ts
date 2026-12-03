import { estimateFiat, parseXlmQuote, xlmAmountFromFiat, type XlmQuote } from '../xlmQuote';
const now = 1794474531000;
it('binds exact currency, provider time and positive finite price', () => {
  expect(parseXlmQuote({ stellar: { usd: 0.145458, last_updated_at: now / 1000 } }, 'USD', now)).toMatchObject({
    rate: '0.14545800',
    source: 'CoinGecko',
    updatedAt: now,
  });
  for (const rate of [0, -1, NaN, Infinity, '0.1', null])
    expect(() => parseXlmQuote({ stellar: { usd: rate, last_updated_at: now / 1000 } }, 'USD', now)).toThrow();
  for (const last_updated_at of [0, now / 1000 - 301, now / 1000 + 61])
    expect(() => parseXlmQuote({ stellar: { usd: 0.1, last_updated_at } }, 'USD', now)).toThrow();
});
it('calculates display cents with exact decimal integers, including very large balances', () => {
  expect(estimateFiat('100.0000000', '0.14545800')).toBe('14.55');
  expect(estimateFiat('0.0000001', '0.14545800')).toBe('0.00');
  expect(estimateFiat('9007199254740993', '1.00000000')).toBe('9007199254740993.00');
  expect(estimateFiat('1e7', '1.00000000')).toBeUndefined();
});

const usd: XlmQuote = { currency: 'USD', rate: '0.33333333', updatedAt: now, source: 'CoinGecko' };

it('converts fiat minor units directly to the nearest exact stroop', () => {
  expect(xlmAmountFromFiat('10,01', usd, 'USD', now)).toBe('30.0300003');
  expect(xlmAmountFromFiat('0.01', { ...usd, rate: '200000.00000000' }, 'USD', now)).toBe('0.0000001');
  expect(xlmAmountFromFiat('922337203685.47', { ...usd, rate: '1.00000000' }, 'USD', now)).toBe('922337203685.4700000');
  expect(xlmAmountFromFiat('922337203685.48', { ...usd, rate: '1.00000000' }, 'USD', now)).toBeUndefined();
});

it('rejects stale, mismatched, future, malformed and sub-stroop fiat conversions', () => {
  expect(xlmAmountFromFiat('10', usd, 'USD', now + 299_999)).toBe('30.0000003');
  expect(xlmAmountFromFiat('10', usd, 'USD', now + 300_000)).toBeUndefined();
  expect(xlmAmountFromFiat('10', usd, 'CNY', now)).toBeUndefined();
  expect(xlmAmountFromFiat('10', { ...usd, updatedAt: now + 60_001 }, 'USD', now)).toBeUndefined();
  expect(xlmAmountFromFiat('10', { ...usd, rate: '0.00000000' }, 'USD', now)).toBeUndefined();
  expect(xlmAmountFromFiat('0.01', { ...usd, rate: '200000.00000001' }, 'USD', now)).toBeUndefined();
  for (const text of ['0', '0.000', '1.999', '0x10', '1e2', '-2', '1,200', ' 2']) {
    expect(xlmAmountFromFiat(text, usd, 'USD', now)).toBeUndefined();
  }
});
