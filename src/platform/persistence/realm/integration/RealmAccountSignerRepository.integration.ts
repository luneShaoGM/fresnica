import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Realm from 'realm';
import { createNetworkAccountRepository } from '../../../../capabilities/account/createNetworkAccountRepository';
import { findDeferredMnemonicBackup, findPendingMnemonicDraft } from '../../../../capabilities/account/pendingMnemonicDraft';
import type { AccountRecord } from '../../../../capabilities/account/types';
import type { SignerRecord } from '../../../../capabilities/signer/types';
import type { PendingSubmissionRecord } from '../../../../capabilities/transaction/pendingSubmission';
import { reconcilePendingSubmissions } from '../../../../capabilities/transaction/reconcilePendingSubmissions';
import { runAccountSignerRepositoryContract } from '../../__tests__/repositoryContract';
import { RealmAccountSignerRepository } from '../RealmAccountSignerRepository';
import { RealmDefaultAccountPreferenceStore } from '../RealmDefaultAccountPreferenceStore';
import { RealmLocalePreferenceStore } from '../RealmLocalePreferenceStore';
import { RealmPendingSubmissionRepository } from '../RealmPendingSubmissionRepository';
import { createRealmRecordId } from '../createRealmRecordId';
import { openWalletRealm } from '../openWalletRealm';
import {
  ACCOUNT_SCHEMA,
  ACCOUNT_SIGNER_REFERENCE_SCHEMA,
  LOCALE_PREFERENCE_SCHEMA,
  PENDING_SUBMISSION_SCHEMA,
  SIGNER_SCHEMA,
} from '../schemas';

const now = new Date('2026-08-28T00:00:00.000Z');

afterAll(() => {
  Realm.shutdown();
});

