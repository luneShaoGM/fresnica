import type { DappBlendIntent } from './dappTransactionIntent';

export type DappAuthorizationIntent = Readonly<{
  contract: string;
  assetCode: 'XLM';
  signerAddress: string;
  destination: string;
  amount: string;
  nonce: string;
  expiresAtLedger: number;
  preimageHash: string;
}> &
  (
    | Readonly<{ functionName: 'transfer'; operation?: never }>
    | Readonly<{ functionName: 'submit'; operation: DappBlendIntent }>
  );

type Input = {
  networkId: string;
  networkPassphrase: string;
  accountId: string;
  accountAddress: string;
  preimage: string;
  isCurrent: () => boolean;
};

export type DappAuthorizationSigner = {
  inspect(input: Input): Promise<(DappAuthorizationIntent & { biometricReview?: object }) | Readonly<{ status: 'address-v2-required' }> | undefined>;
  sign(
    input: Input & { reviewedHash: string; appPassphrase: string; biometricReview?: object },
  ): Promise<
    | { status: 'signed'; signature: string; signerAddress: string }
    | { status: 'passphrase-required' | 'invalid-authorization' }
  >;
};
