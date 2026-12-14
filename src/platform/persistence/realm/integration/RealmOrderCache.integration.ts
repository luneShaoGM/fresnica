import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Realm from 'realm';
import { openWalletRealm } from '../openWalletRealm';
import { ACCOUNT_ENTITY, ORDER_CACHE_ENTITY, WALLET_REALM_SCHEMAS } from '../schemas';
import { RealmOrderCache } from '../RealmOrderCache';
import { RealmAccountSignerRepository } from '../RealmAccountSignerRepository';
import { createNetworkAccountRepository } from '../../../../capabilities/account/createNetworkAccountRepository';
import { isDeferredMnemonicSigner } from '../../../../capabilities/account/pendingMnemonicDraft';
import type { SignerRecord } from '../../../../capabilities/signer/types';
import { orderCacheKey, type CachedOrders } from '../../../../capabilities/markets/orderCache';
import { account, native, usd } from '../../../stellar/__tests__/marketFixtures';

const partition = { networkId: account.networkId, accountId: account.id, accountAddress: account.address };
const second = { ...partition, accountId: 'second' };
const main = { ...partition, networkId: 'stellar-mainnet' };
const snapshot: CachedOrders = {
  savedAt: 10_000,
  offers: [{ id: '3', seller: account.address, selling: native, buying: usd, amount: '0.0000001', price: { n: 1, d: 3 } }],
};

describe('Realm v16 public SDEX display cache', () => {
  afterAll(() => Realm.shutdown());

  it('opens a real v15 wallet intact, restores scoped snapshots after restart, and clears only the deleted account', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-orders-v16-'));
    const path = join(directory, 'wallet.realm');
    let realm: Realm | undefined;
    try {
      realm = await Realm.open({
        path, schemaVersion: 15, schema: WALLET_REALM_SCHEMAS.filter(row => row.name !== ORDER_CACHE_ENTITY),
      });
      const prior = realm;
      realm.write(() => {
        prior.create(ACCOUNT_ENTITY, account);
        prior.create(ACCOUNT_ENTITY, { ...account, id: second.accountId });
      });
      realm.close();
      realm = await openWalletRealm({ path });
      expect(realm.schemaVersion).toBe(16);
      expect(new RealmAccountSignerRepository(realm).getAccount(account.id)).toEqual(account);
      const cache = new RealmOrderCache(realm);
      expect(cache.read(partition)).toBeUndefined();
      cache.replace(partition, snapshot);
      cache.replace(second, { ...snapshot, offers: [] });
      expect(cache.read(main)).toBeUndefined();
      expect(cache.read({ ...partition, accountAddress: usd.issuer })).toBeUndefined();
      cache.replace(main, snapshot);
      realm.close();

      realm = await openWalletRealm({ path });
      const reopened = new RealmOrderCache(realm);
      expect(reopened.read(partition)).toEqual(snapshot);
      expect(reopened.read(main)).toEqual(snapshot);
      expect(reopened.read(second)).toEqual({ ...snapshot, offers: [] });
      const accounts = new RealmAccountSignerRepository(realm);
      accounts.deleteAccount(account.id);
      expect(accounts.getAccount(account.id)).toBeUndefined();
      expect(reopened.read(partition)).toBeUndefined();
      expect(reopened.read(main)).toBeUndefined();
      expect(reopened.read(second)).toEqual({ ...snapshot, offers: [] });
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('keeps a v15 deferred backup account usable, not confirmed, through the v16 upgrade and restart', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-deferred-v15-to-v16-'));
    const path = join(directory, 'wallet.realm');
    let realm: Realm | undefined;
    const deferred: SignerRecord = {
      id: 'fixture-deferred-signer',
      publicKey: account.address,
      kind: 'protected-software',
      envelopeJson: '{opaque-v15-test-envelope}',
      envelopeRevision: 'fixture-v15',
      recoveryKind: 'mnemonic',
      backupState: 'deferred',
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
    try {
      realm = await Realm.open({
        path, schemaVersion: 15, schema: WALLET_REALM_SCHEMAS.filter(row => row.name !== ORDER_CACHE_ENTITY),
      });
      new RealmAccountSignerRepository(realm).createAccountWithSigner({
        account, signer: deferred, attachedAt: account.createdAt,
      });
      realm.close();

      realm = await openWalletRealm({ path });
      expect(realm.schemaVersion).toBe(16);
      const visible = createNetworkAccountRepository(new RealmAccountSignerRepository(realm), account.networkId, true);
      expect(visible.getAccount(account.id)).toEqual(account);
      expect(visible.isWatchOnly(account.id)).toBe(false);
      expect(visible.listSignersForAccount(account.id)).toEqual([deferred]);
      expect(isDeferredMnemonicSigner(visible.listSignersForAccount(account.id)[0]!)).toBe(true);
      new RealmOrderCache(realm).replace(partition, snapshot);
      realm.close();

      realm = await openWalletRealm({ path });
      const reopened = new RealmAccountSignerRepository(realm);
      expect(reopened.getSigner(deferred.id)).toEqual(deferred);
      expect(new RealmOrderCache(realm).read(partition)).toEqual(snapshot);
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rejects damaged partition metadata and JSON on read and bounds retained partitions', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-orders-bound-'));
    let realm: Realm | undefined;
    try {
      realm = await openWalletRealm({ path: join(directory, 'wallet.realm') });
      const db = realm;
      const cache = new RealmOrderCache(db);
      cache.replace(partition, snapshot);
      const id = orderCacheKey(partition);
      db.write(() => {
        db.create(ORDER_CACHE_ENTITY, { id, offersJson: '{partial' }, true);
      });
      expect(cache.read(partition)).toBeUndefined();
      cache.replace(partition, snapshot);
      db.write(() => {
        db.create(ORDER_CACHE_ENTITY, { id, networkId: 'wrong-net' }, true);
      });
      expect(cache.read(partition)).toBeUndefined();
      for (let i = 0; i < 20; i += 1)
        cache.replace({ ...partition, accountId: String(i) }, { ...snapshot, savedAt: snapshot.savedAt + i + 1 });
      expect(db.objects(ORDER_CACHE_ENTITY)).toHaveLength(16);
      expect(cache.read({ ...partition, accountId: '0' })).toBeUndefined();
      expect(cache.read({ ...partition, accountId: '19' })).toEqual({ ...snapshot, savedAt: snapshot.savedAt + 20 });
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
