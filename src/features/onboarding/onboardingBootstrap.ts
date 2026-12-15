import type {ProvisionAccountDependencies} from '../../capabilities/account/provisionAccount';
import type {AccountRecord} from '../../capabilities/account/types';
import type { WalletProtectionUpdateGate } from '@capabilities/application-security/wholeTransactionProtectionGate';
import {
  canDeferMnemonicDraft,
  findDeferredMnemonicBackup,
  findPendingMnemonicDraft,
  isDeferredMnemonicSigner,
  isPendingMnemonicSigner,
  matchesDiscardableMnemonicDraft,
  type PendingMnemonicDraft,
} from '../../capabilities/account/pendingMnemonicDraft';

export type OnboardingBootstrapState =
  | Readonly<{kind: 'onboarding'}>
  | Readonly<{
      kind: 'pending-mnemonic-backup';
      accountId: string;
      signerId: string;
      signerPublicKey: string;
    }>
  | Readonly<{
      kind: 'ready';
      accounts: AccountRecord[];
      pendingDraft?: PendingMnemonicDraft;
      deferredBackupAccountIds?: readonly string[];
    }>;

export type PendingBackupFlowDependencies = ProvisionAccountDependencies & Readonly<{
  readInactivePendingMnemonicDraft?: (address: string, accountId: string) => Promise<boolean>;
  wholeTransactionProtection?: WalletProtectionUpdateGate;
}>;

export type RecoveredMnemonicBackup = Readonly<{
  mnemonic: string;
  language?: string;
  index?: number;
}>;

export function resolveOnboardingBootstrap(
  dependencies: ProvisionAccountDependencies,
): OnboardingBootstrapState {
  const accounts = dependencies.repository.listAccounts();
  if (accounts.length === 0) {
    return {kind: 'onboarding'};
  }

  const pending = findPendingMnemonicDraft(dependencies.repository, accounts);
  if (pending && !canDeferMnemonicDraft(dependencies.repository, pending)) {
    return { kind: 'pending-mnemonic-backup', ...pending };
  }

  const usable = pending ? accounts.filter(account => account.id !== pending.accountId) : accounts;
  const deferredBackupAccountIds = usable.filter(account => findDeferredMnemonicBackup(dependencies.repository, account))
    .map(account => account.id);
  return {
    kind: 'ready',
    accounts: usable,
    ...(pending ? { pendingDraft: pending } : {}),
    ...(deferredBackupAccountIds.length ? { deferredBackupAccountIds } : {}),
  };
}

export async function recoverPendingMnemonicBackup(
  dependencies: ProvisionAccountDependencies,
  signerId: string,
  appPassphrase: string,
): Promise<RecoveredMnemonicBackup> {
  const signer = dependencies.repository.getSigner(signerId);
  if (!signer) {
    throw new Error('signer-not-found');
  }
  if (
    (!isPendingMnemonicSigner(signer) && !isDeferredMnemonicSigner(signer)) ||
    !signer.envelopeJson
  ) {
    throw new Error('pending-mnemonic-backup-not-found');
  }

  const revealed = await dependencies.sdk.reveal({
    envelopeJson: signer.envelopeJson,
    freshAppPassphrase: appPassphrase,
    expectedSignerPublicKey: signer.publicKey,
  });

  const current = dependencies.repository.getSigner(signerId);
  if (current?.publicKey !== signer.publicKey || current?.envelopeJson !== signer.envelopeJson ||
      current?.backupState !== signer.backupState) throw new Error('pending-mnemonic-backup-not-found');

  if (revealed.kind !== 'mnemonic') {
    throw new Error('unexpected-recovery-material');
  }

  return {
    mnemonic: revealed.mnemonic,
    ...(revealed.language === undefined ? {} : {language: revealed.language}),
    ...(revealed.index === undefined ? {} : {index: revealed.index}),
  };
}

export function confirmMnemonicBackup(
  dependencies: ProvisionAccountDependencies,
  signerId: string,
): void {
  dependencies.repository.setSignerBackupState(
    signerId,
    'confirmed',
    dependencies.now(),
  );
}

export async function completeMnemonicBackup(
  dependencies: ProvisionAccountDependencies,
  signerId: string,
  onComplete: () => void | Promise<void>,
): Promise<void> {
  const previous = dependencies.repository.getSigner(signerId);
  if (!previous || (!isPendingMnemonicSigner(previous) && !isDeferredMnemonicSigner(previous)))
    throw new Error('pending-mnemonic-backup-not-found');
  confirmMnemonicBackup(dependencies, signerId);
  try {
    await onComplete();
  } catch (error) {
    const current = dependencies.repository.getSigner(signerId);
    if (current?.backupState === 'confirmed' && current.publicKey === previous.publicKey &&
        current.envelopeJson === previous.envelopeJson) {
      dependencies.repository.setSignerBackupState(
        signerId,
        previous.backupState === 'deferred' ? 'deferred' : 'pending',
        dependencies.now(),
      );
    }
    throw error;
  }
}

export async function discardPendingMnemonicDraft(
  dependencies: PendingBackupFlowDependencies,
  draft: PendingMnemonicDraft,
  passphrase: string,
  readInactive: (address: string, accountId: string) => Promise<boolean>,
  isCurrent: () => boolean,
): Promise<void> {
  const { repository, sdk } = dependencies;
  const ensureCurrent = () => {
    if (!isCurrent()) throw new Error('user-cancel');
  };
  const work = async () => {
    ensureCurrent();
    const account = repository.getAccount(draft.accountId);
    const signer = repository.getSigner(draft.signerId);
    const envelope = signer?.envelopeJson;
    if (!envelope || !account || !signer || signer.publicKey !== draft.signerPublicKey)
      throw new Error('pending-draft-not-discardable');

    const ensureExactDraft = () => {
      ensureCurrent();
      const currentAccount = repository.getAccount(draft.accountId);
      const currentSigner = repository.getSigner(draft.signerId);
      const attached = repository.listSignersForAccount(draft.accountId);
      if (!matchesDiscardableMnemonicDraft(currentAccount, currentSigner, envelope) ||
          currentSigner?.publicKey !== signer.publicKey || currentAccount?.address !== account.address ||
          attached.length !== 1 || attached[0].id !== signer.id ||
          repository.listSigners().some(item => item.id !== signer.id && item.publicKey === signer.publicKey) ||
          repository.listAccounts().some(item => item.id !== account.id &&
            repository.listSignersForAccount(item.id).some(link => link.id === signer.id)))
        throw new Error('pending-draft-not-discardable');
    };
    ensureExactDraft();
    const verified = await sdk.verifyProtectedSignerPassphrase({
      envelopeJson: envelope, appPassphrase: passphrase, expectedSignerPublicKey: signer.publicKey,
    });
    ensureExactDraft();
    if (!verified) throw new Error('invalid-passcode');
    if (!await readInactive(account.address, account.id)) throw new Error('pending-draft-ledger-check');

    ensureExactDraft();
    if (await sdk.hasSystemAuthDomain()) {
      ensureExactDraft();
      // Historical versions could register a draft before backup. Remove
      // only this globally unique signer, never the shared enrollment domain.
      await sdk.removeSignerSystemAuth(signer.publicKey);
      ensureExactDraft();
      if (await sdk.hasSignerSystemAuth(envelope, signer.publicKey))
        throw new Error('pending-draft-native-cleanup');
    }

    ensureExactDraft();
    repository.discardPendingMnemonicDraft(account.id, signer.id, envelope);
  };
  await (dependencies.wholeTransactionProtection ? dependencies.wholeTransactionProtection.runExclusive(work) : work());
}
