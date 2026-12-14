import { createNetworkAccountRepository } from '@capabilities/account/createNetworkAccountRepository';
import { selectPersistedAccountAndDefault, selectSavedPendingAccount } from '../../../app/navigation/accountSelection';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import type { ProvisionAccountDependencies } from '../../../capabilities/account/provisionAccount';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { SignerRecord } from '../../../capabilities/signer/types';
import {
  completeMnemonicBackup,
  confirmMnemonicBackup,
  discardPendingMnemonicDraft,
  recoverPendingMnemonicBackup,
  resolveOnboardingBootstrap,
} from '../onboardingBootstrap';

const now = new Date('2026-08-28T00:00:00.000Z');

function account(): AccountRecord {
  return {
    id: 'account-a',
    address: 'GACCOUNT',
    identityKind: 'classic',
    networkId: 'stellar-testnet',
    label: 'Primary',
    sortOrder: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

function pendingSigner(): SignerRecord {
  return {
    id: 'signer-a',
    publicKey: 'GSIGNER',
    kind: 'protected-software',
    envelopeJson: '{opaque-envelope}',
    recoveryKind: 'mnemonic',
    backupState: 'pending',
    createdAt: now,
    updatedAt: now,
  };
}

function createDependencies() {
  const repository = new InMemoryAccountSignerRepository();
  const reveal = jest.fn(async () => ({
    kind: 'mnemonic' as const,
    mnemonic: 'alpha beta gamma',
    language: 'english',
    index: 0,
  }));
  const dependencies: ProvisionAccountDependencies = {
    repository,
    sdk: { reveal, verifyProtectedSignerPassphrase: jest.fn().mockResolvedValue(true),
      hasSystemAuthDomain: jest.fn().mockResolvedValue(false),
      removeSignerSystemAuth: jest.fn().mockResolvedValue(true),
      hasSignerSystemAuth: jest.fn().mockResolvedValue(false),
    } as unknown as FresnicaSdkPort,
    createId: () => 'unused',
    now: () => new Date('2026-08-29T00:00:00.000Z'),
  };
  return { dependencies, repository, reveal };
}

describe('onboarding bootstrap', () => {
  it('starts onboarding when no account exists', () => {
    const { dependencies } = createDependencies();
    expect(resolveOnboardingBootstrap(dependencies)).toEqual({ kind: 'onboarding' });
  });

  it('resumes pending generated-mnemonic backup after restart', () => {
    const { dependencies, repository } = createDependencies();
    repository.createAccountWithSigner({
      account: account(),
      signer: pendingSigner(),
      attachedAt: now,
    });

    expect(resolveOnboardingBootstrap(dependencies)).toEqual({
      kind: 'pending-mnemonic-backup',
      accountId: 'account-a',
      signerId: 'signer-a',
      signerPublicKey: 'GSIGNER',
    });
  });

  it('recovers pending mnemonic only through fresh-passphrase reveal', async () => {
    const { dependencies, repository, reveal } = createDependencies();
    repository.createAccountWithSigner({
      account: account(),
      signer: pendingSigner(),
      attachedAt: now,
    });

    await expect(recoverPendingMnemonicBackup(dependencies, 'signer-a', 'a strong app passphrase')).resolves.toEqual({
      mnemonic: 'alpha beta gamma',
      language: 'english',
      index: 0,
    });

    expect(reveal).toHaveBeenCalledWith({
      envelopeJson: '{opaque-envelope}',
      freshAppPassphrase: 'a strong app passphrase',
      expectedSignerPublicKey: 'GSIGNER',
    });
  });

  it('marks backup confirmed and then boots ready', () => {
    const { dependencies, repository } = createDependencies();
    repository.createAccountWithSigner({
      account: account(),
      signer: pendingSigner(),
      attachedAt: now,
    });

    confirmMnemonicBackup(dependencies, 'signer-a');

    expect(repository.getSigner('signer-a')?.backupState).toBe('confirmed');
    expect(resolveOnboardingBootstrap(dependencies)).toEqual({
      kind: 'ready',
      accounts: [account()],
    });
  });
});

function draftFixture() {
  const f = createDependencies();
  const existing = { ...account(), id: 'existing', address: 'GEXISTING' };
  f.repository.createAccountWithSigner({
    account: existing,
    signer: { ...pendingSigner(), id: 'existing-signer', publicKey: existing.address, backupState: 'confirmed' },
    attachedAt: now,
  });
  const pending = account();
  const signer = { ...pendingSigner(), publicKey: pending.address };
  f.repository.createAccountWithSigner({ account: pending, signer, attachedAt: now });
  const draft = { accountId: pending.id, signerId: signer.id, signerPublicKey: signer.publicKey };
  return { ...f, existing, pending, signer, draft };
}

it('reopens an existing wallet with a durable pending draft but never exposes it to product selection or signing repositories', () => {
  const f = draftFixture();
  const eligible = createNetworkAccountRepository(f.repository, f.pending.networkId, true);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'ready', accounts: [f.existing], pendingDraft: f.draft });
  expect(eligible.listAccounts()).toEqual([f.existing]);
  expect(eligible.getAccount(f.pending.id)).toBeUndefined();
  expect(eligible.getSigner(f.signer.id)).toBeUndefined();
  expect(eligible.listSignersForAccount(f.pending.id)).toEqual([]);
  expect(eligible.isWatchOnly(f.pending.id)).toBe(true);
  const preferences = { setDefaultAccountId: jest.fn(), getDefaultAccountId: jest.fn(), clearDefaultAccountId: jest.fn() };
  expect(() => selectPersistedAccountAndDefault(f.repository, f.pending.id, f.pending.networkId, preferences))
    .toThrow('account-not-selectable');
  expect(preferences.setDefaultAccountId).not.toHaveBeenCalled();
  confirmMnemonicBackup(f.dependencies, f.signer.id);
  expect(eligible.getAccount(f.pending.id)).toEqual(f.pending);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'ready', accounts: [f.existing, f.pending] });
});

