import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import { createWholeTransactionProtectionGate } from '../../application-security/wholeTransactionProtectionGate';
import type { SignerRecord } from '../../signer/types';
import type { AccountRecord } from '../types';
import { prepareWatchOnlyConversion, watchOnlyConversionSigner } from '../watchOnlyConversion';

const now = new Date(0);
const account: AccountRecord = {
  id: 'account', address: 'G' + 'A'.repeat(55), identityKind: 'classic', networkId: 'stellar-testnet',
  label: 'Saved account', sortOrder: 4, hidden: false, createdAt: now, updatedAt: now,
};
const attached: SignerRecord = {
  id: 'signer', publicKey: account.address, kind: 'protected-software', envelopeJson: 'opaque-fixture',
  envelopeRevision: '1', backupState: 'confirmed', recoveryKind: 'mnemonic', createdAt: now, updatedAt: now,
};

function fixture(signer: SignerRecord = attached) {
  const repository = new InMemoryAccountSignerRepository();
  repository.createAccountWithSigner({ account, signer, attachedAt: now });
  const sdk = {
    verifyProtectedSignerPassphrase: jest.fn(async () => true),
    hasSystemAuthDomain: jest.fn(async () => true),
    removeSignerSystemAuth: jest.fn(async () => true),
    hasSignerSystemAuth: jest.fn(async () => false),
  };
  const deps = {
    repository, sdk,
    wholeTransactionProtection: createWholeTransactionProtectionGate(),
    assertCurrent: jest.fn(),
    hasUnresolvedSubmission: jest.fn(() => false),
    revokeDappAccess: jest.fn(),
  };
  const input = { passphrase: 'fixture-only', backupAcknowledged: true, signal: new AbortController().signal };
  return { repository, sdk, deps, input };
}

it('removes only the authorized local signing key and preserves the Account record', async () => {
  const f = fixture();
  const other = { ...account, id: 'other', address: 'GOTHER' };
  const otherSigner = { ...attached, id: 'other-key', publicKey: other.address };
  f.repository.createAccountWithSigner({ account: other, signer: otherSigner, attachedAt: now });
  const orphan = { ...attached, id: 'unrelated-unlinked', publicKey: 'GUNLINKED' };
  f.repository.createSigner(orphan);
  const convert = prepareWatchOnlyConversion(f.deps, account);
  await convert(f.input);
  expect(f.sdk.verifyProtectedSignerPassphrase).toHaveBeenCalledWith({
    appPassphrase: f.input.passphrase, expectedSignerPublicKey: account.address, envelopeJson: attached.envelopeJson,
  });
  expect(f.sdk.removeSignerSystemAuth).toHaveBeenCalledWith(account.address);
  expect(f.deps.revokeDappAccess).toHaveBeenCalledWith(account.id);
  expect(f.repository.getAccount(account.id)).toEqual(account);
  expect(f.repository.isWatchOnly(account.id)).toBe(true);
  expect(f.repository.getSigner(attached.id)).toBeUndefined();
  expect(f.repository.listSignersForAccount(other.id)).toEqual([otherSigner]);
  expect(f.repository.getSigner(orphan.id)).toEqual(orphan);
  await expect(convert(f.input)).rejects.toThrow('watch-only-conversion-retired');
});

it.each(['deferred', 'pending', undefined] as const)('restricts unverified backup states: %s', backupState => {
  const f = fixture({ ...attached, backupState });
  expect(watchOnlyConversionSigner(f.repository, account)).toBeUndefined();
  expect(() => prepareWatchOnlyConversion(f.deps, account)).toThrow('watch-only-conversion-unavailable');
});
it('accepts an explicitly backed-up import without requiring biometric enrollment', async () => {
  const f = fixture({ ...attached, backupState: 'not-required', recoveryKind: 'secret' });
  f.sdk.hasSystemAuthDomain.mockResolvedValueOnce(false);
  await prepareWatchOnlyConversion(f.deps, account)(f.input);
  expect(f.sdk.removeSignerSystemAuth).not.toHaveBeenCalled();
  expect(f.repository.isWatchOnly(account.id)).toBe(true);
});
it('cannot convert an account with a shared, duplicate, nonmatching or non-software signer', () => {
  for (const signer of [{ ...attached, kind: 'hardware' as const }, { ...attached, publicKey: 'GOTHER' }]) {
    const f = fixture(signer);
    expect(watchOnlyConversionSigner(f.repository, account)).toBeUndefined();
  }
  const shared = fixture();
  const peer = { ...account, id: 'other', address: 'GOTHER' };
  shared.repository.createAccount(peer);
  shared.repository.attachSigner(peer.id, attached.id, now);
  expect(watchOnlyConversionSigner(shared.repository, account)).toBeUndefined();
  const duplicate = fixture();
  duplicate.repository.createSigner({ ...attached, id: 'duplicate' });
  expect(watchOnlyConversionSigner(duplicate.repository, account)).toBeUndefined();
});

it.each(['no-backup-ack', 'wrong-password', 'pending', 'abort', 'stale-envelope', 'native-cleanup'] as const)(
  'keeps the account and signing key when a guard fails (%s)',
  async mode => {
    const f = fixture();
    const convert = prepareWatchOnlyConversion(f.deps, account);
    const abort = new AbortController();
    if (mode === 'wrong-password') f.sdk.verifyProtectedSignerPassphrase.mockResolvedValueOnce(false);
    if (mode === 'pending') f.deps.hasUnresolvedSubmission.mockReturnValue(true);
    if (mode === 'abort') f.sdk.verifyProtectedSignerPassphrase.mockImplementationOnce(async () => {
      abort.abort();
      return true;
    });
    if (mode === 'stale-envelope') f.sdk.verifyProtectedSignerPassphrase.mockImplementationOnce(async () => {
      f.repository.createSigner({ ...attached, envelopeJson: 'different-opaque-envelope' });
      return true;
    });
    if (mode === 'native-cleanup') f.sdk.hasSignerSystemAuth.mockResolvedValueOnce(true);
    await expect(convert({ ...f.input, signal: abort.signal, backupAcknowledged: mode !== 'no-backup-ack' })).rejects.toThrow();
    expect(f.repository.getAccount(account.id)).toEqual(account);
    expect(f.repository.isWatchOnly(account.id)).toBe(false);
    expect(f.deps.revokeDappAccess).not.toHaveBeenCalled();
    if (mode !== 'native-cleanup') expect(f.sdk.removeSignerSystemAuth).not.toHaveBeenCalled();
  },
);
