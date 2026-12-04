import type { AccountSignerRepository } from '../../capabilities/account/AccountSignerRepository';
import type { DappAuthorizationSigner } from '../../capabilities/dapp-interaction/dappAuthorizationSigner';
import { createReviewAuthenticationAttempt } from '../../capabilities/signing/reviewAuthenticationAttempt';
import { mayOfferWalletPassphrase } from '../../capabilities/signing/signReviewedTransaction';
import { NETWORKS, type NetworkId } from '../../capabilities/network/networkPreferences';
import type { FresnicaSdkPort } from '../../capabilities/ports/FresnicaSdkPort';
import {
  extractDappAuthorizationSignature,
  isLegacyDappAuthorizationPreimage,
} from '../../platform/stellar/dappAuthorizationXdr';
import { createDappAuthorizationLedgerReader } from '../../platform/stellar/readDappAuthorizationLedger';
import { readReviewableDappAuthorization } from '../../platform/stellar/readReviewableDappAuthorization';

const readLedgerByNetwork = {
  'stellar-mainnet': createDappAuthorizationLedgerReader('stellar-mainnet'),
  'stellar-testnet': createDappAuthorizationLedgerReader('stellar-testnet'),
};

type ReadLedger = (address: string, isCurrent: () => boolean, networkId: NetworkId) => Promise<number | undefined>;

export function createDappAuthorizationSigner(
  sdk: FresnicaSdkPort,
  repository: AccountSignerRepository,
  readLedger: ReadLedger = (address, isCurrent, networkId) => readLedgerByNetwork[networkId](address, isCurrent),
  prefersBiometrics?: () => boolean,
): DappAuthorizationSigner {
  const permits = new WeakMap<object, {
    signerId: string; key: string; envelope: string; account: string; network: string;
    preimage: string; entry: string; attempt: ReturnType<typeof createReviewAuthenticationAttempt>;
  }>();
  type Input = Parameters<DappAuthorizationSigner['inspect']>[0];
  const networkFor = (input: Input): NetworkId | undefined => {
    const { networkId, networkPassphrase } = input;
    if (networkId !== 'stellar-testnet' && networkId !== 'stellar-mainnet') return undefined;
    return NETWORKS[networkId].networkPassphrase === networkPassphrase ? networkId : undefined;
  };
  const signerFor = (input: Input) => {
    if (!input.isCurrent()) return undefined;
    const account = repository.getAccount(input.accountId);
    if (account?.address !== input.accountAddress || account.networkId !== input.networkId) return undefined;
    return repository
      .listSignersForAccount(account.id)
      .find(item => item.kind === 'protected-software' && item.publicKey === account.address && item.envelopeJson);
  };
  const decode = (input: Input, latest: number) =>
    readReviewableDappAuthorization(input.preimage, input.accountAddress, input.networkPassphrase, latest);
  const getReview = async (input: Input) => {
    // Validate the request off-line before asking the ledger about a wallet account.
    const networkId = networkFor(input);
    if (!networkId || !sdk.signSorobanAuthorizationWithPassphrase || !signerFor(input) || !decode(input, 1)) {
      return undefined;
    }
    const ledger = await readLedger(input.accountAddress, input.isCurrent, networkId);
    if (ledger === undefined || !input.isCurrent()) return undefined;
    const review = decode(input, ledger);
    return review ? { ...review, networkId } : undefined;
  };

  return {
    async inspect(input) {
      try {
        const review = await getReview(input);
        if (review) {
          const signer = signerFor(input);
          if (!signer?.envelopeJson) return undefined;
          if (!sdk.signReviewedAuthorizationWithStrictBiometrics || !prefersBiometrics?.()) return review.intent;
          const biometricReview = Object.freeze({});
          permits.set(biometricReview, {
            signerId: signer.id, key: signer.publicKey, envelope: signer.envelopeJson, account: input.accountId,
            network: input.networkPassphrase, preimage: input.preimage, entry: review.unsignedEntry, attempt: createReviewAuthenticationAttempt(),
          });
          return { ...review.intent, biometricReview };
        }
        if (
          networkFor(input) &&
          signerFor(input) &&
          isLegacyDappAuthorizationPreimage(input.preimage, input.accountAddress, input.networkPassphrase)
        ) {
          return { status: 'address-v2-required' };
        }
        return undefined;
      } catch {
        return undefined;
      }
    },
    async sign(input) {
      const invalid = { status: 'invalid-authorization' } as const;
      try {
        if ((!input.appPassphrase && !input.biometricReview) || !input.isCurrent()) return invalid;
        const result = await getReview(input);
        const signer = signerFor(input);
        if (
          result?.intent.preimageHash !== input.reviewedHash ||
          !signer?.envelopeJson ||
          !sdk.signSorobanAuthorizationWithPassphrase
        )
          return invalid;

        const permit = input.biometricReview && permits.get(input.biometricReview);
        if (input.biometricReview && (!permit || permit.signerId !== signer.id || permit.key !== signer.publicKey ||
          permit.envelope !== signer.envelopeJson || permit.account !== input.accountId || permit.network !== input.networkPassphrase ||
          permit.preimage !== input.preimage || permit.entry !== result.unsignedEntry)) return invalid;
        const owns = () => {
          const latest = signerFor(input);
          return latest?.id === signer.id && latest?.envelopeJson === signer.envelopeJson;
        };
        const payload = { envelopeJson: signer.envelopeJson, expectedSignerPublicKey: input.accountAddress,
          authorizationEntryXdrBase64: result.unsignedEntry, networkPassphrase: input.networkPassphrase };
        let signedEntry: string;
        if (!input.appPassphrase) {
          if (!permit || !sdk.signReviewedAuthorizationWithStrictBiometrics || !permit.attempt.beginBiometrics()) return invalid;
          if (!prefersBiometrics?.()) {
            permit.attempt.offerPassword();
            return { status: 'passphrase-required' };
          }
          const live = () => owns() && prefersBiometrics?.() === true;
          try {
            signedEntry = await sdk.signReviewedAuthorizationWithStrictBiometrics(
              { ...payload, reason: 'Sign dApp authorization' }, live,
            );
          } catch (error) {
            if (live() && mayOfferWalletPassphrase(error)) {
              permit.attempt.offerPassword();
              return { status: 'passphrase-required' };
            }
            throw error;
          }
          if (!live()) return invalid;
        } else {
          if (permit && !permit.attempt.beginPassword()) return invalid;
          signedEntry = await sdk.signSorobanAuthorizationWithPassphrase({ ...payload, appPassphrase: input.appPassphrase })
            .catch((error: unknown) => {
              if (owns()) permit?.attempt.passwordRejected(error);
              throw error;
            });
        }
        if (!owns()) return invalid;
        const ledger = await readLedger(input.accountAddress, input.isCurrent, result.networkId);
        if (ledger === undefined || !owns() || (!input.appPassphrase && !prefersBiometrics?.())) return invalid;
        const signature = extractDappAuthorizationSignature(
          input.preimage,
          signedEntry,
          input.accountAddress,
          input.networkPassphrase,
          ledger,
        );
        if (input.biometricReview) permits.delete(input.biometricReview);
        return { status: 'signed', signature, signerAddress: input.accountAddress };
      } catch (error) {
        if (input.biometricReview && !input.appPassphrase && error && typeof error === 'object' &&
          'code' in error && error.code === 'user-cancel') throw error;
        return !!input.appPassphrase && input.isCurrent() &&
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'invalid-passcode'
          ? { status: 'passphrase-required' }
          : invalid;
      }
    },
  };
}
