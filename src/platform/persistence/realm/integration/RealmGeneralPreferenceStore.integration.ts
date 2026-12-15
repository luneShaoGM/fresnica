import Realm from 'realm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openGeneralPreferences,
  RealmGeneralPreferenceStore,
  RealmSecurityPreferenceStore,
} from '../RealmGeneralPreferenceStore';
import { DEFAULT_SECURITY_PREFERENCES } from '@capabilities/application-security/securitySettings';
import { DEFAULT_GENERAL_PREFERENCES } from '@capabilities/preferences/generalPreferences';
it('persists public preferences across closing/reopening without changing the wallet schema', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'general-settings-'));
  const path = join(directory, 'wallet.realm');
  const favorites = { 'stellar-mainnet': ['USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'] };
  const perAccount = { first: favorites, second: { 'stellar-mainnet': ['XLM'] } };
  let realm = await openGeneralPreferences(path);
  try {
    new RealmGeneralPreferenceStore(realm).save({
      ...DEFAULT_GENERAL_PREFERENCES,
      theme: 'image',
      imagePalette: { primary: '#113355', secondary: '#224466' },
      currency: 'EUR',
      discreetHome: true,
      hideHomeBalances: false,
      favoriteAssetKeys: favorites,
      accountFavoriteAssetKeys: perAccount,
    });
    new RealmSecurityPreferenceStore(realm).save({
      ...DEFAULT_SECURITY_PREFERENCES,
      backgroundTimeoutMs: 60000,
      biometricUnlock: false,
    });
    realm.close();
    realm = await openGeneralPreferences(path);
    expect(new RealmGeneralPreferenceStore(realm).load()).toMatchObject({
      theme: 'image', currency: 'EUR', favoriteAssetKeys: favorites, accountFavoriteAssetKeys: perAccount,
      discreetHome: true, hideHomeBalances: false,
    });
    expect(new RealmSecurityPreferenceStore(realm).load()).toMatchObject({
      backgroundTimeoutMs: 60000,
      biometricUnlock: false,
    });
  } finally {
    realm.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
afterAll(() => Realm.shutdown());
