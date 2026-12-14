import { assertWatchOnlyConversionCurrent, type WatchOnlySignerRemoval } from '../../../capabilities/account/watchOnlyConversion';
import { matchesDiscardableMnemonicDraft } from '../../../capabilities/account/pendingMnemonicDraft';
import { signerInventory, type ProtectionUpdate } from '../../../capabilities/application-security/recoveryManagement';
import type Realm from 'realm';
import type {
  AccountSignerRegistration,
  AccountSignerRepository,
  AccountSortOrderUpdate,
  WatchOnlySignerUpgrade,
} from '../../../capabilities/account/AccountSignerRepository';
import type {AccountRecord} from '../../../capabilities/account/types';
import type {
  BackupState,
  SignerRecord,
} from '../../../capabilities/signer/types';
import {
  mapAccountFromRealm,
  mapSignerFromRealm,
} from './mappers';
import {
  ACCOUNT_ENTITY,
  ACCOUNT_SIGNER_REFERENCE_ENTITY,
  ORDER_CACHE_ENTITY,
  PENDING_SUBMISSION_ENTITY,
  SIGNER_ENTITY,
} from './schemas';
import type {PersistedAccount, PersistedSigner} from './types';

export class RealmAccountSignerRepository implements AccountSignerRepository {
  private accountIdsByAddress?: { networkId: string; ids: Map<string, string> };

  constructor(private readonly realm: Realm) {}

  replaceProtection(expected: readonly SignerRecord[], updates: readonly ProtectionUpdate[], now: Date): void {
    const replace = () => {
      if (signerInventory(this.listSigners()) !== signerInventory(expected)) throw new Error('protection-context-changed');
      const targets = expected.filter(s => s.kind === 'protected-software');
      if (updates.length !== targets.length || new Set(updates.map(u => u.id)).size !== targets.length ||
          targets.some(s => !updates.some(u => u.id === s.id && u.protectedSigner.signerPublicKey === s.publicKey && Boolean(u.protectedSigner.envelopeJson))))
        throw new Error('protection-update-invalid');
      for (const update of updates) {
        const record = this.realm.objectForPrimaryKey(SIGNER_ENTITY, update.id);
        const signer = record as unknown as PersistedSigner;
        signer.envelopeJson = update.protectedSigner.envelopeJson;
        signer.envelopeRevision = `${now.getTime()}:${update.id}`;
        signer.updatedAt = now;
      }
    };
    this.realm.write(replace);
  }

  createAccount(account: AccountRecord): void {
    this.realm.write(() => {
      this.assertAccountIdentityAvailable(account);
      this.realm.create(ACCOUNT_ENTITY, account);
      this.accountIdsByAddress = undefined;
    });
  }

  createSigner(signer: SignerRecord): void {
    this.realm.write(() => {
      this.realm.create(SIGNER_ENTITY, this.toPersistedSigner(signer));
    });
  }

  createAccountWithSigner(registration: AccountSignerRegistration): void {
    const {account, signer, attachedAt} = registration;
    const referenceId = this.referenceId(account.id, signer.id);

    this.realm.write(() => {
      this.assertAccountIdentityAvailable(account);
      this.realm.create(ACCOUNT_ENTITY, account);
      this.realm.create(SIGNER_ENTITY, this.toPersistedSigner(signer));
      this.realm.create(ACCOUNT_SIGNER_REFERENCE_ENTITY, {
        id: referenceId,
        accountId: account.id,
        signerId: signer.id,
        createdAt: attachedAt,
      });
      this.accountIdsByAddress = undefined;
    });
  }

