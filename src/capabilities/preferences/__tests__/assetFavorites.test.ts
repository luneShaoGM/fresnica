import { favoriteAssetKeysForAccount, toggleFavoriteAsset } from '../assetFavorites';
import { createGeneralPreferences, DEFAULT_GENERAL_PREFERENCES } from '../generalPreferences';

const mainnet = 'stellar-mainnet';
const testnet = 'stellar-testnet';
const usdc = { kind: 'credit', code: 'USDC', issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' } as const;
const other = { ...usdc, issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' };
const usdcKey = usdc.code + ':' + usdc.issuer;

const otherKey = other.code + ':' + other.issuer;
const xlm = { kind: 'native' } as const;

it('isolates saved stars by account, network and full asset identity, including after removing and reopening', () => {
  let stored: unknown;
  const store = { load: () => stored, save: (v: unknown) => { stored = JSON.parse(JSON.stringify(v)); } };
  let prefs = createGeneralPreferences(store);
  const read = (id: string, network = mainnet) =>
    favoriteAssetKeysForAccount(prefs.getSnapshot().accountFavoriteAssetKeys, id, network);
  const toggle = (id: string, network: string, asset: typeof usdc | typeof other | typeof xlm) =>
    prefs.update({ accountFavoriteAssetKeys: toggleFavoriteAsset(prefs.getSnapshot().accountFavoriteAssetKeys, id, network, asset) });
  toggle('a', mainnet, usdc);
  expect(read('b')).toEqual([]);
  toggle('b', mainnet, other);
  toggle('a', mainnet, other);
  toggle('a', testnet, xlm);
  expect(read('a')).toEqual([usdcKey, otherKey]);
  toggle('a', mainnet, other);
  prefs = createGeneralPreferences(store);
  expect(read('a')).toEqual([usdcKey]);
  expect(read('b')).toEqual([otherKey]);
  expect(read('a', testnet)).toEqual(['XLM']);
  expect(read('b', testnet)).toEqual([]);
});

it('preserves unowned legacy stars for downgrade without assigning or reviving them', () => {
  let disk: unknown = { ...DEFAULT_GENERAL_PREFERENCES, currency: 'EUR', favoriteAssetKeys: { [mainnet]: [usdcKey] } };
  const store = { load: () => disk, save: (v: unknown) => { disk = JSON.parse(JSON.stringify(v)); } };
  const prefs = createGeneralPreferences(store);
  const update = () => prefs.update({ accountFavoriteAssetKeys: toggleFavoriteAsset(prefs.getSnapshot().accountFavoriteAssetKeys, 'a', mainnet, usdc) });
  expect(favoriteAssetKeysForAccount(prefs.getSnapshot().accountFavoriteAssetKeys, 'a', mainnet)).toEqual([]);
  update();
  update();
  const saved = createGeneralPreferences(store).getSnapshot();
  expect(saved).toMatchObject({ currency: 'EUR', favoriteAssetKeys: { [mainnet]: [usdcKey] } });
  expect(saved.accountFavoriteAssetKeys).toBeUndefined();
  expect(favoriteAssetKeysForAccount(saved.accountFavoriteAssetKeys, 'b', mainnet)).toEqual([]);
});

it('sanitizes malformed data per account, without inheriting object keys or losing other preferences', () => {
  const prefs = createGeneralPreferences({
    load: () => ({
      ...DEFAULT_GENERAL_PREFERENCES, currency: 'EUR',
      accountFavoriteAssetKeys: {
        a: { [mainnet]: ['USDC', usdcKey, usdcKey, 'native', 'XLM'], otherNetwork: [usdcKey] },
        b: false,
      },
    }),
    save: jest.fn(),
  }).getSnapshot();
  expect(prefs.currency).toBe('EUR');
  expect(favoriteAssetKeysForAccount(prefs.accountFavoriteAssetKeys, 'a', mainnet)).toEqual([usdcKey, 'XLM']);
  expect(favoriteAssetKeysForAccount(prefs.accountFavoriteAssetKeys, 'a', 'otherNetwork')).toEqual([]);
  expect(favoriteAssetKeysForAccount(prefs.accountFavoriteAssetKeys, '__proto__', mainnet)).toEqual([]);
  expect(favoriteAssetKeysForAccount(prefs.accountFavoriteAssetKeys, 'b', mainnet)).toEqual([]);
});

it('does not publish a favorite if local save fails', () => {
  const prefs = createGeneralPreferences({ load: () => undefined, save: () => { throw new Error('disk'); } });
  const notify = jest.fn();
  prefs.subscribe(notify);
  expect(() => prefs.update({ accountFavoriteAssetKeys: toggleFavoriteAsset(undefined, 'a', mainnet, usdc) })).toThrow('disk');
  expect(prefs.getSnapshot().accountFavoriteAssetKeys).toBeUndefined();
  expect(notify).not.toHaveBeenCalled();
});
