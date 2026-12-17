import Realm from 'realm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openGeneralPreferences,
  RealmGeneralPreferenceStore,
  RealmSecurityPreferenceStore,
} from '../RealmGeneralPreferenceStore';
import { createSecuritySettings, DEFAULT_SECURITY_PREFERENCES } from '@capabilities/application-security/securitySettings';
import type { FresnicaSdkPort } from '@capabilities/ports/FresnicaSdkPort';
import { InMemoryAccountSignerRepository } from '../../memory/InMemoryAccountSignerRepository';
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
it('does not activate reviewed signing when native enrollment completes but Realm consent does not commit', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'reviewed-signing-settings-'));
  const path = join(directory, 'wallet.realm');
  const repository = new InMemoryAccountSignerRepository();
  repository.createSigner({
    id: 'candidate-signer',
    publicKey: 'fixture',
    envelopeJson: 'synthetic-envelope',
    kind: 'protected-software',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const receipt = 'a'.repeat(64);
  const nativeEnrollment = jest.fn(async () => receipt);
  const session = new AbortController().signal;
  let realm = await openGeneralPreferences(path);
  const open = (interrupt: boolean) => {
    const store = new RealmSecurityPreferenceStore(realm);
    return createSecuritySettings({
      repository,
      sdk: { verifyProtectedSignerPassphrase: async () => true } as unknown as FresnicaSdkPort,
      store: {
        load: () => store.load(),
        save: value => {
          if (interrupt) throw new Error('consent-not-committed');
          store.save(value);
        },
      },
      assertOpen: () => {},
      getAccess: () => ({ foreground: true, locked: false }),
      developerMode: () => false,
      applyScreenProtection: async () => {},
      enrollReviewedSigning: nativeEnrollment,
    });
  };
  try {
    const interrupted = open(true);
    await expect(interrupted.update({ biometricTransactionSigning: true }, 'fixture', session, 'fixture'))
      .rejects.toThrow('consent-not-committed');
    expect(nativeEnrollment).toHaveBeenCalledTimes(1);
    interrupted.close();
    realm.close();

    realm = await openGeneralPreferences(path);
    const reopened = open(false);
    expect(reopened.getSnapshot().biometricTransactionSigning).toBe(false);
    await reopened.update({ biometricTransactionSigning: true }, 'fixture', session, 'fixture');
    reopened.close();
    realm.close();

    realm = await openGeneralPreferences(path);
    const durable = open(false);
    expect(durable.getSnapshot()).toMatchObject({
      biometricTransactionSigning: true,
      reviewedSigningEnrollmentReceipt: receipt,
    });
    durable.close();
  } finally {
    if (!realm.isClosed) realm.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
afterAll(() => Realm.shutdown());
