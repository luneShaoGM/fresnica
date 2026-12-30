import { isFinalOffer } from './offerLifecycle';
import { sameReferenceIdentity, retainReferenceEvidence } from './claimableEffects';
import type { AccountRecord } from '../account/types';
import {
  HISTORY_CACHE_MAX_ENTRIES,
  HISTORY_CACHE_SCHEMA_VERSION,
  replaceHistoryCacheSnapshotBestEffort,
  type HistoryCachePartition,
  type HistoryCacheRepository,
  type HistoryCacheSnapshot,
} from './HistoryCacheRepository';
import type { HistoryDependencies } from './loadHistoryPage';
import type { HistoryEntry } from './types';
import { normalizeHistoryTransactionEvidence } from './historyTransactionEvidence';

export type HistoryProductDependencies = HistoryDependencies &
  Readonly<{
    cache: Pick<HistoryCacheRepository, 'getSnapshot' | 'replaceSnapshot' | 'clearPartition'>;
    now: () => Date;
  }>;

export function historyCachePartition(
  dependencies: Pick<HistoryProductDependencies, 'networkId'>,
  account: AccountRecord,
): HistoryCachePartition | undefined {
  if (account.networkId !== dependencies.networkId) {
    throw new Error('history-network-mismatch');
  }
  if (account.identityKind !== 'classic') {
    return undefined;
  }
  return {
    networkId: account.networkId,
    accountAddress: account.address,
  };
}

export function readHistoryCacheSnapshotBestEffort(
  dependencies: Readonly<{
    networkId: string;
    cache: Pick<HistoryCacheRepository, 'getSnapshot'>;
  }>,
  account: AccountRecord,
): HistoryCacheSnapshot | undefined {
  const partition = historyCachePartition(dependencies, account);
  if (!partition) {
    return undefined;
  }

  try {
    return dependencies.cache.getSnapshot(partition);
  } catch {
    return undefined;
  }
}

export function buildHistoryCacheSnapshotFromOnlineEntries(
  cachedSnapshot: HistoryCacheSnapshot | undefined,
  onlineEntries: readonly HistoryEntry[],
  updatedAt: Date,
): HistoryCacheSnapshot {
  const cachedById = new Map(cachedSnapshot?.entries.map(entry => [entry.id, entry] as const) ?? []);
  const entries = mergeOnlineEntriesWithCachedTail(onlineEntries.map(entry => {
    const prior = cachedById.get(entry.id);
    const retained = retainReferenceEvidence(retainOfferCheck(entry, prior), prior);
    // A retained historical Claimable proof must not erase newly joined,
    // independently bound transaction metadata from the same operation.
    const freshEvidence = normalizeHistoryTransactionEvidence(entry.transactionEvidence, retained.transactionHash, retained.successful);
    return retainTransactionEvidence(retained !== entry && freshEvidence ? { ...retained, transactionEvidence: freshEvidence } : retained, prior);
  }), cachedSnapshot?.entries ?? []);
  const retainedEntries = new Map(entries.map(entry => [entry.id, entry] as const));
  const details =
    cachedSnapshot?.details.filter(detail => {
      const retained = retainedEntries.get(detail.operationId);
      return retained !== undefined && historyEntriesEqual(retained, detail.entry);
    }) ?? [];

  return {
    schemaVersion: HISTORY_CACHE_SCHEMA_VERSION,
    lastSuccessfulHorizonUpdateAt: new Date(updatedAt),
    entries,
    details,
  };
}

export function cacheHistoryOnlineEntriesBestEffort(
  dependencies: HistoryProductDependencies,
  account: AccountRecord,
  onlineEntries: readonly HistoryEntry[],
  updatedAt: Date = dependencies.now(),
  { requireCacheAnchor = false }: { requireCacheAnchor?: boolean } = {},
): boolean {
  const partition = historyCachePartition(dependencies, account);
  if (!partition) {
    return false;
  }
  const cachedSnapshot = readHistoryCacheSnapshotBestEffort(dependencies, account);
  const anchor = cachedSnapshot?.entries[0];
  if (requireCacheAnchor && anchor && !onlineEntries.some(entry => entry.id === anchor.id)) {
    return false;
  }
  const snapshot = buildHistoryCacheSnapshotFromOnlineEntries(cachedSnapshot, onlineEntries, updatedAt);
  return replaceHistoryCacheSnapshotBestEffort(dependencies.cache, partition, snapshot);
}

