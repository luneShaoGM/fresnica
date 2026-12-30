import { MAX_STROOPS } from '../stellar/classicAmounts';
import { validateContactMemo } from '../contacts/contacts';
import type { StellarPaymentMemo } from '../stellar/types';

export type HistoryTransactionFee = Readonly<{
  chargedStroops: string;
  payer?: string;
  // A present inner hash proves the displayed fee belongs to the outer envelope.
  innerTransactionHash?: string;
}>;
export type HistoryTransactionEvidence = Readonly<{
  hash: string;
  successful: boolean;
  ledger?: number;
  operationCount?: number;
  memo?: StellarPaymentMemo;
  fee?: HistoryTransactionFee;
}>;

export const isHistoryTransactionHash = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const positiveInt = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= max;

export function historyChargedStroops(value: unknown): string | undefined {
  const text = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : value;
  if (typeof text !== 'string' || !/^(0|[1-9]\d{0,18})$/.test(text)) return undefined;
  return BigInt(text) <= MAX_STROOPS ? text : undefined;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

// Shared canonical boundary for gateway projections and optional cached JSON.
export function normalizeHistoryTransactionEvidence(
  value: unknown,
  transactionHash: string,
  successful: boolean | undefined,
): HistoryTransactionEvidence | undefined {
  const evidence = object(value);
  if (!evidence || !isHistoryTransactionHash(transactionHash) || evidence.hash !== transactionHash ||
      typeof successful !== 'boolean' || evidence.successful !== successful) return undefined;
  const ledger = positiveInt(evidence.ledger, 0xffffffff) ? evidence.ledger : undefined;
  const operationCount = positiveInt(evidence.operationCount, 100) ? evidence.operationCount : undefined;
  let memo: StellarPaymentMemo | undefined;
  try { memo = validateContactMemo(evidence.memo); } catch { /* Optional malformed metadata does not invalidate the operation. */ }
  const rawFee = object(evidence.fee);
  const chargedStroops = historyChargedStroops(rawFee?.chargedStroops);
  const inner = rawFee?.innerTransactionHash;
  const innerValid = inner === undefined || (isHistoryTransactionHash(inner) && inner !== transactionHash);
  const payer = typeof rawFee?.payer === 'string' && /^G[A-Z2-7]{55}$/.test(rawFee.payer) ? rawFee.payer : undefined;
  // Only a ledger-included transaction has an actually charged fee. Missing
  // ledger or ambiguous fee-bump metadata cannot establish a charge.
  const fee = chargedStroops !== undefined && ledger !== undefined && innerValid ? Object.freeze({
    chargedStroops,
    ...(payer !== undefined ? { payer } : {}),
    ...(isHistoryTransactionHash(inner) ? { innerTransactionHash: inner } : {}),
  }) : undefined;
  if (ledger === undefined && operationCount === undefined && fee === undefined && memo === undefined) return undefined;
  return Object.freeze({
    hash: transactionHash,
    successful,
    ...(ledger !== undefined ? { ledger } : {}),
    ...(operationCount !== undefined ? { operationCount } : {}),
    ...(memo !== undefined ? { memo } : {}),
    ...(fee !== undefined ? { fee } : {}),
  });
}