  upgradeWatchOnlyAccountWithSigner(registration: WatchOnlySignerUpgrade): void {
    const {accountId, signer, attachedAt} = registration;
    const referenceId = this.referenceId(accountId, signer.id);

    this.realm.write(() => {
      if (!this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId)) {
        throw new Error('account-not-found');
      }
      if (this.realm.objects(ACCOUNT_SIGNER_REFERENCE_ENTITY).filtered('accountId == $0', accountId).length > 0) {
        throw new Error('account-not-watch-only');
      }
      if (this.realm.objectForPrimaryKey(SIGNER_ENTITY, signer.id)) {
        throw new Error('signer-already-exists');
      }

      this.realm.create(SIGNER_ENTITY, this.toPersistedSigner(signer));
      this.realm.create(ACCOUNT_SIGNER_REFERENCE_ENTITY, {
        id: referenceId,
        accountId,
        signerId: signer.id,
        createdAt: attachedAt,
      });
    });
  }

  attachSigner(accountId: string, signerId: string, createdAt: Date): void {
    const id = this.referenceId(accountId, signerId);

    this.realm.write(() => {
      if (!this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId)) {
        throw new Error('account-not-found');
      }
      if (!this.realm.objectForPrimaryKey(SIGNER_ENTITY, signerId)) {
        throw new Error('signer-not-found');
      }

      this.realm.create(ACCOUNT_SIGNER_REFERENCE_ENTITY, {
        id,
        accountId,
        signerId,
        createdAt,
      });
    });
  }

  detachSigner(accountId: string, signerId: string): void {
    this.realm.write(() => {
      const reference = this.realm.objectForPrimaryKey(
        ACCOUNT_SIGNER_REFERENCE_ENTITY,
        this.referenceId(accountId, signerId),
      );

      if (reference) {
        this.realm.delete(reference);
      }
      this.deleteOrphanSigners();
    });
  }

  removeUniqueAccountSigner(expected: WatchOnlySignerRemoval): void {
    this.realm.write(() => {
      assertWatchOnlyConversionCurrent(this, expected);
      const refs = this.realm.objects(ACCOUNT_SIGNER_REFERENCE_ENTITY).filtered(
        'accountId == $0 OR signerId == $1', expected.account.id, expected.signerId,
      );
      const signer = this.realm.objectForPrimaryKey(SIGNER_ENTITY, expected.signerId);
      if (refs.length !== 1 || !signer) throw new Error('watch-only-conversion-retired');
      if (this.realm.objects(PENDING_SUBMISSION_ENTITY).filtered(
        'accountId == $0 AND (state == "submitting" OR state == "uncertain")', expected.account.id,
      ).length > 0) throw new Error('watch-only-conversion-pending');
      // These are the only two records retired. The Account and its public partitions stay intact.
      this.realm.delete(refs);
      this.realm.delete(signer);
    });
  }

  deleteAccount(accountId: string): void {
    this.realm.write(() => {
      const account = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId);
      const references = this.realm
        .objects(ACCOUNT_SIGNER_REFERENCE_ENTITY)
        .filtered('accountId == $0', accountId);

      if (account) {
        this.realm.delete(account);
      }
      this.realm.delete(references);
      this.realm.delete(this.realm.objects(ORDER_CACHE_ENTITY).filtered('accountId == $0', accountId));
      this.deleteOrphanSigners();
      this.accountIdsByAddress = undefined;
    });
  }

  discardPendingMnemonicDraft(accountId: string, signerId: string, expectedEnvelope: string): void {
    this.realm.write(() => {
      const account = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId);
      const signer = this.realm.objectForPrimaryKey(SIGNER_ENTITY, signerId);
      const reference = this.realm.objectForPrimaryKey(ACCOUNT_SIGNER_REFERENCE_ENTITY, this.referenceId(accountId, signerId));
      const attached = this.realm.objects(ACCOUNT_SIGNER_REFERENCE_ENTITY)
        .filtered('accountId == $0 OR signerId == $1', accountId, signerId);
      if (!account || !signer || !reference || attached.length !== 1 ||
          !matchesDiscardableMnemonicDraft(this.getAccount(accountId), this.getSigner(signerId), expectedEnvelope))
        throw new Error('pending-draft-not-discardable');
      const submissions = this.realm.objects(PENDING_SUBMISSION_ENTITY).filtered(
        'accountId == $0 AND (state == "submitting" OR state == "uncertain")', accountId,
      );
      if (submissions.length > 0) throw new Error('account-delete-blocked-by-pending-submission');
      // Never use the general orphan sweep for discarding one specific draft.
      this.realm.delete(reference);
      this.realm.delete(account);
      this.realm.delete(signer);
      this.accountIdsByAddress = undefined;
    });
  }

  getAccount(accountId: string): AccountRecord | undefined {
    const record = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId);
    return record
      ? mapAccountFromRealm(record as unknown as PersistedAccount)
      : undefined;
  }

  getSigner(signerId: string): SignerRecord | undefined {
    const record = this.realm.objectForPrimaryKey(SIGNER_ENTITY, signerId);
    return record
      ? mapSignerFromRealm(record as unknown as PersistedSigner)
      : undefined;
  }

  listAccounts(): AccountRecord[] {
    return Array.from(this.realm.objects(ACCOUNT_ENTITY)).map(record =>
      mapAccountFromRealm(record as unknown as PersistedAccount),
    );
  }

  findAccountIdByAddress(address: string, networkId: string): string | undefined {
    if (this.accountIdsByAddress?.networkId !== networkId) {
      const ids = new Map<string, string>();
      for (const account of this.listAccounts()) {
        // Classic accounts are shared across network contexts. Keep the first legacy duplicate.
        if ((account.identityKind === 'classic' || account.networkId === networkId) && !ids.has(account.address)) {
          ids.set(account.address, account.id);
        }
      }
      this.accountIdsByAddress = { networkId, ids };
    }
    return this.accountIdsByAddress.ids.get(address);
  }

  listSigners(): SignerRecord[] {
    return Array.from(this.realm.objects(SIGNER_ENTITY)).map(record =>
      mapSignerFromRealm(record as unknown as PersistedSigner),
    );
  }

  setAccountLabel(accountId: string, label: string, updatedAt: Date): void {
    this.realm.write(() => {
      const account = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId);
      if (!account) {
        throw new Error('account-not-found');
      }

      const persisted = account as unknown as PersistedAccount;
      persisted.label = label;
      persisted.updatedAt = updatedAt;
    });
  }

  setAccountHidden(accountId: string, hidden: boolean, updatedAt: Date): void {
    this.realm.write(() => {
      const account = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, accountId);
      if (!account) {
        throw new Error('account-not-found');
      }

      const persisted = account as unknown as PersistedAccount;
      persisted.hidden = hidden;
      persisted.updatedAt = updatedAt;
    });
  }

  setAccountSortOrders(updates: readonly AccountSortOrderUpdate[]): void {
    this.realm.write(() => {
      const accounts = updates.map(update => {
        const account = this.realm.objectForPrimaryKey(ACCOUNT_ENTITY, update.accountId);
        if (!account) {
          throw new Error('account-not-found');
        }
        return account as unknown as PersistedAccount;
      });

      updates.forEach((update, index) => {
        accounts[index].sortOrder = update.sortOrder;
        accounts[index].updatedAt = update.updatedAt;
      });
    });
  }

  listSignersForAccount(accountId: string): SignerRecord[] {
    const references = Array.from(
      this.realm
        .objects(ACCOUNT_SIGNER_REFERENCE_ENTITY)
        .filtered('accountId == $0', accountId),
    );

    return references.flatMap(reference => {
      const signerId = String((reference as unknown as {signerId: string}).signerId);
      const signer = this.realm.objectForPrimaryKey(SIGNER_ENTITY, signerId);
      return signer
        ? [mapSignerFromRealm(signer as unknown as PersistedSigner)]
        : [];
    });
  }

  setSignerBackupState(
    signerId: string,
    backupState: BackupState,
    updatedAt: Date,
  ): void {
    // Legacy account selection commits the backup state and wallet default together.
    const update = () => {
      const signer = this.realm.objectForPrimaryKey(SIGNER_ENTITY, signerId);
      if (!signer) {
        throw new Error('signer-not-found');
      }

      (signer as unknown as PersistedSigner).backupState = backupState;
      (signer as unknown as PersistedSigner).updatedAt = updatedAt;
    };
    if (this.realm.isInTransaction) update();
    else this.realm.write(update);
  }

  isWatchOnly(accountId: string): boolean {
    return (
      this.realm
        .objects(ACCOUNT_SIGNER_REFERENCE_ENTITY)
        .filtered('accountId == $0', accountId).length === 0
    );
  }

  private assertAccountIdentityAvailable(account: AccountRecord): void {
    const duplicate = this.realm
      .objects(ACCOUNT_ENTITY)
      .filtered(
        'networkId == $0 AND address == $1',
        account.networkId,
        account.address,
      ).length;

    if (duplicate > 0) {
      throw new Error('duplicate-account-identity');
    }
  }

  private toPersistedSigner(signer: SignerRecord) {
    return {
      ...signer,
      envelopeJson: signer.envelopeJson ?? null,
      envelopeRevision: signer.envelopeRevision ?? null,
      recoveryKind: signer.recoveryKind ?? null,
      backupState: signer.backupState ?? null,
      providerId: signer.providerId ?? null,
      providerMetadataJson: signer.providerMetadataJson ?? null,
    };
  }

  private deleteOrphanSigners(): void {
    const signers = Array.from(this.realm.objects(SIGNER_ENTITY));

    for (const signer of signers) {
      const signerId = String((signer as unknown as {id: string}).id);
      const references = this.realm
        .objects(ACCOUNT_SIGNER_REFERENCE_ENTITY)
        .filtered('signerId == $0', signerId);

      if (references.length === 0) {
        this.realm.delete(signer);
      }
    }
  }

  private referenceId(accountId: string, signerId: string): string {
    return `${accountId}:${signerId}`;
  }
}