export function clearHistoryCacheBestEffort(
  dependencies: Pick<HistoryProductDependencies, 'networkId' | 'cache'>,
  account: AccountRecord,
): boolean {
  const partition = historyCachePartition(dependencies, account);
  if (!partition) {
    return false;
  }

  try {
    dependencies.cache.clearPartition(partition);
    return true;
  } catch {
    return false;
  }
}

export function readCachedHistoryDetail(
  snapshot: HistoryCacheSnapshot | undefined,
  operationId: string,
): HistoryEntry | undefined {
  return snapshot?.details.find(detail => detail.operationId === operationId)?.entry;
}

export function cacheHistoryReadyDetailBestEffort(
  dependencies: HistoryProductDependencies,
  account: AccountRecord,
  entry: HistoryEntry,
): boolean {
  const partition = historyCachePartition(dependencies, account);
  if (!partition) {
    return false;
  }
  const snapshot = readHistoryCacheSnapshotBestEffort(dependencies, account);
  if (!snapshot) {
    return false;
  }

  const listEntry = snapshot.entries.find(candidate => candidate.id === entry.id);
  const retained = retainTransactionEvidence(retainOfferCheck(entry, listEntry), listEntry);
  const upgrade = listEntry?.kind === 'claimable-reference' && !listEntry.evidence && retained.kind === 'claimable-reference' && !!retained.evidence && sameReferenceIdentity(listEntry, retained);
  const compatibleMetadata = !listEntry?.transactionEvidence || transactionEvidenceExtends(listEntry, retained);
  const metadataUpgrade = !!listEntry && !!retained.transactionEvidence && compatibleMetadata && sameEntryWithoutTransactionEvidence(listEntry, retained);
  if (!listEntry || !compatibleMetadata || (!historyEntriesEqual(listEntry, retained) && !upgrade && !metadataUpgrade && !sameOffer(listEntry, retained))) {
    return false;
  }

  const detailById = new Map(snapshot.details.map(detail => [detail.operationId, detail.entry] as const));
  detailById.set(retained.id, retained);
  const entries = snapshot.entries.map(candidate => candidate.id === retained.id ? retained : candidate);
  const details = entries.flatMap(candidate => {
    const detail = detailById.get(candidate.id);
    return detail ? [{ operationId: candidate.id, entry: detail }] : [];
  });

  return replaceHistoryCacheSnapshotBestEffort(dependencies.cache, partition, {
    ...snapshot,
    entries,
    details,
  });
}

export function removeCachedHistoryDetailBestEffort(
  dependencies: HistoryProductDependencies,
  account: AccountRecord,
  operationId: string,
): boolean {
  const partition = historyCachePartition(dependencies, account);
  if (!partition) {
    return false;
  }
  const snapshot = readHistoryCacheSnapshotBestEffort(dependencies, account);
  if (!snapshot) {
    return false;
  }
  if (!snapshot.details.some(detail => detail.operationId === operationId)) {
    return true;
  }

  return replaceHistoryCacheSnapshotBestEffort(dependencies.cache, partition, {
    ...snapshot,
    details: snapshot.details.filter(detail => detail.operationId !== operationId),
  });
}

