import type { AccountRecord } from '@capabilities/account/types';
import type { HistoryAsset, HistoryEntry } from '@capabilities/history/types';
import { isPathAmount } from '@capabilities/history/pathPaymentHistory';
import { isPendingSubmissionBlocking, pendingSubmissionId, type PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import type { ActivityLocalSwap } from './activityLocalSwap';

const prefix = 'local-submission:';
export function isLocalSubmissionId(id: string) {
  return id.startsWith(prefix);
}

// These are reviewed intent fields, not a receipt of funds moved.
function paymentIntent(record: PendingSubmissionRecord): ActivityLocalSwap['payment'] {
  if (record.intentKind !== 'payment') return undefined;
  try {
    const fields: unknown = JSON.parse(record.intentKey);
    if (!Array.isArray(fields) || !fields.every(value => typeof value === 'string') || fields[0] !== 'payment' ||
        !['payment', 'create-account'].includes(fields[1]) || !/^(?:G[A-Z2-7]{55}|M[A-Z2-7]{68})$/.test(fields[2])) return undefined;
    const native = fields[3] === 'native';
    if ((!native && fields[3] !== 'credit') || fields.length !== (native ? 7 : 9)) return undefined;
    const asset: HistoryAsset = native ? { kind: 'native', code: 'XLM' } :
      { kind: 'credit', code: fields[4], issuer: fields[5] };
    if (asset.kind === 'credit' && (!/^[a-zA-Z0-9]{1,12}$/.test(asset.code) || !/^G[A-Z2-7]{55}$/.test(asset.issuer))) return undefined;
    const amount = fields[native ? 4 : 6];
    const memoTag = fields[native ? 5 : 7];
    const value = fields[native ? 6 : 8];
    if (!isPathAmount(amount)) return undefined;
    const type = memoTag.slice('memo:'.length);
    if (memoTag === 'memo:none' && value === '') return { destination: fields[2], amount, asset };
    if (!memoTag.startsWith('memo:') || (type !== 'text' && type !== 'id' && type !== 'hash' && type !== 'return')) return undefined;
    return { destination: fields[2], amount, asset, memo: { type, value } };
  } catch {
    return undefined;
  }
}
export function activityLocalSubmission(account: AccountRecord, record: PendingSubmissionRecord): ActivityLocalSwap | undefined {
  if (record.networkId !== account.networkId || record.accountId !== account.id || record.sourceAddress !== account.address ||
      account.hidden || !/^[a-f0-9]{64}$/i.test(record.transactionHash) ||
      record.id !== pendingSubmissionId(record.networkId, record.transactionHash) ||
      !Number.isFinite(record.createdAt.getTime())) return undefined;
  const id = prefix + record.transactionHash.toLowerCase();
  const entry = {
    id, pagingToken: id, kind: 'unsupported', reason: 'operation-shape',
    transactionHash: record.transactionHash, sourceAccount: account.address,
    operationType: 'local-submission', occurredAt: record.createdAt.toISOString(),
  } as const;
  return { entry, kind: 'submission', payment: paymentIntent(record), state: record.state, ledger: record.ledger, resultCode: record.resultCode };
}

// Preserve every indexed operation in a transaction. Suppress only its separate
// local summary when an actual terminal chain outcome is present. Nothing here
// participates in cache hydration or an indexed-operation lookup.
export function projectActivitySubmissions(account: AccountRecord, records: readonly PendingSubmissionRecord[], chain: readonly HistoryEntry[]) {
  const indexed = new Set(chain.filter(entry => typeof entry.successful === 'boolean').map(entry => entry.transactionHash.toLowerCase()));
  const local = new Map<string, ActivityLocalSwap>();
  const scoped = records.flatMap(record => {
    const row = activityLocalSubmission(account, record);
    return row ? [{ row, record }] : [];
  });
  // Keep every unresolved receipt; keep a bounded recent window of local
  // terminal receipts until matching indexed evidence is available.
  const candidates = [
    ...scoped.filter(({ record }) => isPendingSubmissionBlocking(record)),
    ...scoped.filter(({ record }) => !isPendingSubmissionBlocking(record))
      .sort((a, b) => b.record.createdAt.getTime() - a.record.createdAt.getTime()).slice(0, 50),
  ];
  for (const { row, record } of candidates) {
    if (!indexed.has(record.transactionHash.toLowerCase())) local.set(row.entry.id, row);
  }
  const remaining = Array.from(local.values(), row => row.entry)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const entries: HistoryEntry[] = [];
  let nextLocal = 0;
  for (const entry of chain) {
    while (nextLocal < remaining.length && Date.parse(remaining[nextLocal].occurredAt) >= Date.parse(entry.occurredAt))
      entries.push(remaining[nextLocal++]);
    entries.push(entry);
  }
  entries.push(...remaining.slice(nextLocal));
  return { entries, local };
}

export function localActivityStatus(local: ActivityLocalSwap) {
  switch (local.state) {
    case 'confirmed': return 'successful';
    case 'rejected': return 'rejected';
    case 'submitting': return 'pending';
    case 'uncertain': return 'unconfirmed';
  }
}
