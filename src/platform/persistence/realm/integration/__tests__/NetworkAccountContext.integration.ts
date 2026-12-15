import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Realm from 'realm';
import { createNetworkAccountRepository } from '../../../../../capabilities/account/createNetworkAccountRepository';
import { deleteLocalAccount } from '../../../../../capabilities/account/deleteLocalAccount';
import { createWalletSelectionPreferences } from '../../../../../app/createWalletSelectionPreferences';
import { selectSavedPendingAccount } from '../../../../../app/navigation/accountSelection';
import type { AccountRecord } from '../../../../../capabilities/account/types';
import { openWalletRealm } from '../../openWalletRealm';
import { RealmAccountSignerRepository } from '../../RealmAccountSignerRepository';
import { RealmDefaultAccountPreferenceStore } from '../../RealmDefaultAccountPreferenceStore';
import { RealmBalanceCacheRepository } from '../../RealmBalanceCacheRepository';
import { RealmClaimableCacheStore } from '../../RealmClaimableCacheStore';
import { RealmContractAssetStore } from '../../RealmContractAssetStore';
import { RealmDappPermissionStore } from '../../RealmDappPermissionStore';
import { RealmHistoryCacheRepository } from '../../RealmHistoryCacheRepository';
import { RealmPendingSubmissionRepository } from '../../RealmPendingSubmissionRepository';

