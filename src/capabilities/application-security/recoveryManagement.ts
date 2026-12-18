import type { AccountSignerRepository } from '../account/AccountSignerRepository';
import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';
import type { ProtectedSigner, RevealedSigningMaterial } from '../ports/fresnicaTypes';
import type { SignerRecord } from '../signer/types';
import { assertNewProtectionPassphrase } from './newPassphrasePolicy';
import type { WalletProtectionUpdateGate } from './wholeTransactionProtectionGate';

export type ProtectionUpdate = Readonly<{ id: string; protectedSigner: ProtectedSigner }>;
export interface RecoveryRepository extends AccountSignerRepository {
  replaceProtection(expected: readonly SignerRecord[], updates: readonly ProtectionUpdate[], now: Date): void;
}
export type RecoveryManagementDependencies = Readonly<{
  sdk: FresnicaSdkPort;
  repository: RecoveryRepository;
  hasUnresolvedSubmission: () => boolean;
  retireAfterPassphraseChange?: () => void;
  wholeTransactionProtection?: WalletProtectionUpdateGate;
  captureReviewedSigningRotation?: (signal: AbortSignal) => Promise<
    ((assertCommittedInventory: () => void) => Promise<void>) | undefined
  >;
  assertCurrent: () => void;
  now: () => Date;
}>;
const rotating = new WeakSet<RecoveryRepository>();
export function signerInventory(signers: readonly SignerRecord[]): string {
  return JSON.stringify([...signers].sort((a, b) => a.id.localeCompare(b.id)));
}
export function recoverySigners(repository: AccountSignerRepository, accountId: string): SignerRecord[] {
  if (!repository.getAccount(accountId)) return [];
  return repository
    .listSignersForAccount(accountId)
    .filter(
      s =>
        s.kind === 'protected-software' &&
        Boolean(s.envelopeJson) &&
        (s.recoveryKind === 'mnemonic' || s.recoveryKind === 'secret') &&
        s.backupState !== 'pending',
    );
}
export async function revealRecoveryMaterial(
  deps: RecoveryManagementDependencies,
  input: Readonly<{ accountId: string; signerId: string; passphrase: string; signal: AbortSignal }>,
): Promise<RevealedSigningMaterial> {
  deps.assertCurrent();
  if (input.signal.aborted || rotating.has(deps.repository)) throw new Error('recovery-unavailable');
  const before = signerInventory(deps.repository.listSigners());
  const signer = recoverySigners(deps.repository, input.accountId).find(s => s.id === input.signerId);
  if (!signer?.envelopeJson || !input.passphrase) throw new Error('recovery-unavailable');
  const material = await deps.sdk.reveal({
    envelopeJson: signer.envelopeJson,
    expectedSignerPublicKey: signer.publicKey,
    freshAppPassphrase: input.passphrase,
  });
  deps.assertCurrent();
  if (
    input.signal.aborted ||
    rotating.has(deps.repository) ||
    before !== signerInventory(deps.repository.listSigners()) ||
    material.kind !== signer.recoveryKind
  )
    throw new Error('recovery-context-changed');
  if (material.kind === 'secret' ? !material.secret : !material.mnemonic) throw new Error('recovery-unavailable');
  return material;
}
type ChangeWalletPassphraseInput = Readonly<{
  currentPassphrase: string;
  newPassphrase: string;
  confirmation: string;
  shortPassphraseRiskAccepted?: boolean;
  signal: AbortSignal;
}>;

export function changeWalletPassphrase(
  deps: RecoveryManagementDependencies,
  input: ChangeWalletPassphraseInput,
): Promise<void> {
  const work = () => stageAndCommitWalletPassphrase(deps, input);
  return deps.wholeTransactionProtection ? deps.wholeTransactionProtection.runExclusive(work) : work();
}