function account(id: string): AccountRecord {
  return {
    id,
    address: `G${id}`,
    identityKind: 'classic',
    networkId: 'stellar-testnet',
    label: id,
    sortOrder: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

function signer(id: string): SignerRecord {
  return {
    id,
    publicKey: `G${id}`,
    kind: 'protected-software',
    envelopeJson: '{opaque-envelope}',
    envelopeRevision: 'rev-1',
    recoveryKind: 'mnemonic',
    backupState: 'confirmed',
    createdAt: now,
    updatedAt: now,
  };
}

describe('Realm record id generation', () => {
  it('generates unique ObjectId strings', () => {
    const first = createRealmRecordId();
    const second = createRealmRecordId();

    expect(first).toMatch(/^[0-9a-f]{24}$/);
    expect(second).toMatch(/^[0-9a-f]{24}$/);
    expect(second).not.toBe(first);
  });
});

describe('RealmAccountSignerRepository contract', () => {
  let directory: string;
  let realm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
  let repository: RealmAccountSignerRepository | undefined;

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-contract-'));
    realm = await openWalletRealm({ path: join(directory, 'wallet.realm') });
    repository = new RealmAccountSignerRepository(realm);
  });

  afterEach(() => {
    realm?.close();
    repository = undefined;
    realm = undefined;
    rmSync(directory, { recursive: true, force: true });
  });

  it('reuses address membership and refreshes it immediately after account creation or deletion', () => {
    if (!repository) throw new Error('realm-repository-not-open');
    const mainnet = 'stellar-mainnet';
    const owned = account('owned');
    const list = jest.spyOn(repository, 'listAccounts');

    expect(repository.findAccountIdByAddress(owned.address, mainnet)).toBeUndefined();
    expect(repository.findAccountIdByAddress(owned.address, mainnet)).toBeUndefined();
    expect(list).toHaveBeenCalledTimes(1);

    repository.createAccount(owned);
    expect(repository.findAccountIdByAddress(owned.address, mainnet)).toBe(owned.id);
    repository.setAccountLabel(owned.id, 'renamed', now);
    expect(repository.findAccountIdByAddress(owned.address, mainnet)).toBe(owned.id);
    expect(list).toHaveBeenCalledTimes(2);

    repository.deleteAccount(owned.id);
    expect(repository.findAccountIdByAddress(owned.address, mainnet)).toBeUndefined();
    expect(list).toHaveBeenCalledTimes(3);
  });

  it('atomically discards only a pending draft and leaves other accounts and orphan signers untouched', () => {
    if (!repository || !realm) throw new Error('realm-repository-not-open');
    const pending = account('draft');
    const pendingSigner: SignerRecord = { ...signer('draft'), backupState: 'pending' };
    repository.createAccountWithSigner({ account: pending, signer: pendingSigner, attachedAt: now });
    repository.createAccountWithSigner({ account: account('original'), signer: signer('original'), attachedAt: now });
    repository.createSigner(signer('unrelated-orphan'));
    expect(() => repository!.discardPendingMnemonicDraft(pending.id, pendingSigner.id, 'wrong-envelope'))
      .toThrow('pending-draft-not-discardable');

    const submissions = new RealmPendingSubmissionRepository(realm);
    submissions.create({
      id: 'stellar-testnet:pending-hash', networkId: 'stellar-testnet', accountId: pending.id,
      sourceAddress: pending.address, transactionHash: 'pending-hash', intentKind: 'payment',
      intentKey: 'draft-test', state: 'uncertain', createdAt: now, updatedAt: now,
    });
    expect(() => repository!.discardPendingMnemonicDraft(pending.id, pendingSigner.id, pendingSigner.envelopeJson!))
      .toThrow('account-delete-blocked-by-pending-submission');
    expect(repository.getSigner(pendingSigner.id)).toEqual(pendingSigner);
    submissions.recordOutcome(submissions.get('stellar-testnet', 'pending-hash')!, { status: 'rejected', transactionHash: 'pending-hash' }, now);
    repository.discardPendingMnemonicDraft(pending.id, pendingSigner.id, pendingSigner.envelopeJson!);
    expect(repository.getAccount(pending.id)).toBeUndefined();
    expect(repository.getSigner(pendingSigner.id)).toBeUndefined();
    expect(repository.getAccount('original')).toEqual(account('original'));
    expect(repository.getSigner('original')).toEqual(signer('original'));
    expect(repository.getSigner('unrelated-orphan')).toEqual(signer('unrelated-orphan'));
  });

  runAccountSignerRepositoryContract(() => {
    if (!repository) {
      throw new Error('realm-repository-not-open');
    }
    return repository;
  });
});

