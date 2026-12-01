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
  type: 'create-offer';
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
  memoCheck?: DappMemoCheck;
  timeBounds?: Readonly<{ minTime: string; maxTime: string }>;
  operations: readonly DappOperationIntent[];
}>;
