import { assetSelectionKey, matchesAssetSearch, nativeAssetFirst, preferredCounterAsset, sendAssetAvailability, sendSelectableBalances } from '../assetSelection';
const native = { kind: 'native', code: 'XLM' } as const;
const usd = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
it('searches code and issuer case-insensitively and preserves issuer identity', () => {
  expect(matchesAssetSearch(usd, ' usd ')).toBe(true);
  expect(matchesAssetSearch(usd, 'gissuer')).toBe(true);
  expect(matchesAssetSearch(native, 'xlm')).toBe(true);
  expect(matchesAssetSearch(usd, 'EUR')).toBe(false);
  expect(matchesAssetSearch(usd, '  ')).toBe(true);
  expect(assetSelectionKey(usd)).not.toBe(assetSelectionKey({ ...usd, issuer: 'GOTHER' }));
});
it('shows positive restricted rows with a reason but does not make them sendable', () => {
  const line = { asset: usd, balance: '922337203685.4775806', sellingLiabilities: '922337203685.4775805', isAuthorized: true };
  expect(sendAssetAvailability(line)).toEqual({ available: '0.0000001', blockedReason: undefined });
  expect(sendAssetAvailability({ ...line, isAuthorized: false, isAuthorizedToMaintainLiabilities: true })).toEqual({
    available: '0.0000001', blockedReason: 'maintain-liabilities',
  });
  expect(sendAssetAvailability({ asset: usd, balance: '2' })).toEqual({ available: undefined, blockedReason: 'unknown' });
  expect(sendSelectableBalances([line, { asset: usd, balance: '1e3' }])).toEqual([line]);
});
it('keeps native and positive credit balances, including the smallest unit', () => {
  const lines = [
    { asset: native, balance: '0' },
    { asset: usd, balance: '0.0000001' },
    { asset: { ...usd, issuer: 'GZERO' }, balance: '0.0000000' },
  ];
  expect(sendSelectableBalances(lines)).toEqual(lines.slice(0, 2));
});

it('places only ledger-native XLM first, without reordering issued choices', () => {
  const issuedXlm = { ...usd, code: 'XLM' };
  const issued = [issuedXlm, usd];
  expect(nativeAssetFirst(issued, asset => asset)).toBe(issued);
  expect(nativeAssetFirst([issuedXlm, usd, native], asset => asset)).toEqual([native, issuedXlm, usd]);
});

describe('new pair second asset defaults', () => {
  const main = { kind: 'credit', code: 'USDC', issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' } as const;
  const test = { ...main, issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' };
  const copy = { ...main, issuer: 'GANOTHER' };
  const choices = [native, copy, usd, test, main];
  const favorites = ['USD:GISSUER', 'USDC:GMISSING'];

  it('prefers only Circle USDC on the active network, ahead of favorites or lookalikes', () => {
    expect(preferredCounterAsset(choices, native, 'stellar-mainnet', favorites)).toBe(main);
    expect(preferredCounterAsset(choices, native, 'stellar-testnet', favorites)).toBe(test);
    expect(preferredCounterAsset(choices, native, 'another-network', favorites)).toBe(usd);
    expect(preferredCounterAsset([native, copy, test, usd], native, 'stellar-mainnet', favorites)).toBe(usd);
  });

  it('excludes the full selected identity, ignores missing favorites and uses stable candidate order', () => {
    expect(preferredCounterAsset(choices, main, 'stellar-mainnet', favorites)).toBe(usd);
    expect(preferredCounterAsset([native, usd, copy], native, 'stellar-mainnet', ['USDC:GMISSING'])).toBe(usd);
    expect(preferredCounterAsset([native, native], native, 'stellar-mainnet', favorites)).toBeUndefined();
    expect(preferredCounterAsset([], usd, 'stellar-testnet', favorites)).toBeUndefined();
  });
});