it('lets a saved legacy account become current without revealing, unlocking or confirming its backup', () => {
  const f = draftFixture();
  const usable = createNetworkAccountRepository(f.repository, f.pending.networkId, true);
  const preferences = { setDefaultAccountId: jest.fn(), getDefaultAccountId: jest.fn(), clearDefaultAccountId: jest.fn() };
  expect(selectSavedPendingAccount(f.draft, {
    repository: f.repository, usableRepository: usable, networkId: f.pending.networkId,
    preferences, now, write: commit => commit(),
  })).toEqual([f.existing, f.pending]);
  expect(preferences.setDefaultAccountId).toHaveBeenCalledWith(f.pending.networkId, f.pending.id);
  expect(usable.getSigner(f.signer.id)).toEqual({ ...f.signer, backupState: 'deferred' });
  expect(usable.isWatchOnly(f.pending.id)).toBe(false);
  expect(f.repository.getSigner('existing-signer')?.backupState).toBe('confirmed');
  expect(f.reveal).not.toHaveBeenCalled();
  expect(f.dependencies.sdk.verifyProtectedSignerPassphrase).not.toHaveBeenCalled();
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({
    kind: 'ready', accounts: [f.existing, f.pending], deferredBackupAccountIds: [f.pending.id],
  });
});

it.each(['first-wallet', 'hidden', 'wrong-network', 'mismatched-signer', 'ambiguous-signer'] as const)(
  'does not defer a %s stored draft from account selection',
  reason => {
    const f = draftFixture();
    if (reason === 'first-wallet') f.repository.deleteAccount(f.existing.id);
    if (reason === 'hidden') f.repository.setAccountHidden(f.pending.id, true, now);
    if (reason === 'ambiguous-signer') f.repository.attachSigner(f.pending.id, 'existing-signer', now);
    const key = reason === 'mismatched-signer' ? { ...f.draft, signerPublicKey: 'GOTHER' } : f.draft;
    const network = reason === 'wrong-network' ? 'stellar-mainnet' : f.pending.networkId;
    const preferences = { setDefaultAccountId: jest.fn(), getDefaultAccountId: jest.fn(), clearDefaultAccountId: jest.fn() };
    expect(() => selectSavedPendingAccount(key, {
      repository: f.repository, usableRepository: createNetworkAccountRepository(f.repository, network, true),
      networkId: network, preferences, now, write: commit => commit(),
    })).toThrow('account-not-selectable');
    expect(preferences.setDefaultAccountId).not.toHaveBeenCalled();
    expect(f.repository.getSigner(f.signer.id)?.backupState).toBe('pending');
  },
);

