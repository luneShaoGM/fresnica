import vectors from '../../../../spec/test-vectors/sdex-v1.json';
import { offerLiabilities, offerOperation, preflightOffer, rationalPrice } from '../offerPolicy';
import { stroops } from '../../stellar/classicAmounts';
import { state, native, usd, address } from '@platform/stellar/__tests__/marketFixtures';
const ledger = { baseFeeStroops: 100, baseReserveStroops: 5000000 };
describe('Fresnica SDEX exact price and liability rules', () => {
  it.each(vectors.price_rationalization)('$name', row => expect(rationalPrice(row.requested)).toEqual(row.expected));
  it.each(vectors.offer_liabilities)('$name', row => {
    expect(offerLiabilities(row.side as 'buy' | 'sell', row.amount, row.price_r)).toEqual({
      selling: stroops(row.expected.selling),
      buying: stroops(row.expected.buying),
    });
  });
  it.each(['buy', 'sell'] as const)('preserves both user amounts for a %s with a repeating limit', side => {
    const operation = offerOperation({
      kind: 'offer', action: 'create', base: native, counter: usd, side, amount: '3', counterAmount: '1',
    });
    expect(operation).toMatchObject({
      type: side, amount: '3.0000000', price: { n: 1, d: 3 }, offerId: '0',
      selling: side === 'buy' ? usd : native,
      buying: side === 'buy' ? native : usd,
    });
    expect(offerLiabilities(operation.type, operation.amount, operation.price)).toEqual({
      selling: stroops(side === 'buy' ? '1' : '3'),
      buying: stroops(side === 'buy' ? '3' : '1'),
    });
  });
  it('does not round a limit that cannot be encoded from the two exact amounts', () => {
    expect(() => offerOperation({
      kind: 'offer', action: 'create', base: native, counter: usd, side: 'sell',
      amount: '1', counterAmount: '2147.4836471',
    })).toThrow('order_amount_ratio_out_of_range');
  });
  it.each(['0', '0.00000001', '1e2', '1/3'])('rejects an invalid counter quantity: %s', counterAmount => {
    expect(() => offerOperation({
      kind: 'offer', action: 'create', base: native, counter: usd, side: 'sell', amount: '1', counterAmount,
    })).toThrow('invalid_request');
  });
  it('requires potential entry reserve even when a tiny offer has zero effective liabilities', () => {
    const account = {
      ...state,
      subentryCount: 0,
      balances: state.balances.map(line => (line.kind === 'native' ? { ...line, balance: '1.00001' } : line)),
    };
    expect(() =>
      preflightOffer(
        account,
        { type: 'sell', selling: native, buying: usd, amount: '0.0000001', price: { n: 1, d: 2 }, offerId: '0' },
        ledger,
      ),
    ).toThrow('insufficient_fee');
  });
  it('replacement releases old liabilities before fee and replacement checks', () => {
    const account = {
      ...state,
      subentryCount: 0,
      balances: state.balances.map(line =>
        line.kind === 'native'
          ? { ...line, balance: '11', sellingLiabilities: '10' }
          : line.kind === 'credit'
            ? { ...line, buyingLiabilities: '5' }
            : line,
      ),
    };
    const old = { id: '12', seller: address, selling: native, buying: usd, amount: '10', price: { n: 1, d: 2 } };
    expect(() =>
      preflightOffer(
        account,
        { type: 'sell', selling: native, buying: usd, amount: '9', price: { n: 1, d: 2 }, offerId: '12' },
        ledger,
        old,
      ),
    ).not.toThrow();
  });
  it('allows cancel with revoked authorization while blocking new orders', () => {
    const account = {
      ...state,
      balances: state.balances.map(line => (line.kind === 'credit' ? { ...line, isAuthorized: false } : line)),
    };
    const op = {
      type: 'sell' as const,
      selling: native,
      buying: usd,
      amount: '0',
      price: { n: 1, d: 2 },
      offerId: '12',
    };
    expect(() => preflightOffer(account, op, ledger)).not.toThrow();
    expect(() => preflightOffer(account, { ...op, amount: '1' }, ledger)).toThrow('not_authorized');
  });
});
