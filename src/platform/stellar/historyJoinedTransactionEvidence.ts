import { StrKey } from '@stellar/stellar-sdk/axios';
import {
  isHistoryTransactionHash,
  normalizeHistoryTransactionEvidence,
  type HistoryTransactionEvidence,
} from '../../capabilities/history/historyTransactionEvidence';
import type { HorizonOperationLike } from './types';
import { historyTransactionMemo } from './historyJoinedMemo';

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function payerAddress(value: unknown): string | undefined {
  return typeof value === 'string' && /^G[A-Z2-7]{55}$/.test(value) && StrKey.isValidEd25519PublicKey(value) ? value : undefined;
}

export function historyJoinedTransactionEvidence(operation: HorizonOperationLike): HistoryTransactionEvidence | undefined {
  const tx = object(operation.transaction_attr);
  if (!tx || tx.hash !== operation.transaction_hash ||
      typeof operation.transaction_successful !== 'boolean' || tx.successful !== operation.transaction_successful) return undefined;

  // The canonical outer fee-bump record has its own hash and inner_transaction.
  // An inner-view reply can report fee_charged = 0 even when a fee payer paid the
  // real outer fee. Do not present that as a zero charge or use either max_fee.
  const inner = object(tx.inner_transaction);
  const innerHash = inner?.hash;
  const outerFeeBump = tx.inner_transaction !== undefined && isHistoryTransactionHash(innerHash) && innerHash !== tx.hash;
  const explicitPayer = payerAddress(tx.fee_account);
  const txSource = payerAddress(tx.source_account);
  const standard = tx.inner_transaction === undefined &&
    (tx.fee_account === undefined || tx.source_account === undefined || tx.fee_account === tx.source_account);
  const feeIsBound = tx.fee_bump_transaction === undefined && (outerFeeBump || standard);
  // Payer is optional and never inferred from operation sender/recipient. A
  // malformed payer is omitted; the exact top-level fee can still be shown.
  // SDK's HAL adapter can expose numeric ledger_attr instead of ledger
  // (ledger may be the related-resource method). Conflicting numeric values
  // are not canonical ledger evidence.
  const ledger = typeof tx.ledger === 'number'
    ? typeof tx.ledger_attr === 'number' && tx.ledger_attr !== tx.ledger ? undefined : tx.ledger
    : tx.ledger_attr;
  const fee = feeIsBound ? {
    chargedStroops: tx.fee_charged,
    ...(explicitPayer && (outerFeeBump || (txSource && explicitPayer === txSource)) ? { payer: explicitPayer } : {}),
    ...(outerFeeBump ? { innerTransactionHash: innerHash } : {}),
  } : undefined;
  return normalizeHistoryTransactionEvidence({
    hash: tx.hash,
    successful: tx.successful,
    ledger,
    operationCount: tx.operation_count,
    memo: historyTransactionMemo(tx),
    fee,
  }, operation.transaction_hash, operation.transaction_successful);
}
