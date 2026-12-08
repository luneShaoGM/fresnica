import type { AccountSignerRepository } from '../account/AccountSignerRepository';
import type { NetworkContext } from '../network/types';
import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';
import type { SignerRecord } from '../signer/types';
import type { ReviewedTransaction } from './ReviewedTransaction';

export type WalletReviewAuthentication = ReturnType<typeof createWalletReviewAuthentication>;
export type WalletReviewBinding = {
  auth?: WalletReviewAuthentication;
  displayed: ReviewedTransaction;
  retryOnBiometricCancel?: boolean;
};

export function isWalletBiometricCancellation(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 'user-cancel';
}

// Only the native wallet's local build/review entry points issue these ephemeral tickets.
// No XDR string, navigation argument or persisted session can stand in for a displayed review.
export function createWalletReviewAuthentication(
  sdk: FresnicaSdkPort,
  repository: Pick<AccountSignerRepository, 'listSignersForAccount'>,
  network: NetworkContext,
  prefersBiometrics: () => boolean,
) {
  const tickets = new WeakMap<
    ReviewedTransaction,
    {
      accountId: string;
      source: string;
      xdr: string;
      signerId: string;
      key: string;
      envelope: string;
      used: boolean;
      fallback: boolean;
      reason?: string;
    }
  >();
  const biometricSigning = new Set<ReviewedTransaction>();
  const enabled = () => typeof sdk.signReviewedWithStrictBiometrics === 'function' && prefersBiometrics();
  const prepare = (review: ReviewedTransaction, accountId: string, localizedReason?: string) => {
    if (tickets.has(review) || !enabled() || review.networkId !== network.id) return;
    const signers = repository.listSignersForAccount(accountId);
    const signer = signers[0];
    if (signers.length !== 1 || signer.kind !== 'protected-software' || !signer.envelopeJson) return;
    tickets.set(review, {
      accountId,
      source: review.source,
      xdr: review.transactionXdrBase64,
      signerId: signer.id,
      key: signer.publicKey,
      envelope: signer.envelopeJson,
      used: false,
      fallback: false,
      reason: localizedReason,
    });
  };
  return {
    prepare,
    offered: (review: ReviewedTransaction) => tickets.has(review),
    isBiometricSigning: (review: ReviewedTransaction) => biometricSigning.has(review),
    hasBiometricSigning: () => biometricSigning.size > 0,
    bind(
      displayed: ReviewedTransaction,
      exact: ReviewedTransaction,
      accountId: string,
      signer: SignerRecord,
      networkPassphrase: string,
      biometric: boolean,
    ) {
      const ticket = tickets.get(displayed);
      if (!ticket) return undefined;
      const current = () => {
        const attached = repository.listSignersForAccount(accountId);
        return (
          attached.length === 1 &&
          signer.kind === 'protected-software' &&
          signer.id === ticket.signerId &&
          attached[0].id === ticket.signerId &&
          attached[0].kind === signer.kind &&
          attached[0].publicKey === ticket.key &&
          signer.publicKey === ticket.key &&
          signer.envelopeJson === ticket.envelope &&
          attached[0].envelopeJson === ticket.envelope &&
          accountId === ticket.accountId &&
          exact.source === ticket.source &&
          displayed.source === ticket.source &&
          exact.transactionXdrBase64 === ticket.xdr &&
          displayed.transactionXdrBase64 === ticket.xdr &&
          exact.networkId === network.id &&
          displayed.networkId === network.id &&
          networkPassphrase === network.networkPassphrase
        );
      };
      if (!current() || (biometric ? ticket.used : !ticket.fallback))
        throw new Error('reviewed-transaction-session-retired');
      if (biometric) ticket.used = true;
      if (!biometric) ticket.fallback = false;
      return {
        current,
        reason: ticket.reason,
        prefers: () => enabled() && current(),
        setBiometricSigningPending: (pending: boolean) => {
          if (pending) biometricSigning.add(displayed);
          else biometricSigning.delete(displayed);
        },
        allowBiometricRetry: () => {
          if (biometric && current()) ticket.used = false;
        },
        allowPassword: () => {
          if (current()) ticket.fallback = true;
        },
      };
    },
  };
}