const main = 'stellar-mainnet';
const test = 'stellar-testnet';
const now = new Date('2026-10-29T00:00:00Z');
const account: AccountRecord = {
  id: 'wallet',
  address: 'GADDRESS',
  identityKind: 'classic',
  networkId: main,
  label: 'Original',
  sortOrder: 0,
  hidden: false,
  createdAt: now,
  updatedAt: now,
};
afterAll(() => Realm.shutdown());
describe('persisted identity and per-network runtime contexts', () => {
  it('rolls back a failed pending-account selection across reopen and commits a retry atomically', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-pending-selection-'));
    const path = join(directory, 'wallet.realm');
    const pending = { ...account, id: 'draft', address: 'GDRAFT', sortOrder: 1 };
    const draft = { accountId: pending.id, signerId: 'draft-key', signerPublicKey: pending.address };
    const open = async () => {
      const realm = await openWalletRealm({ path });
      const records = new RealmAccountSignerRepository(realm);
      const repository = createNetworkAccountRepository(records, test);
      const usableRepository = createNetworkAccountRepository(records, test, true);
      const store = new RealmDefaultAccountPreferenceStore(realm);
      const preferences = createWalletSelectionPreferences(store, usableRepository);
      const select = () => selectSavedPendingAccount(draft, {
        repository, usableRepository, networkId: test, preferences, now, write: commit => realm.write(commit),
      });
      return { realm, records, usableRepository, preferences, store, select };
    };
    let f = await open();
    try {
      for (const row of [account, pending]) {
        f.records.createAccountWithSigner({
          account: row,
          signer: {
            id: row.id + '-key', publicKey: row.address, kind: 'protected-software', recoveryKind: 'mnemonic',
            envelopeJson: '{opaque-fixture}', backupState: row === account ? 'confirmed' : 'pending',
            createdAt: now, updatedAt: now,
          },
          attachedAt: now,
        });
      }
      f.preferences.setDefaultAccountId(test, account.id);
      const save = f.preferences.setDefaultAccountId;
      jest.spyOn(f.preferences, 'setDefaultAccountId').mockImplementationOnce((networkId, id) => {
        save(networkId, id);
        throw new Error('preference-write-failed');
      });
      expect(f.select).toThrow('preference-write-failed');
      const expectQuarantined = () => {
        expect(f.records.getSigner(draft.signerId)?.backupState).toBe('pending');
        expect(f.usableRepository.getSigner(draft.signerId)).toBeUndefined();
        expect(f.usableRepository.getAccount(draft.accountId)).toBeUndefined();
        expect(f.store.getDefaultAccountId('classic-wallet-selection')).toBe(account.id);
      };
      expectQuarantined();
      f.realm.close();
      f = await open();
      expectQuarantined();
      expect(f.select().map(row => row.id)).toEqual([account.id, pending.id]);
      f.realm.close();
      f = await open();
      expect(f.usableRepository.getSigner(draft.signerId)?.backupState).toBe('deferred');
      expect(f.preferences.getDefaultAccountId(test)).toBe(pending.id);
      expect(f.preferences.getDefaultAccountId(main)).toBe(pending.id);
    } finally {
      f.realm.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('reopens existing records, metadata, selection, signer references and separate caches without migrating identity', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-network-context-'));
    const path = join(directory, 'wallet.realm');
    let realm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    try {
      realm = await openWalletRealm({ path });
      let records = new RealmAccountSignerRepository(realm);
      records.createAccountWithSigner({
        account,
        signer: {
          id: 'signer',
          publicKey: account.address,
          kind: 'protected-software',
          envelopeJson: '{opaque-fixture}',
          createdAt: now,
          updatedAt: now,
        },
        attachedAt: now,
      });
      records.createAccount({ ...account, id: 'legacy', networkId: test, label: 'Legacy', hidden: true });
      let view = createNetworkAccountRepository(records, test);
      view.attachSigner('legacy', 'signer', now);
      view.setAccountLabel(account.id, 'Renamed', now);
      createWalletSelectionPreferences(new RealmDefaultAccountPreferenceStore(realm), view).setDefaultAccountId(
        test,
        account.id,
      );
      const cache = new RealmBalanceCacheRepository(realm);
      for (const networkId of [main, test])
        cache.replaceSnapshot(
          { networkId, accountAddress: account.address },
          {
            schemaVersion: 1,
            lastSuccessfulUpdateAt: now,
            balance:
              networkId === test
                ? { status: 'inactive', address: account.address }
                : {
                    status: 'active',
                    address: account.address,
                    balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '23' }],
                    hiddenLiquidityPoolShareCount: 0,
                  },
          },
        );
      realm.close();
      realm = await openWalletRealm({ path });
      records = new RealmAccountSignerRepository(realm);
      view = createNetworkAccountRepository(records, test);
      expect(records.getAccount(account.id)).toEqual({ ...account, label: 'Renamed' });
      expect(records.getAccount('legacy')).toMatchObject({ networkId: test, label: 'Legacy', hidden: true });
      expect(view.getAccount(account.id)).toMatchObject({ id: account.id, networkId: test, label: 'Renamed' });
      expect(records.listAccounts()).toHaveLength(2);
      expect(records.listSigners()).toHaveLength(1);
      expect(view.listSignersForAccount('legacy')[0].id).toBe('signer');
      const mainView = createNetworkAccountRepository(records, main);
      expect(
        createWalletSelectionPreferences(new RealmDefaultAccountPreferenceStore(realm), mainView).getDefaultAccountId(
          main,
        ),
      ).toBe(account.id);
      expect(
        new RealmBalanceCacheRepository(realm).getSnapshot({ networkId: main, accountAddress: account.address })
          ?.balance.status,
      ).toBe('active');
      expect(
        new RealmBalanceCacheRepository(realm).getSnapshot({ networkId: test, accountAddress: account.address })
          ?.balance.status,
      ).toBe('inactive');
      view.deleteAccount('legacy');
      expect(records.getSigner('signer')).toBeDefined();
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it('blocks removal for another network pending hash, then removes both caches without destroying a shared signer', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-network-delete-'));
    let realm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    try {
      realm = await openWalletRealm({ path: join(directory, 'wallet.realm') });
      const records = new RealmAccountSignerRepository(realm);
      records.createAccountWithSigner({
        account,
        signer: { id: 'shared', publicKey: account.address, kind: 'external', createdAt: now, updatedAt: now },
        attachedAt: now,
      });
      records.createAccount({ ...account, id: 'other', address: 'GOTHER' });
      records.attachSigner('other', 'shared', now);
      const view = createNetworkAccountRepository(records, test);
      const pendingSubmissions = new RealmPendingSubmissionRepository(realm);
      pendingSubmissions.create({
        id: `${main}:original-hash`,
        networkId: main,
        accountId: account.id,
        sourceAddress: account.address,
        transactionHash: 'original-hash',
        intentKind: 'payment',
        intentKey: 'intent',
        state: 'uncertain',
        createdAt: now,
        updatedAt: now,
      });
      const balanceCache = new RealmBalanceCacheRepository(realm);
      for (const networkId of [main, test])
        balanceCache.replaceSnapshot(
          { networkId, accountAddress: account.address },
          { schemaVersion: 1, lastSuccessfulUpdateAt: now, balance: { status: 'inactive', address: account.address } },
        );
      const deps = {
        repository: view,
        pendingSubmissions,
        balanceCache,
        historyCache: new RealmHistoryCacheRepository(realm),
        claimableCache: new RealmClaimableCacheStore(realm),
        contractAssets: new RealmContractAssetStore(realm),
        dappPermissions: new RealmDappPermissionStore(realm),
        cacheNetworkIds: [main, test],
      };
      expect(() => deleteLocalAccount(deps, account.id)).toThrow('account-delete-blocked-by-pending-submission');
      expect(pendingSubmissions.get(main, 'original-hash')?.state).toBe('uncertain');
      pendingSubmissions.recordOutcome(pendingSubmissions.get(main, 'original-hash')!, { status: 'confirmed', transactionHash: 'original-hash' }, now);
      deleteLocalAccount(deps, account.id);
      expect(records.getAccount(account.id)).toBeUndefined();
      expect(records.getSigner('shared')).toBeDefined();
      for (const networkId of [main, test])
        expect(balanceCache.getSnapshot({ networkId, accountAddress: account.address })).toBeUndefined();
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