it('reopens a deferred account normally and preserves its usability if backup completion fails', async () => {
  const f = draftFixture();
  f.repository.setSignerBackupState(f.signer.id, 'deferred', now);
  const usable = createNetworkAccountRepository(f.repository, f.pending.networkId, true);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({
    kind: 'ready', accounts: [f.existing, f.pending], deferredBackupAccountIds: [f.pending.id],
  });
  expect(usable.getSigner(f.signer.id)?.backupState).toBe('deferred');
  expect(usable.isWatchOnly(f.pending.id)).toBe(false);
  const preferences = { setDefaultAccountId: jest.fn(), getDefaultAccountId: jest.fn(), clearDefaultAccountId: jest.fn() };
  expect(preferences.setDefaultAccountId).not.toHaveBeenCalled();
  selectPersistedAccountAndDefault(usable, f.pending.id, f.pending.networkId, preferences);
  expect(preferences.setDefaultAccountId).toHaveBeenCalledWith(f.pending.networkId, f.pending.id);
  const readInactive = jest.fn();
  await expect(discardPendingMnemonicDraft(f.dependencies, f.draft, 'fixture credential', readInactive, () => true))
    .rejects.toThrow('pending-draft-not-discardable');
  expect(readInactive).not.toHaveBeenCalled();
  await expect(completeMnemonicBackup(f.dependencies, f.signer.id, () => {
    throw new Error('fixture-refresh-failed');
  })).rejects.toThrow('fixture-refresh-failed');
  expect(usable.getSigner(f.signer.id)?.backupState).toBe('deferred');
  await expect(recoverPendingMnemonicBackup(f.dependencies, f.signer.id, 'fixture credential'))
    .resolves.toMatchObject({ mnemonic: 'alpha beta gamma' });
  await completeMnemonicBackup(f.dependencies, f.signer.id, () => undefined);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'ready', accounts: [f.existing, f.pending] });
  expect(f.repository.getSigner('existing-signer')?.backupState).toBe('confirmed');
});

it('preserves the only usable deferred account while another unfinished account remains quarantined', () => {
  const f = draftFixture();
  f.repository.setSignerBackupState('existing-signer', 'deferred', now);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({
    kind: 'ready', accounts: [f.existing], pendingDraft: f.draft,
    deferredBackupAccountIds: [f.existing.id],
  });
  f.repository.deleteAccount(f.existing.id);
  expect(f.dependencies.sdk.verifyProtectedSignerPassphrase).not.toHaveBeenCalled();
  expect(resolveOnboardingBootstrap(f.dependencies).kind).toBe('pending-mnemonic-backup');
});

it.each(['credential', 'active-account', 'retired', 'confirmed', 'shared-signer'] as const)(
  'refuses discard on %s without deleting the draft, active accounts or native enrollment',
  async reason => {
    const f = draftFixture();
    const sdk = f.dependencies.sdk;
    let current = true;
    if (reason === 'credential') jest.mocked(sdk.verifyProtectedSignerPassphrase).mockResolvedValueOnce(false);
    const readInactive = jest.fn(async () => {
      if (reason === 'retired') current = false;
      if (reason === 'confirmed') confirmMnemonicBackup(f.dependencies, f.signer.id);
      if (reason === 'shared-signer') f.repository.attachSigner(f.existing.id, f.signer.id, now);
      return reason !== 'active-account';
    });
    await expect(discardPendingMnemonicDraft(f.dependencies, f.draft, 'current app passphrase',
      readInactive, () => current)).rejects.toThrow();
    expect(sdk.removeSignerSystemAuth).not.toHaveBeenCalled();
    expect(f.repository.getAccount(f.pending.id)).toEqual(f.pending);
    expect(f.repository.getAccount(f.existing.id)).toEqual(f.existing);
  },
);

it('abandons the authenticated unused draft only and does not reveal its phrase', async () => {
  const f = draftFixture();
  const unrelated = { ...pendingSigner(), id: 'unrelated-orphan', backupState: 'confirmed' as const };
  f.repository.createSigner(unrelated);
  jest.mocked(f.dependencies.sdk.hasSystemAuthDomain).mockResolvedValueOnce(true);
  await expect(discardPendingMnemonicDraft(f.dependencies, f.draft, 'current app passphrase',
    async () => true, () => true)).resolves.toBeUndefined();
  expect(f.reveal).not.toHaveBeenCalled();
  expect(f.dependencies.sdk.removeSignerSystemAuth).toHaveBeenCalledTimes(1);
  expect(f.dependencies.sdk.removeSignerSystemAuth).toHaveBeenCalledWith(f.pending.address);
  expect(f.repository.getSigner(f.signer.id)).toBeUndefined();
  expect(f.repository.getAccount(f.pending.id)).toBeUndefined();
  expect(f.repository.getSigner(unrelated.id)).toEqual(unrelated);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'ready', accounts: [f.existing] });
});
