import { Address, Asset, hash, Networks, StrKey, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

import { readReviewableBlendInvocation } from './readReviewableSorobanOperation';
import { wrapDappAuthorizationPreimage } from './dappAuthorizationXdr';

import type { DappAuthorizationIntent } from '../../capabilities/dapp-interaction/dappAuthorizationSigner';

export type DappAuthorizationReview = Readonly<{ intent: DappAuthorizationIntent; unsignedEntry: string }>;

// Product review policy, not a general-purpose XDR signing API.
export function readReviewableDappAuthorization(
  preimage: string,
  signerAddress: string,
  networkPassphrase: string,
  currentLedger: number,
): DappAuthorizationReview | undefined {
  if (networkPassphrase !== Networks.TESTNET && networkPassphrase !== Networks.PUBLIC) return undefined;
  try {
    const unsignedEntry = wrapDappAuthorizationPreimage(preimage, signerAddress, networkPassphrase, currentLedger);
    const entry = xdr.SorobanAuthorizationEntry.fromXDR(unsignedEntry, 'base64');
    // Require an address-bound request at the product boundary. The low-level
    // wrapper can round-trip legacy input but legacy does not commit to the address.
    if (entry.credentials.type !== 'sorobanCredentialsAddressV2') return undefined;
    const root = entry.rootInvocation;
    if (root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn') return undefined;
    const common = {
      signerAddress,
      assetCode: 'XLM' as const,
      nonce: entry.credentials.addressV2.nonce.toString(),
      expiresAtLedger: entry.credentials.addressV2.signatureExpirationLedger,
      preimageHash: Buffer.from(hash(Buffer.from(preimage, 'base64'))).toString('hex'),
    };
    if (root.function.contractFn.functionName.toString() === 'submit') {
      const operation = readReviewableBlendInvocation(root, signerAddress, networkPassphrase);
      if (!operation) return undefined;
      return Object.freeze({
        unsignedEntry,
        intent: Object.freeze({
          ...common,
          functionName: 'submit' as const,
          contract: operation.contract,
          destination: operation.destination,
          amount: operation.amount,
          operation,
        }),
      });
    }
    if (root.subInvocations.length !== 0) return undefined;
    const { contractAddress, functionName, args } = root.function.contractFn;
    const contract = Address.fromScAddress(contractAddress).toString();
    if (contract !== Asset.native().contractId(networkPassphrase) || functionName.toString() !== 'transfer') {
      return undefined;
    }
    const [from, to, amount] = args;
    if (args.length !== 3 || from.type !== 'scvAddress' || to.type !== 'scvAddress' || amount.type !== 'scvI128') {
      return undefined;
    }
    const source = Address.fromScAddress(from.address).toString();
    const destination = Address.fromScAddress(to.address).toString();
    const units = amount.i128.hi * 18446744073709551616n + amount.i128.lo;
    if (
      source !== signerAddress ||
      destination === signerAddress ||
      !StrKey.isValidEd25519PublicKey(destination) ||
      units <= 0n ||
      units > 0x7fff_ffff_ffff_ffffn
    )
      return undefined;

    const digits = units.toString().padStart(8, '0');
    return Object.freeze({
      intent: Object.freeze({
        ...common,
        contract,
        functionName: 'transfer',
        destination,
        amount: digits.slice(0, -7) + '.' + digits.slice(-7),
      }),
      unsignedEntry,
    });
  } catch {
    return undefined;
  }
}
