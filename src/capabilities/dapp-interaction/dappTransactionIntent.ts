import type { Offer } from '../markets/types';

export type DappPaymentIntent = Readonly<{
  type: 'payment';
  source: string;
  destination: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string;
}>;

export type DappSorobanIntent = Readonly<{
  type: 'soroban-transfer' | 'soroban-supply-collateral';
  contract: string;
  destination: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string;
}>;

export type DappPathAsset = Readonly<{ code: string; issuer?: string }>;

export type DappPathPaymentIntent = Readonly<{
  type: 'path-payment-strict-send' | 'path-payment-strict-receive';
  destination: string;
  sendAsset: DappPathAsset;
  destinationAsset: DappPathAsset;
  sendAmount: string;
  destinationAmount: string;
  path: readonly DappPathAsset[];
}>;

export type DappOfferIntent = Readonly<{
  type: 'create-offer' | 'update-offer' | 'cancel-offer';
  offerId?: string;
  side: 'buy' | 'sell';
  buying: DappPathAsset;
  selling: DappPathAsset;
  amount: string;
  price: Readonly<{ n: number; d: number }>;
}>;

export type DappOperationIntent =
  | DappPaymentIntent
  | DappPathPaymentIntent
  | DappOfferIntent
  | DappSorobanIntent
  | Readonly<{ type: 'create-account'; destination: string; amount: string; assetCode: 'XLM'; assetIssuer?: never }>
  | Readonly<{ type: 'change-trust'; assetCode: string; assetIssuer: string; limit: string }>;

export type DappMemoCheck = Readonly<{
  required: readonly string[];
  unchecked: readonly string[];
}>;

export type DappTransactionIntent = Readonly<{
  hash: string;
  source: string;
  sequence: string;
  fee: string;
  memo: string | null;
  memoType?: 'id' | 'hash' | 'return';
  memoCheck?: DappMemoCheck;
  reviewedOffer?: Offer;
  timeBounds?: Readonly<{ minTime: string; maxTime: string }>;
  operations: readonly DappOperationIntent[];
}>;

export function isDappOfferIntent(op: DappOperationIntent): op is DappOfferIntent {
  return op.type === 'create-offer' || op.type === 'update-offer' || op.type === 'cancel-offer';
}

export function dappTransactionReviewExpiryMs(intent: DappTransactionIntent): number | undefined {
  if (!intent.operations.some(op => isDappOfferIntent(op) || 'contract' in op)) return undefined;
  const maxTime = Number(intent.timeBounds?.maxTime);
  const deadline = maxTime * 1000;
  // Stellar uses zero for no upper bound. Values outside the safe millisecond
  // range are farther in the future than a device wall clock can represent.
  return maxTime > 0 && Number.isSafeInteger(deadline) ? deadline : undefined;
}
