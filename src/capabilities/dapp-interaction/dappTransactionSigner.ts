import type { Offer } from '../markets/types';
import type { DappClaimIntent, DappClassicCombinationReview, DappMemoCheck, DappTransactionIntent } from './dappTransactionIntent';

export type DappTransactionSignResult =
  | Readonly<{ status: 'ready'; intent: DappTransactionIntent; biometricReview?: object }>
  | Readonly<{ status: 'signed'; signedTransaction: string; signerAddress: string }>
  | Readonly<{ status: 'passphrase-required' }>
  | Readonly<{ status: 'memo-review-required'; memoCheck: DappMemoCheck }>
  | Readonly<{ status: 'offer-preflight-failed' }>
  | Readonly<{ status: 'invalid' }>
  | Readonly<{ status: 'unsupported-signer' }>;

export type DappClassicPreflightLifetime = Readonly<{
  deadlineMonotonicMs: number;
  expiresAtUnixMs?: number;
  signal: AbortSignal;
}>;

type DappSignerContext = Readonly<{
  accountId: string;
  accountAddress: string;
  networkId: string;
  networkPassphrase: string;
  transactionXdrBase64: string;
}>;

export type DappTransactionSigner = (
  input: DappSignerContext &
    (
      | Readonly<{ phase: 'inspect' }>
      | Readonly<{
          phase: 'sign';
          reviewedHash: string;
          biometricReview?: object;
          reviewedMemoCheck?: DappMemoCheck;
          reviewedOffer?: Offer;
          reviewedClaim?: DappClaimIntent;
          reviewedClaimableReserveXlm?: string;
          reviewedClassicCombination?: DappClassicCombinationReview;
          classicPreflightLifetime?: DappClassicPreflightLifetime;
          isCurrent: () => boolean;
          appPassphrase?: string;
        }>
    ),
) => Promise<DappTransactionSignResult>;