async function stageAndCommitWalletPassphrase(
  deps: RecoveryManagementDependencies,
  input: ChangeWalletPassphraseInput,
): Promise<void> {
  assertNewProtectionPassphrase(input.newPassphrase, input.shortPassphraseRiskAccepted);
  if (
    !input.currentPassphrase ||
    input.newPassphrase !== input.confirmation ||
    input.newPassphrase === input.currentPassphrase
  )
    throw new Error('passphrase-confirmation-invalid');
  if (rotating.has(deps.repository)) throw new Error('protection-busy');
  const expected = deps.repository.listSigners().map(s => ({ ...s }));
  const targets = expected.filter(s => s.kind === 'protected-software');
  const check = () => {
    deps.assertCurrent();
    if (
      input.signal.aborted ||
      deps.hasUnresolvedSubmission() ||
      signerInventory(deps.repository.listSigners()) !== signerInventory(expected)
    )
      throw new Error('protection-context-changed');
  };
  check();
  if (!targets.length || targets.some(s => !s.envelopeJson || s.backupState === 'pending'))
    throw new Error('protection-unavailable');
  rotating.add(deps.repository);
  let committedChange = false;
  let retirementRequested = false;
  const retireCommittedChange = () => {
    if (!committedChange || retirementRequested) return;
    retirementRequested = true;
    deps.retireAfterPassphraseChange?.();
  };
  try {
    // Take exact enrollment snapshots before reprotect invalidates the old envelopes.
    // Do not initialize a domain or enroll accounts that were not already registered.
    const enrolled = new Set<string>();
    if ((await deps.sdk.hasSystemAuthDomain()) === true) {
      check();
      for (const signer of targets) {
        check();
        const registered = await deps.sdk.hasSignerSystemAuth(signer.envelopeJson!, signer.publicKey);
        check();
        if (registered === true) enrolled.add(signer.id);
      }
    }
    // Only a currently usable, explicitly granted enrollment can survive rotation.
    // A failed receipt read must not prevent changing the wallet's passphrase.
    const renewReviewedSigning = await deps.captureReviewedSigningRotation?.(input.signal).catch(() => undefined);
    check();
    const updates: ProtectionUpdate[] = [];
    for (const signer of targets) {
      check();
      const next = await deps.sdk.reprotect({
        envelopeJson: signer.envelopeJson!,
        currentPassphrase: input.currentPassphrase,
        newPassphrase: input.newPassphrase,
        expectedSignerPublicKey: signer.publicKey,
      });
      check();
      if (next.signerPublicKey !== signer.publicKey || !next.envelopeJson || next.envelopeJson === signer.envelopeJson)
        throw new Error('protection-identity-mismatch');
      const verified = await deps.sdk.verifyProtectedSignerPassphrase({
        envelopeJson: next.envelopeJson,
        appPassphrase: input.newPassphrase,
        expectedSignerPublicKey: signer.publicKey,
      });
      check();
      if (verified !== true) throw new Error('protection-verification-failed');
      updates.push({ id: signer.id, protectedSigner: next });
    }
    check();
    // The pinned RN SDK invalidates old signer registration inside reprotect. Commit
    // all new envelopes before passing any of them back to native registration.
    deps.repository.replaceProtection(expected, updates, deps.now());
    committedChange = true;
    // Rotation is already durable. Navigation/background cancellation must retire old authority
    // even if the native re-registration promise has not settled.
    input.signal.addEventListener('abort', retireCommittedChange, { once: true });
    if (input.signal.aborted) retireCommittedChange();
    if (enrolled.size === 0) return;
    let committed: string;
    try {
      committed = signerInventory(deps.repository.listSigners());
    } catch {
      // Repository closed after the atomic write; enrollment can be repaired separately.
      return;
    }
    const assertCommittedInventory = () => {
      deps.assertCurrent();
      if (input.signal.aborted || signerInventory(deps.repository.listSigners()) !== committed)
        throw new Error('protection-context-changed');
    };
    let restoredAll = true;
    for (const { id, protectedSigner } of updates) {
      if (!enrolled.has(id)) continue;
      try {
        assertCommittedInventory();
      } catch {
        restoredAll = false;
        break;
      }
      try {
        if ((await deps.sdk.registerSignerSystemAuth({
          envelopeJson: protectedSigner.envelopeJson,
          appPassphrase: input.newPassphrase,
          expectedSignerPublicKey: protectedSigner.signerPublicKey,
        })) !== true) restoredAll = false;
      } catch {
        restoredAll = false;
        // Rotation already committed. Do not report an old password or roll back.
        // If the existing domain is unavailable, this signer stays on the new passphrase.
      }
    }
    if (restoredAll && renewReviewedSigning) {
      try {
        assertCommittedInventory();
        await renewReviewedSigning(assertCommittedInventory);
      } catch {
        // The new passphrase is already durable. Keep signing fail-closed.
      }
    }
  } finally {
    input.signal.removeEventListener('abort', retireCommittedChange);
    rotating.delete(deps.repository);
    retireCommittedChange();
  }
}
