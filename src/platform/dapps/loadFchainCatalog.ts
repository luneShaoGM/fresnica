import type { DappCatalogEntry, DappCatalogLoadResult, DappCatalogPort } from '../../capabilities/dapp-catalog/catalog';
import {
  DAPP_CATALOG_CACHE_VERSION,
  type DappCatalogCacheRepository,
  type DappCatalogCacheSnapshot,
} from '../../capabilities/dapp-catalog/catalogCache';
import { normalizeUntrustedDappUrl } from '../../capabilities/dapp-interaction/externalDappUrl';
import { safePublicHttpsUrl } from '../../capabilities/assets/safePublicHttpsUrl';

const CATALOG_URL = 'https://dapp.fchain.io/v1';
const TIMEOUT_MS = 15_000;
const MAX_BODY_LENGTH = 1_000_000;
const MAX_ENTRIES = 500;
const LIVE_TRUST_TTL_MS = 5 * 60 * 1000;
type ReadyCatalog = Extract<DappCatalogLoadResult, { kind: 'ready' }>;

function catalogResult(snapshot: DappCatalogCacheSnapshot, stale = false): ReadyCatalog {
  return {
    kind: 'ready',
    entries: snapshot.entries,
    ...(snapshot.featured ? { featured: snapshot.featured } : {}),
    ...(stale ? { stale: true } : {}),
  };
}

function isRecent(timestamp: number | undefined, current: number, ttl: number): boolean {
  const age = timestamp === undefined ? Infinity : current - timestamp;
  return age >= 0 && age <= ttl;
}

export function createFchainCatalog(dependencies: {
  cache: DappCatalogCacheRepository;
  networkId: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  trustLiveDirectory?: boolean;
}): DappCatalogPort & Readonly<{
  readCached: () => DappCatalogLoadResult;
  readReusable: () => ReadyCatalog | undefined;
  close: () => void;
}> {
  const { networkId, cache } = dependencies;
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const now = dependencies.now ?? Date.now;
  const supported = networkId === 'stellar-mainnet' || networkId === 'stellar-testnet';
  // Composition explicitly opts this pinned directory into address-only launch trust.
  const trustLiveDirectory = dependencies.trustLiveDirectory === true;
  let pending: Promise<DappCatalogLoadResult> | undefined;
  let controller: AbortController | undefined;
  let closed = false;
  // Only a live, validated 200 or genuine conditional 304 can attest a
  // listed origin for a short-lived read-only browser launch.
  let liveEntries = new Map<string, string>();
  let verifiedAt: number | undefined;
  // HTTP validators can only revalidate the same previously verified response
  // for authorization. Persistent cache remains a display fallback.
  let liveSnapshot: DappCatalogCacheSnapshot | undefined;
  const onVerified = (snapshot: DappCatalogCacheSnapshot) => {
    liveSnapshot = snapshot;
    liveEntries = new Map(snapshot.entries.map(entry => [entry.id, entry.websiteUrl]));
    verifiedAt = now();
  };
  const assertOpen = () => {
    if (closed) throw new Error('network-session-retired');
  };
  const readStored = () => {
    if (!supported || closed) return undefined;
    try {
      const cached = cache.read(networkId);
      return cached?.networkId === networkId ? cached : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    readCached: () => {
      const cached = readStored();
      return cached ? catalogResult(cached, true) : { kind: 'unavailable' };
    },
    readReusable: () => {
      // Reusing the live result must not change its original verification time.
      return supported && !closed && !pending && liveSnapshot && isRecent(verifiedAt, now(), LIVE_TRUST_TTL_MS)
        ? catalogResult(liveSnapshot)
        : undefined;
    },
    isTrustedLiveEntry: entry =>
      trustLiveDirectory &&
      supported &&
      !closed &&
      !pending &&
      isRecent(verifiedAt, now(), LIVE_TRUST_TTL_MS) &&
      liveEntries.get(entry.id) === entry.websiteUrl,
    load: () => {
      if (closed) return Promise.reject(new Error('network-session-retired'));
      if (!supported) return Promise.resolve({ kind: 'unavailable' });
      if (pending) return pending;
      // Revalidation in flight immediately retires old trust even if an
      // offline stale-cache fallback will still be visible in the UI.
      liveEntries.clear();
      verifiedAt = undefined;
      const active = new AbortController();
      controller = active;
      pending = refresh(
        cache,
        networkId,
        fetchImpl,
        now,
        active,
        assertOpen,
        onVerified,
        trustLiveDirectory ? { previous: liveSnapshot } : undefined,
      ).finally(() => {
        if (controller === active) controller = undefined;
        pending = undefined;
      });
      return pending;
    },
    close: () => {
      closed = true;
      liveEntries.clear();
      verifiedAt = undefined;
      liveSnapshot = undefined;
      controller?.abort();
      controller = undefined;
    },
  };
}

async function refresh(
  cache: DappCatalogCacheRepository,
  networkId: string,
  fetchImpl: typeof fetch,
  now: () => number,
  controller: AbortController,
  assertOpen: () => void,
  onVerified: (snapshot: DappCatalogCacheSnapshot) => void,
  trust?: Readonly<{ previous: DappCatalogCacheSnapshot | undefined }>,
): Promise<DappCatalogLoadResult> {
  assertOpen();
  const candidate = cache.read(networkId);
  const previous = candidate?.networkId === networkId ? candidate : undefined;
  const conditional = trust ? trust.previous : previous;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (trust) headers['Cache-Control'] = 'no-cache';
  // Legacy display snapshots discarded featured data. A live response already
  // knows whether featured data was present and can revalidate either shape.
  if (conditional && (trust || conditional.featured !== undefined)) {
    if (conditional.etag) headers['If-None-Match'] = conditional.etag;
    if (conditional.lastModified) headers['If-Modified-Since'] = conditional.lastModified;
  }

  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(CATALOG_URL, {
      method: 'GET',
      headers,
      signal: controller.signal,
      redirect: 'error',
    });
    assertOpen();
    if (response.url && response.url !== CATALOG_URL) throw new Error('dapp-catalog-redirect');
    if (response.status === 304 && conditional && (headers['If-None-Match'] || headers['If-Modified-Since'])) {
      onVerified(conditional);
      return catalogResult(conditional);
    }
    if (response.status !== 200) throw new Error('dapp-catalog-http');
    const contentLength = response.headers.get('content-length');
    if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_BODY_LENGTH))
      throw new Error('dapp-catalog-size');
    const body = await response.text();
    assertOpen();
    if (body.length === 0 || body.length > MAX_BODY_LENGTH) throw new Error('dapp-catalog-size');

    const catalog = catalogFromFchain(JSON.parse(body), networkId);
    const snapshot: DappCatalogCacheSnapshot = {
      schemaVersion: DAPP_CATALOG_CACHE_VERSION,
      networkId,
      savedAtUnixMs: now(),
      ...catalog,
      ...(header(response, 'etag') ? { etag: header(response, 'etag') } : {}),
      ...(header(response, 'last-modified') ? { lastModified: header(response, 'last-modified') } : {}),
    };
    assertOpen();
    cache.replace(snapshot);
    onVerified(snapshot);
    return { kind: 'ready', ...catalog };
  } catch {
    assertOpen();
    if (previous) return catalogResult(previous, true);
    throw new Error('dapp-catalog-unavailable');
  } finally {
    clearTimeout(timeout);
  }
}

