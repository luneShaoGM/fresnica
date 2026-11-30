import type { AccountSignerRepository } from '../../capabilities/account/AccountSignerRepository';
import type { DappAuthorizationSigner } from '../../capabilities/dapp-interaction/dappAuthorizationSigner';
import type { FresnicaSdkPort } from '../../capabilities/ports/FresnicaSdkPort';
import { extractDappAuthorizationSignature } from '../../platform/stellar/dappAuthorizationXdr';
import { createDappAuthorizationLedgerReader } from '../../platform/stellar/readDappAuthorizationLedger';
import { readReviewableDappAuthorization } from '../../platform/stellar/readReviewableDappAuthorization';

export function createDappAuthorizationSigner(
  sdk: FresnicaSdkPort,
  repository: AccountSignerRepository,
  readLedger = createDappAuthorizationLedgerReader(),
): DappAuthorizationSigner {
  type Input = Parameters<DappAuthorizationSigner['inspect']>[0];
  const signerFor = (input: Input) => {
    if (input.networkId !== 'stellar-testnet' || !input.isCurrent()) return undefined;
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
    if (!sdk.signSorobanAuthorizationWithPassphrase || !signerFor(input) || !decode(input, 1)) return undefined;
    const ledger = await readLedger(input.accountAddress, input.isCurrent);
    if (ledger === undefined || !input.isCurrent()) return undefined;
    return decode(input, ledger);
  };

  return {
    async inspect(input) {
      try {
        return (await getReview(input))?.intent;
      } catch {
        return undefined;
      }
    },
    async sign(input) {
      const invalid = { status: 'invalid-authorization' } as const;
      try {
        if (!input.appPassphrase || !input.isCurrent()) return invalid;
        const result = await getReview(input);
        const signer = signerFor(input);
        if (
          result?.intent.preimageHash !== input.reviewedHash ||
          !signer?.envelopeJson ||
          !sdk.signSorobanAuthorizationWithPassphrase
        )
          return invalid;

        const signedEntry = await sdk.signSorobanAuthorizationWithPassphrase({
          envelopeJson: signer.envelopeJson,
          appPassphrase: input.appPassphrase,
          expectedSignerPublicKey: input.accountAddress,
          authorizationEntryXdrBase64: result.unsignedEntry,
          networkPassphrase: input.networkPassphrase,
        });
        if (signerFor(input)?.envelopeJson !== signer.envelopeJson) return invalid;
        const ledger = await readLedger(input.accountAddress, input.isCurrent);
        if (ledger === undefined || signerFor(input)?.envelopeJson !== signer.envelopeJson) return invalid;
        const signature = extractDappAuthorizationSignature(
          input.preimage,
          signedEntry,
          input.accountAddress,
          input.networkPassphrase,
          ledger,
        );
        return { status: 'signed', signature, signerAddress: input.accountAddress };
      } catch (error) {
        return input.isCurrent() &&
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