function mergeOnlineEntriesWithCachedTail(
  onlineEntries: readonly HistoryEntry[],
  cachedEntries: readonly HistoryEntry[],
): readonly HistoryEntry[] {
  const online = deduplicateEntries(onlineEntries);
  if (online.length === 0 || cachedEntries.length === 0) {
    return online.slice(0, HISTORY_CACHE_MAX_ENTRIES);
  }

  const cachedIndexById = new Map(cachedEntries.map((entry, index) => [entry.id, index] as const));
  let overlapIndex: number | undefined;
  for (let index = online.length - 1; index >= 0; index -= 1) {
    const cachedIndex = cachedIndexById.get(online[index].id);
    if (cachedIndex !== undefined) {
      overlapIndex = cachedIndex;
      break;
    }
  }

  if (overlapIndex === undefined) {
    return online.slice(0, HISTORY_CACHE_MAX_ENTRIES);
  }

  const merged = [...online];
  const seenIds = new Set(online.map(entry => entry.id));
  for (const entry of cachedEntries.slice(overlapIndex + 1)) {
    if (seenIds.has(entry.id)) {
      continue;
    }
    seenIds.add(entry.id);
    merged.push(entry);
    if (merged.length === HISTORY_CACHE_MAX_ENTRIES) {
      break;
    }
  }
  return merged;
}

function deduplicateEntries(entries: readonly HistoryEntry[]): HistoryEntry[] {
  const result: HistoryEntry[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      continue;
    }
    seen.add(entry.id);
    result.push(entry);
  }
  return result;
}

function sameOffer(a: HistoryEntry, b: HistoryEntry) {
  return a.kind === 'offer' && b.kind === 'offer' && sameEntryWithoutTransactionEvidence(
    { ...a, order: undefined, offerCheck: undefined }, { ...b, order: undefined, offerCheck: undefined },
  );
}

function retainOfferCheck(entry: HistoryEntry, prior?: HistoryEntry): HistoryEntry {
  if (entry.kind !== 'offer' || prior?.kind !== 'offer' || !prior.offerCheck || !sameOffer(entry, prior)) return entry;
  if (!isFinalOffer(prior) && entry.offerCheck &&
      (isFinalOffer(entry) || entry.offerCheck.checkedAt >= prior.offerCheck.checkedAt)) return entry;
  return { ...entry, order: prior.order, offerCheck: prior.offerCheck };
}

function sameEntryWithoutTransactionEvidence(left: HistoryEntry, right: HistoryEntry): boolean {
  // Additive metadata must not depend on root property insertion order in
  // an old normalized snapshot. Nested canonical history values stay exact.
  const stable = (value: object) => Object.entries(value).filter(([key, field]) => key !== 'transactionEvidence' && field !== undefined).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}
function historyEntriesEqual(left: HistoryEntry, right: HistoryEntry): boolean {
  return sameEntryWithoutTransactionEvidence(left, right) &&
    JSON.stringify(left.transactionEvidence) === JSON.stringify(right.transactionEvidence);
}
function retainTransactionEvidence(entry: HistoryEntry, prior: HistoryEntry | undefined): HistoryEntry {
  if (entry.transactionEvidence || !prior?.transactionEvidence || (!sameEntryWithoutTransactionEvidence(entry, prior) && !sameOffer(entry, prior))) return entry;
  const evidence = normalizeHistoryTransactionEvidence(prior.transactionEvidence, entry.transactionHash, entry.successful);
  return evidence ? { ...entry, transactionEvidence: evidence } : entry;
}

function transactionEvidenceExtends(previous: HistoryEntry, next: HistoryEntry): boolean {
  const a = previous.transactionEvidence;
  const b = next.transactionEvidence;
  if (!a) return true;
  if (!b || a.hash !== b.hash || a.successful !== b.successful) return false;
  if (a.ledger !== undefined && a.ledger !== b.ledger ||
      a.operationCount !== undefined && a.operationCount !== b.operationCount ||
      a.memo !== undefined && JSON.stringify(a.memo) !== JSON.stringify(b.memo)) return false;
  if (a.fee && (!b.fee || a.fee.chargedStroops !== b.fee.chargedStroops ||
      a.fee.innerTransactionHash !== b.fee.innerTransactionHash ||
      a.fee.payer !== undefined && a.fee.payer !== b.fee.payer)) return false;
  return true;
}