describe('RealmAccountSignerRepository restart integration', () => {
  it('round-trips the deferred state without permitting unfinished draft discard', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-deferred-backup-'));
    const path = join(directory, 'wallet.realm');
    let realm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const record = account('deferred');
    const saved = { ...signer(record.id), backupState: 'deferred' as const };
    try {
      realm = await openWalletRealm({ path });
      new RealmAccountSignerRepository(realm).createAccountWithSigner({ account: record, signer: saved, attachedAt: now });
      realm.close();
      realm = undefined;
      realm = await openWalletRealm({ path });
      const reopened = new RealmAccountSignerRepository(realm);
      expect(reopened.listAccounts()).toEqual([record]);
      expect(findPendingMnemonicDraft(reopened)).toBeUndefined();
      expect(reopened.getSigner(saved.id)).toEqual(saved);
      expect(reopened.isWatchOnly(record.id)).toBe(false);
      expect(() => reopened.discardPendingMnemonicDraft(record.id, saved.id, saved.envelopeJson!))
        .toThrow('pending-draft-not-discardable');
      expect(reopened.getAccount(record.id)).toEqual(record);
      const selectable = createNetworkAccountRepository(reopened, record.networkId, true);
      expect(selectable.listAccounts()).toEqual([record]);
      expect(selectable.listSignersForAccount(record.id)).toEqual([saved]);
      expect(findDeferredMnemonicBackup(selectable, record)).toEqual({
        accountId: record.id, signerId: saved.id, signerPublicKey: saved.publicKey,
      });

      // Completing verification only changes the backup marker, not the key or its account link.
      const verifiedAt = new Date(now.getTime() + 1000);
      reopened.setSignerBackupState(saved.id, 'confirmed', verifiedAt);
      realm.close();
      realm = undefined;
      realm = await openWalletRealm({ path });
      const verified = new RealmAccountSignerRepository(realm);
      expect(verified.getAccount(record.id)).toEqual(record);
      expect(verified.listSignersForAccount(record.id)).toEqual([
        { ...saved, backupState: 'confirmed', updatedAt: verifiedAt },
      ]);
      expect(findDeferredMnemonicBackup(verified, record)).toBeUndefined();
      expect(verified.listAccounts()).toEqual([record]);
      expect(findPendingMnemonicDraft(verified)).toBeUndefined();
    } finally {
      realm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it('persists relationships across close/reopen and preserves shared signer cleanup semantics', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-restart-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;

    try {
      activeRealm = await openWalletRealm({ path });
      const firstRepository = new RealmAccountSignerRepository(activeRealm);
      firstRepository.createAccount(account('account-a'));
      firstRepository.createAccount(account('account-b'));
      firstRepository.createSigner(signer('shared'));
      firstRepository.attachSigner('account-a', 'shared', now);
      firstRepository.attachSigner('account-b', 'shared', now);
      const renamedAt = new Date('2026-09-11T00:00:00.000Z');
      firstRepository.setAccountLabel('account-a', 'Primary wallet', renamedAt);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      const reopenedRepository = new RealmAccountSignerRepository(activeRealm);

      expect(reopenedRepository.getAccount('account-a')).toEqual({
        ...account('account-a'),
        label: 'Primary wallet',
        updatedAt: renamedAt,
      });
      expect(reopenedRepository.getAccount('account-b')).toEqual(account('account-b'));
      expect(reopenedRepository.getSigner('shared')).toEqual(signer('shared'));
      expect(reopenedRepository.isWatchOnly('account-a')).toBe(false);
      expect(reopenedRepository.isWatchOnly('account-b')).toBe(false);

      reopenedRepository.deleteAccount('account-a');
      expect(reopenedRepository.getSigner('shared')).toBeDefined();
      expect(reopenedRepository.isWatchOnly('account-b')).toBe(false);

      reopenedRepository.detachSigner('account-b', 'shared');
      expect(reopenedRepository.isWatchOnly('account-b')).toBe(true);
      expect(reopenedRepository.getSigner('shared')).toBeUndefined();
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('RealmPendingSubmissionRepository restart integration', () => {
  it('persists public recovery metadata and preserves the duplicate guard after reopen', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-pending-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:transaction-hash',
      networkId: 'stellar-testnet',
      accountId: 'account-1',
      sourceAddress: 'GSOURCE',
      transactionHash: 'transaction-hash',
      intentKind: 'trustline',
      intentKey: '["trustline","USD","GISSUER","add"]',
      state: 'uncertain',
      createdAt: now,
      updatedAt: now,
    };

    try {
      activeRealm = await openWalletRealm({ path });
      new RealmPendingSubmissionRepository(activeRealm).create(pending);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      const reopened = new RealmPendingSubmissionRepository(activeRealm);

      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toEqual(pending);

      expect(() =>
        reopened.create({
          ...pending,
          id: 'stellar-testnet:replacement-hash',
          transactionHash: 'replacement-hash',
        }),
      ).toThrow('pending-submission-intent-blocked');

      const checkedAt = new Date('2026-09-10T00:02:00.000Z');
      reopened.recordOutcome(pending, { status: 'rejected', transactionHash: pending.transactionHash, resultCode: 'tx_bad_seq' }, checkedAt);
      expect(reopened.listUnresolved()).toEqual([]);
      expect(reopened.get(pending.networkId, pending.transactionHash)).toMatchObject({
        state: 'rejected',
        lastCheckedAt: checkedAt,
        resultCode: 'tx_bad_seq',
      });
      expect(reopened.listByAccount(pending.networkId, pending.accountId, 'trustline')).toEqual([
        expect.objectContaining({ state: 'rejected', transactionHash: pending.transactionHash }),
      ]);
      expect(reopened.listByAccount(pending.networkId, 'other-account', 'trustline')).toEqual([]);
      expect(reopened.listByAccount(pending.networkId, pending.accountId, 'path-payment')).toEqual([]);
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('Realm pending-submission reconciliation recovery', () => {
  it.each(['confirmed', 'ledger-rejected', 'submission-rejected'] as const)('resolves evidence for %s after reopening', async kind => {
    const state = kind === 'confirmed' ? 'confirmed' : 'rejected';
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-finality-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const transactionHash = 'same-hash';
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:same-hash',
      networkId: 'stellar-testnet',
      accountId: 'account-1',
      sourceAddress: 'GSOURCE',
      transactionHash,
      intentKind: 'payment',
      intentKey: 'intent-1',
      state: 'submitting',
      createdAt: now,
      updatedAt: now,
    };
    const other = { ...pending, networkId: 'stellar-mainnet', id: 'stellar-mainnet:same-hash' };
    const confirmed = { status: 'confirmed', transactionHash, ledger: 77 } as const;
    const rejected = { status: 'rejected', transactionHash, resultCode: 'tx_bad_seq',
      ...(kind === 'ledger-rejected' ? { ledger: 77 } : {}),
    } as const;
    const outcome = state === 'confirmed' ? confirmed : rejected;
    const opposite = state === 'confirmed' ? rejected : confirmed;
    const checkedAt = new Date('2026-09-10T00:01:00Z');
    try {
      activeRealm = await openWalletRealm({ path });
      const writer = new RealmPendingSubmissionRepository(activeRealm);
      writer.create(pending);
      writer.create(other);
      const original = writer.recordOutcome(pending, outcome, checkedAt);
      expect(original).toMatchObject({ state, lastCheckedAt: checkedAt });
      activeRealm.close();

      activeRealm = await openWalletRealm({ path });
      const reopened = new RealmPendingSubmissionRepository(activeRealm);
      const late = new Date('2026-09-10T00:02:00Z');
      expect(() => reopened.recordOutcome({ ...pending, accountId: 'other' }, outcome, late))
        .toThrow('pending-submission-identity-mismatch');
      expect(reopened.recordOutcome(pending, { status: 'still-unknown', transactionHash }, late)).toEqual(original);
      expect(reopened.recordOutcome(pending, { status: state, transactionHash }, late)).toEqual(original);
      const final = reopened.recordOutcome(pending, opposite, late);
      if (kind === 'submission-rejected') {
        expect(final).toMatchObject({ state: 'confirmed', ledger: 77, lastCheckedAt: late });
        expect(final.resultCode).toBeUndefined();
      } else {
        expect(final).toEqual(original);
      }
      activeRealm.close();

      activeRealm = await openWalletRealm({ path });
      const finalStore = new RealmPendingSubmissionRepository(activeRealm);
      expect(finalStore.get(pending.networkId, transactionHash)).toEqual(final);
      expect(finalStore.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toBeUndefined();
      expect(finalStore.listUnresolved()).toEqual([other]);
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('keeps a long-unknown intent blocking across restart until the original hash is confirmed', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-long-unknown-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const createdAt = new Date('2020-01-01T00:00:00.000Z');
    const checkedAt = new Date('2036-01-01T00:00:00.000Z');
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:long-unknown-hash',
      networkId: 'stellar-testnet',
      accountId: 'account-long-unknown',
      sourceAddress: 'GSOURCE',
      transactionHash: 'long-unknown-hash',
      intentKind: 'payment',
      intentKey: '["payment","GDESTINATION","1.0000000"]',
      state: 'uncertain',
      createdAt,
      updatedAt: createdAt,
    };

    try {
      activeRealm = await openWalletRealm({ path });
      new RealmPendingSubmissionRepository(activeRealm).create(pending);
      activeRealm.close();
      activeRealm = undefined;
      activeRealm = await openWalletRealm({ path });
      let reopened = new RealmPendingSubmissionRepository(activeRealm);
      await reconcilePendingSubmissions({
        gateway: {
          loadTransactionOutcome: jest.fn().mockResolvedValue({
            status: 'still-unknown',
            transactionHash: pending.transactionHash,
          }),
        },
        repository: reopened,
        readInvalidation: { invalidate: jest.fn() },
        networkId: pending.networkId,
        now: () => checkedAt,
      });

      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toMatchObject({
        state: 'uncertain',
        lastCheckedAt: checkedAt,
      });
      expect(() =>
        reopened.create({
          ...pending,
          id: 'stellar-testnet:replacement-hash',
          transactionHash: 'replacement-hash',
          createdAt: checkedAt,
          updatedAt: checkedAt,
        }),
      ).toThrow('pending-submission-intent-blocked');
      activeRealm.close();
      activeRealm = undefined;
      activeRealm = await openWalletRealm({ path });
      reopened = new RealmPendingSubmissionRepository(activeRealm);
      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toBeDefined();

      await reconcilePendingSubmissions({
        gateway: {
          loadTransactionOutcome: jest.fn().mockResolvedValue({
            status: 'confirmed',
            transactionHash: pending.transactionHash,
            ledger: 9001,
          }),
        },
        repository: reopened,
        readInvalidation: { invalidate: jest.fn() },
        networkId: pending.networkId,
        now: () => new Date('2036-01-01T00:01:00.000Z'),
      });
      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toBeUndefined();
      expect(reopened.get(pending.networkId, pending.transactionHash)).toMatchObject({
        state: 'confirmed',
        ledger: 9001,
      });
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it('releases a restarted pending intent only after a deterministic rejected outcome is observed', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-rejected-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:rejected-hash',
      networkId: 'stellar-testnet',
      accountId: 'account-rejected',
      sourceAddress: 'GSOURCE',
      transactionHash: 'rejected-hash',
      intentKind: 'trustline',
      intentKey: '["trustline","remove","USD","GISSUER","limit:none"]',
      state: 'uncertain',
      createdAt: now,
      updatedAt: now,
    };

    try {
      activeRealm = await openWalletRealm({ path });
      new RealmPendingSubmissionRepository(activeRealm).create(pending);
      activeRealm.close();
      activeRealm = undefined;
      activeRealm = await openWalletRealm({ path });
      const reopened = new RealmPendingSubmissionRepository(activeRealm);
      await reconcilePendingSubmissions({
        gateway: {
          loadTransactionOutcome: jest.fn().mockResolvedValue({
            status: 'rejected',
            transactionHash: pending.transactionHash,
            resultCode: 'tx_bad_seq',
          }),
        },
        repository: reopened,
        readInvalidation: { invalidate: jest.fn() },
        networkId: pending.networkId,
        now: () => new Date('2026-09-10T00:03:00.000Z'),
      });

      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toBeUndefined();
      expect(reopened.get(pending.networkId, pending.transactionHash)).toMatchObject({
        state: 'rejected',
        resultCode: 'tx_bad_seq',
      });
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('Realm schema v2 to v5 migration', () => {
  it('preserves existing wallet records while adding newer top-level persistence entities', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-v2-migration-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Realm | undefined;

    try {
      activeRealm = await Realm.open({
        path,
        schema: [ACCOUNT_SCHEMA, SIGNER_SCHEMA, ACCOUNT_SIGNER_REFERENCE_SCHEMA, LOCALE_PREFERENCE_SCHEMA],
        schemaVersion: 2,
      });
      const legacyRepository = new RealmAccountSignerRepository(activeRealm);
      legacyRepository.createAccount(account('migration-account'));
      legacyRepository.createSigner(signer('migration-signer'));
      legacyRepository.attachSigner('migration-account', 'migration-signer', now);
      new RealmLocalePreferenceStore(activeRealm).setLocale('zh', now);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      const migratedRepository = new RealmAccountSignerRepository(activeRealm);

      expect(migratedRepository.getAccount('migration-account')).toEqual(account('migration-account'));
      expect(migratedRepository.getSigner('migration-signer')).toEqual(signer('migration-signer'));
      expect(migratedRepository.isWatchOnly('migration-account')).toBe(false);
      expect(new RealmLocalePreferenceStore(activeRealm).getLocale()).toBe('zh');
      expect(new RealmPendingSubmissionRepository(activeRealm).listUnresolved()).toEqual([]);
      expect(
        new RealmDefaultAccountPreferenceStore(activeRealm).getDefaultAccountId('stellar-testnet'),
      ).toBeUndefined();
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('Realm schema v3 to v5 migration', () => {
  it('preserves current v3 pending recovery while adding newer empty persistence entities', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-v3-migration-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Realm | undefined;
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:v3-pending-hash',
      networkId: 'stellar-testnet',
      accountId: 'v3-account',
      sourceAddress: 'Gv3-account',
      transactionHash: 'v3-pending-hash',
      intentKind: 'payment',
      intentKey: '["payment","v3-account","1.0000000"]',
      state: 'uncertain',
      createdAt: now,
      updatedAt: now,
    };

    try {
      activeRealm = await Realm.open({
        path,
        schema: [
          ACCOUNT_SCHEMA,
          SIGNER_SCHEMA,
          ACCOUNT_SIGNER_REFERENCE_SCHEMA,
          LOCALE_PREFERENCE_SCHEMA,
          PENDING_SUBMISSION_SCHEMA,
        ],
        schemaVersion: 3,
      });
      const legacyRepository = new RealmAccountSignerRepository(activeRealm);
      legacyRepository.createAccount(account('v3-account'));
      new RealmPendingSubmissionRepository(activeRealm).create(pending);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      expect(new RealmAccountSignerRepository(activeRealm).getAccount('v3-account')).toEqual(account('v3-account'));
      expect(new RealmPendingSubmissionRepository(activeRealm).get(pending.networkId, pending.transactionHash)).toEqual(
        pending,
      );
      expect(
        new RealmDefaultAccountPreferenceStore(activeRealm).getDefaultAccountId('stellar-testnet'),
      ).toBeUndefined();
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('Realm default account preferences', () => {
  it('persists defaults independently by network and supports clearing one network', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-default-account-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Realm | undefined;

    try {
      activeRealm = await openWalletRealm({ path });
      let store = new RealmDefaultAccountPreferenceStore(activeRealm);
      store.setDefaultAccountId('stellar-testnet', 'testnet-account', now);
      store.setDefaultAccountId('stellar-testnet', 'replacement-testnet-account', new Date('2026-09-14T01:00:00.000Z'));
      store.setDefaultAccountId('stellar-mainnet', 'mainnet-account', now);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      store = new RealmDefaultAccountPreferenceStore(activeRealm);
      expect(store.getDefaultAccountId('stellar-testnet')).toBe('replacement-testnet-account');
      expect(store.getDefaultAccountId('stellar-mainnet')).toBe('mainnet-account');

      store.clearDefaultAccountId('stellar-testnet');
      expect(store.getDefaultAccountId('stellar-testnet')).toBeUndefined();
      expect(store.getDefaultAccountId('stellar-mainnet')).toBe('mainnet-account');
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('Realm pre-broadcast crash-window recovery', () => {
  it('keeps a persisted submitting intent blocked after restart when the hash is still unknown', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'fresnica-realm-pre-broadcast-'));
    const path = join(directory, 'wallet.realm');
    let activeRealm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
    const checkedAt = new Date('2026-09-10T00:10:00.000Z');
    const pending: PendingSubmissionRecord = {
      id: 'stellar-testnet:pre-broadcast-hash',
      networkId: 'stellar-testnet',
      accountId: 'account-pre-broadcast',
      sourceAddress: 'GSOURCE',
      transactionHash: 'pre-broadcast-hash',
      intentKind: 'payment',
      intentKey: '["payment","GDESTINATION","1.0000000"]',
      state: 'submitting',
      createdAt: now,
      updatedAt: now,
    };

    try {
      activeRealm = await openWalletRealm({ path });
      new RealmPendingSubmissionRepository(activeRealm).create(pending);
      activeRealm.close();
      activeRealm = undefined;

      activeRealm = await openWalletRealm({ path });
      const reopened = new RealmPendingSubmissionRepository(activeRealm);
      const gateway = {
        loadTransactionOutcome: jest.fn().mockResolvedValue({
          status: 'still-unknown',
          transactionHash: pending.transactionHash,
        }),
      };

      await expect(
        reconcilePendingSubmissions({
          gateway,
          repository: reopened,
          readInvalidation: { invalidate: jest.fn() },
          networkId: pending.networkId,
          now: () => checkedAt,
        }),
      ).resolves.toEqual([{ transactionHash: pending.transactionHash, status: 'still-unknown' }]);

      expect(gateway.loadTransactionOutcome).toHaveBeenCalledWith(pending.transactionHash);
      expect(reopened.findBlockingIntent(pending.networkId, pending.accountId, pending.intentKey)).toMatchObject({
        state: 'uncertain',
        transactionHash: pending.transactionHash,
        lastCheckedAt: checkedAt,
      });
      expect(() =>
        reopened.create({
          ...pending,
          id: 'stellar-testnet:replacement-hash',
          transactionHash: 'replacement-hash',
          createdAt: checkedAt,
          updatedAt: checkedAt,
        }),
      ).toThrow('pending-submission-intent-blocked');
    } finally {
      activeRealm?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

it('reopens a converted Classic account read-only without deleting another key or the default account', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fresnica-watch-only-conversion-'));
  const path = join(dir, 'wallet.realm');
  let realm: Awaited<ReturnType<typeof openWalletRealm>> | undefined;
  try {
    const target = { ...account('observed'), address: 'G' + 'A'.repeat(55) };
    const key = { ...signer('observed'), publicKey: target.address };
    const other = account('other');
    const otherKey = signer('other');
    realm = await openWalletRealm({ path });
    const oldRepo = new RealmAccountSignerRepository(realm);
    oldRepo.createAccountWithSigner({ account: target, signer: key, attachedAt: now });
    oldRepo.createAccountWithSigner({ account: other, signer: otherKey, attachedAt: now });
    new RealmDefaultAccountPreferenceStore(realm).setDefaultAccountId(target.networkId, target.id);
    const expected = { account: target, signerId: key.id, envelopeRevision: key.envelopeRevision };
    expect(() => oldRepo.removeUniqueAccountSigner({ ...expected, envelopeJson: 'stale' }))
      .toThrow('watch-only-conversion-retired');
    expect(oldRepo.isWatchOnly(target.id)).toBe(false);
    oldRepo.removeUniqueAccountSigner({ ...expected, envelopeJson: key.envelopeJson! });
    realm.close();
    realm = undefined;

    realm = await openWalletRealm({ path });
    const repo = new RealmAccountSignerRepository(realm);
    expect(repo.getAccount(target.id)).toEqual(target);
    expect(repo.isWatchOnly(target.id)).toBe(true);
    expect(repo.getSigner(key.id)).toBeUndefined();
    expect(repo.listSignersForAccount(other.id)).toEqual([otherKey]);
    expect(new RealmDefaultAccountPreferenceStore(realm).getDefaultAccountId(target.networkId)).toBe(target.id);

    repo.upgradeWatchOnlyAccountWithSigner({
      accountId: target.id, signer: { ...key, id: 'restored-key' }, attachedAt: now,
    });
    expect(repo.getAccount(target.id)).toEqual(target);
    expect(repo.isWatchOnly(target.id)).toBe(false);
  } finally {
    realm?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
