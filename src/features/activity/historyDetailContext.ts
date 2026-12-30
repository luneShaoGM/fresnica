import type { HistoryEntry } from '@capabilities/history/types';
import { normalizeHistoryTransactionEvidence } from '@capabilities/history/historyTransactionEvidence';
import { amount } from '@capabilities/stellar/classicAmounts';
import { transactionFeeUnavailableKey } from '@ui/components/TransactionResult/TransactionDetailsSection';
import type { ActivityLocalSwap } from './activityLocalSwap';
import { localActivityStatus } from './activityLocalSubmission';
import type { LocalizationRuntime } from '../../locale';

type ContextField = Readonly<
  | { kind: 'value'; label: string; value: string }
  | { kind: 'account'; label: string; address: string }
>;

// Shared context module for every ledger operation (and local journal receipt).
// The ledger and extra transaction metadata belong with chain identifiers,
// not before the user's core transaction context.
export function historyDetailContext({
  entry, local, networkId, time, t, formatNumber,
}: Readonly<{
  entry: HistoryEntry;
  local?: ActivityLocalSwap;
  networkId: string;
  time: string;
  t: LocalizationRuntime['t'];
  formatNumber: LocalizationRuntime['formatNumber'];
}>): Readonly<{ time: string; context: readonly ContextField[]; ledger?: number; operationCount?: number }> {
  const context: ContextField[] = [];
  const field = (label: string, value: string) => context.push({ kind: 'value', label, value });
  const evidence = local ? undefined : normalizeHistoryTransactionEvidence(entry.transactionEvidence, entry.transactionHash, entry.successful);
  const memo = local ? local.payment?.memo : entry.recipientMemo?.memo ?? evidence?.memo;
  if (memo) field(t('contacts.memo'), `${t(`send.memo.type.${memo.type}`)}: ${memo.value}`);
  field(t('activity.detail.transactionFee'), evidence?.fee
    ? `${formatNumber(amount(BigInt(evidence.fee.chargedStroops)), 7)} XLM`
    : t(transactionFeeUnavailableKey(local ? localActivityStatus(local) : entry.successful === false ? 'failed' : 'unknown')));
  // Compare exact account identities per operation, independent of card layout.
  // A different payer is significant even when also listed as a participant.
  if (evidence?.fee?.payer && evidence.fee.payer !== entry.sourceAccount)
    context.push({ kind: 'account', label: t('activity.detail.transactionFeePayer'), address: evidence.fee.payer });
  if (networkId === 'stellar-mainnet' || networkId === 'stellar-testnet')
    field(t('settings.network'), networkId === 'stellar-mainnet' ? 'Mainnet' : 'Testnet');
  if (local?.resultCode) field(t('swap.result.code'), local.resultCode);
  return { time, context, ledger: local ? local.ledger : evidence?.ledger, operationCount: evidence?.operationCount };
}
