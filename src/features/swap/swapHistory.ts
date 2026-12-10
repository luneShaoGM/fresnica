import type { ActivityLocalSwap } from '../activity/activityLocalSwap';
import type { AccountRecord } from '@capabilities/account/types';
import { loadHistoryPage, type HistoryDependencies } from '@capabilities/history/loadHistoryPage';
import { isPathSwap } from '@capabilities/history/pathPaymentHistory';
import type { HistoryAsset, HistoryEntry, HistoryPathPaymentEntry } from '@capabilities/history/types';
import { isPendingSubmissionBlocking, type PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';

const transactionLimit = 10;
const operationPageSize = 50;
const pageLimit = 3;

function isSwap(entry: HistoryEntry, address: string): entry is HistoryPathPaymentEntry {
  return entry.kind === 'path-payment' && isPathSwap(entry) &&
    entry.participants.every(participant => (participant.baseAccount ?? participant.identity) === address);
}

export async function loadSwapChainHistory(
  dependencies: HistoryDependencies,
  account: AccountRecord,
  current: () => boolean,
): Promise<readonly HistoryPathPaymentEntry[]> {
  let cursor: string | undefined;
  const entries: HistoryPathPaymentEntry[] = [];
  const hashes = new Set<string>();
  const cursors = new Set<string>();

  // Reuse Activity's indexed operation feed. Do not scan the entire account
  // if exchanges are sparse, and never run a second page after retirement.
  for (let pageIndex = 0; pageIndex < pageLimit && current(); pageIndex += 1) {
    const page = await loadHistoryPage(dependencies, account, { cursor, limit: operationPageSize });
    if (!current() || page.status !== 'active') break;
    for (const entry of page.entries) {
      if (!isSwap(entry, account.address)) continue;
      entries.push(entry);
      hashes.add(entry.transactionHash.toLowerCase());
    }
    if (page.nextCursor === undefined || cursors.has(page.nextCursor) || hashes.size > transactionLimit) break;
    cursor = page.nextCursor;
    cursors.add(cursor);
  }
  return entries;
}

export type SwapHistoryRow = Readonly<{
  hash: string;
  createdAt: Date | string;
  state: PendingSubmissionRecord['state'];
  operations: readonly HistoryPathPaymentEntry[];
  ledger?: number;
  resultCode?: string;
}>;

export function projectSwapHistory(
  account: AccountRecord,
  localRecords: readonly PendingSubmissionRecord[],
  chainRecords: readonly HistoryEntry[],
): readonly SwapHistoryRow[] {
  const rows = new Map<string, SwapHistoryRow>();
  for (const record of localRecords) {
    if (
      record.accountId !== account.id ||
      record.networkId !== account.networkId ||
      record.sourceAddress !== account.address ||
      record.intentKind !== 'path-payment'
    )
      continue;
    rows.set(record.transactionHash.toLowerCase(), {
      hash: record.transactionHash,
      createdAt: record.createdAt,
      state: record.state,
      operations: [],
      ledger: record.ledger,
      resultCode: record.resultCode,
    });
  }

  // Multiple matching operations in one confirmed envelope are distinct
  // exchanges. Keep one status row and all known operation amounts.
  for (const entry of chainRecords) {
    if (!isSwap(entry, account.address)) continue;
    const key = entry.transactionHash.toLowerCase();
    const current = rows.get(key);
    if (current?.operations.some(operation => operation.id === entry.id)) continue;
    rows.set(key, {
      hash: entry.transactionHash,
      createdAt: entry.occurredAt,
      state: 'confirmed',
      operations: [...(current?.operations ?? []), entry],
      ledger: current?.state === 'confirmed' ? current.ledger : undefined,
    });
  }

  const pending = (row: SwapHistoryRow) => row.state === 'uncertain' || row.state === 'submitting';
  const ordered = [...rows.values()].sort(
    (a, b) => Number(pending(b)) - Number(pending(a)) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return [...ordered.filter(pending), ...ordered.filter(row => !pending(row)).slice(0, transactionLimit)];
}

export function prioritizeLocalSwapRecords(records: readonly PendingSubmissionRecord[]): readonly PendingSubmissionRecord[] {
  const recentFirst = (a: PendingSubmissionRecord, b: PendingSubmissionRecord) =>
    b.createdAt.getTime() - a.createdAt.getTime() || b.updatedAt.getTime() - a.updatedAt.getTime();
  return [
    ...records.filter(isPendingSubmissionBlocking).sort(recentFirst),
    ...records.filter(record => !isPendingSubmissionBlocking(record)).sort(recentFirst).slice(0, transactionLimit),
  ];
}

export function swapActivityEntries(account: AccountRecord, rows: readonly SwapHistoryRow[]) {
  const entries: HistoryEntry[] = [];
  const localSwaps = new Map<string, ActivityLocalSwap>();
  for (const row of rows) {
    if (row.operations.length) {
      entries.push(...row.operations);
    } else {
      const id = 'local-swap:' + row.hash.toLowerCase();
      const entry = {
        id, pagingToken: id, kind: 'unsupported', reason: 'operation-shape',
        transactionHash: row.hash, sourceAccount: account.address,
        operationType: 'local-swap', occurredAt: new Date(row.createdAt).toISOString(),
      } as const;
      localSwaps.set(id, { entry, state: row.state, ledger: row.ledger, resultCode: row.resultCode });
      entries.push(entry);
    }
  }
  return { entries, localSwaps };
}

export type SwapHistoryStatus = 'all' | 'successful' | 'failed' | 'pending';

export function filterSwapHistoryEntries(
  entries: readonly HistoryEntry[],
  localSwaps: ReadonlyMap<string, ActivityLocalSwap>,
  search: string,
  status: SwapHistoryStatus,
): readonly HistoryEntry[] {
  const query = search.trim().toLowerCase();
  if (!query && status === 'all') return entries;
  const matchesAsset = (asset: HistoryAsset) =>
    asset.code.toLowerCase().includes(query) || (asset.kind === 'credit' && asset.issuer.toLowerCase().includes(query));

  // Indexed rows are successful operations; the local journal also has failed and unconfirmed receipts.
  return entries.filter(entry => {
    const state = localSwaps.get(entry.id)?.state ?? 'confirmed';
    const group = state === 'confirmed' ? 'successful' : state === 'rejected' ? 'failed' : 'pending';
    if (status !== 'all' && group !== status) return false;
    if (!query || entry.transactionHash.toLowerCase().includes(query)) return true;
    return entry.kind === 'path-payment' && (matchesAsset(entry.sourceAsset) || matchesAsset(entry.destinationAsset));
  });
}