export function catalogEntriesFromFchain(value: unknown, networkId: string): readonly DappCatalogEntry[] {
  return catalogFromFchain(value, networkId).entries;
}

export function catalogFromFchain(
  value: unknown,
  networkId: string,
): Readonly<{
  entries: readonly DappCatalogEntry[];
  featured?: readonly DappCatalogEntry[];
}> {
  if (!isObject(value) || value.schemaVersion !== 1 || !Array.isArray(value.all))
    throw new Error('dapp-catalog-schema');
  if (value.featured !== undefined && !Array.isArray(value.featured)) throw new Error('dapp-catalog-schema');
  return {
    entries: readEntries(value.all, networkId),
    ...(Array.isArray(value.featured) ? { featured: readEntries(value.featured, networkId) } : {}),
  };
}

function readEntries(values: readonly unknown[], networkId: string): readonly DappCatalogEntry[] {
  if (networkId !== 'stellar-mainnet' && networkId !== 'stellar-testnet') return [];
  const seen = new Set<string>();
  const entries: DappCatalogEntry[] = [];
  for (const raw of values) {
    const entry = readEntry(raw, networkId);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    if (entries.length < MAX_ENTRIES) entries.push(entry);
  }
  return Object.freeze(entries);
}

function readEntry(value: unknown, networkId: string): DappCatalogEntry | undefined {
  if (!isObject(value) || !text(value.stage, 64)) throw new Error('dapp-catalog-entry');
  // Inactive listings are intentionally excluded; active entries must be structurally valid.
  if (value.stage !== 'production' && value.stage !== 'beta') return undefined;
  if (
    !text(value.identifier, 128) ||
    !text(value.name, 128) ||
    !text(value.shortDescription, 280) ||
    !text(value.primaryCategory, 64) ||
    !isObject(value.launchUrls)
  )
    throw new Error('dapp-catalog-entry');
  const rawUrl = networkId === 'stellar-mainnet' ? value.launchUrls.mainnet : value.launchUrls.testnet;
  // A valid listing can have no launch URL for this Stellar network.
  if (rawUrl === undefined || rawUrl === null || rawUrl === '') return undefined;
  if (typeof rawUrl !== 'string' || !/^https:\/\//i.test(rawUrl)) throw new Error('dapp-catalog-entry');
  try {
    const destination = normalizeUntrustedDappUrl(rawUrl);
    return Object.freeze({
      id: value.identifier.trim(),
      title: value.name.trim(),
      description: value.shortDescription.trim(),
      category: value.primaryCategory.trim(),
      websiteUrl: destination.url,
      ...(safePublicHttpsUrl(value.iconUrl) ? { iconUrl: safePublicHttpsUrl(value.iconUrl) } : {}),
    });
  } catch {
    throw new Error('dapp-catalog-entry');
  }
}

function header(response: Response, name: string): string | undefined {
  const value = response.headers.get(name)?.trim();
  return value && value.length <= 256 ? value : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
