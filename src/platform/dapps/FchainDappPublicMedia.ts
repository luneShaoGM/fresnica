import {
  DAPP_DETAIL_CACHE_VERSION,
  DAPP_DETAIL_RETRY_MS,
  DAPP_DETAIL_TTL_MS,
  DAPP_ICON_FAILURE_TTL_MS,
  DAPP_ICON_WINNER_TTL_MS,
  normalizeDappDetailSnapshot,
  normalizePublicDappDetail,
  validDappIdentity,
  type DappDetailCacheRepository,
  type DappDetailSnapshot,
  type PublicDappDetail,
} from '../../capabilities/dapp-catalog/dappDetails';
import type { DappCatalogEntry } from '../../capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort, PublicDappIconState } from '../../capabilities/dapp-catalog/dappPublicMedia';
import { safePublicHttpsUrl } from '../../capabilities/assets/safePublicHttpsUrl';
import { normalizeUntrustedDappUrl } from '../../capabilities/dapp-interaction/externalDappUrl';
import { svgIconPrefix } from '../../capabilities/dapp-catalog/validateDappSvg';
import { publicAssetFailure, type SafeDappIcon, type SafePublicTransport } from '../assets/NativeSafePublicTransport';
import type { TokenIconDiskCache } from '../assets/NativeTokenIconCache';

type CachedDappIcon = SafeDappIcon & Readonly<{ sourceUrl: string; savedAtUnixMs: number }>;

const DETAIL_BASE_URL = 'https://dapp.fchain.io/v1/dapps/';
const MAX_MEMORY_ICONS = 24;

type IconLoad = {
  signature: string;
  online: boolean;
  controller: AbortController;
  promise: Promise<string | undefined>;
  consumers: number;
};

function detailFromFchain(value: unknown, networkId: string, appId: string): PublicDappDetail | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const row = value as Record<string, unknown>;
  if (
    (row.stage !== 'production' && row.stage !== 'beta') ||
    row.identifier !== appId ||
    !row.launchUrls ||
    typeof row.launchUrls !== 'object' ||
    Array.isArray(row.launchUrls) ||
    !row.developer ||
    typeof row.developer !== 'object' ||
    Array.isArray(row.developer)
  )
    return;
  const urls = row.launchUrls as Record<string, unknown>;
  const target = networkId === 'stellar-mainnet' ? urls.mainnet : urls.testnet;
  if (typeof target !== 'string') return;
  let websiteUrl: string;
  try {
    websiteUrl = normalizeUntrustedDappUrl(target).url;
  } catch {
    return;
  }
  const developer = row.developer as Record<string, unknown>;
  const candidate = safePublicHttpsUrl(row.iconUrl);
  return normalizePublicDappDetail(
    {
      id: appId,
      title: row.name,
      description: row.shortDescription,
      category: row.primaryCategory,
      websiteUrl,
      longDescription: row.description,
      developerName: developer.name,
      developerWebsite: developer.websiteUrl,
      termsUrl: developer.termsUrl,
      privacyUrl: developer.privacyUrl,
      supportUrl: developer.supportUrl,
      supportedNetworks: (['mainnet', 'testnet'] as const).flatMap(key => {
        const destination = urls[key];
        if (typeof destination !== 'string') return [];
        try {
          normalizeUntrustedDappUrl(destination);
          return [`stellar-${key}`];
        } catch {
          return [];
        }
      }),
      ...(candidate ? { iconUrl: candidate } : {}),
    },
    networkId,
    appId,
  );
}

export function createFchainDappPublicMedia(
  input: Readonly<{
    networkId: string;
    cache: DappDetailCacheRepository;
    transport: SafePublicTransport;
    initialEnabled?: boolean;
    diskCache?: TokenIconDiskCache;
    now?: () => number;
  }>,
): DappPublicMediaPort {
  const now = input.now ?? Date.now;
  const available =
    input.transport.available && (input.networkId === 'stellar-mainnet' || input.networkId === 'stellar-testnet');
  const listeners = new Set<() => void>();
  const detailRequests = new Map<string, number>();
  const detailControllers = new Set<AbortController>();
  const iconLoads = new Map<string, IconLoad>();
  const images = new Map<string, CachedDappIcon>();
  let consent = input.initialEnabled !== false;
  let iconReadable = true;
  input.diskCache?.setEnabled(consent);
  let state: PublicDappIconState = Object.freeze({ enabled: available && input.initialEnabled !== false, revision: 0 });
  let revision = 0;
  let closed = false;

  function cached(appId: string): DappDetailSnapshot | undefined {
    if (!validDappIdentity(input.networkId, appId) || closed) return;
    try {
      const candidate = input.cache.read(input.networkId, appId);
      return candidate && normalizeDappDetailSnapshot(candidate, input.networkId, appId);
    } catch {
      return;
    }
  }

  function write(
    appId: string,
    update: (
      latest: DappDetailSnapshot | undefined,
    ) => Omit<DappDetailSnapshot, 'schemaVersion' | 'networkId' | 'appId'>,
  ) {
    if (closed) return;
    // A detail request and an icon request may finish in either order.
    // Read and merge at publication, without an await between read and
    // synchronous replace, so each writer preserves the other's fields.
    const fields = update(cached(appId));
    const normalized = normalizeDappDetailSnapshot(
      {
        schemaVersion: DAPP_DETAIL_CACHE_VERSION,
        networkId: input.networkId,
        appId,
        ...fields,
      },
      input.networkId,
      appId,
    );
    if (normalized) {
      try {
        input.cache.replace(normalized);
      } catch {
        // Display caches must never block the catalog or signing pipeline.
      }
    }
  }

  function notify(enabled = state.enabled) {
    state = Object.freeze({ enabled, revision: state.revision + 1 });
    for (const listener of listeners) listener();
  }

  function candidates(entry: DappCatalogEntry): string[] {
    if (!validDappIdentity(input.networkId, entry.id)) return [];
    return Array.from(
      new Set(
        [safePublicHttpsUrl(entry.iconUrl), safePublicHttpsUrl(cached(entry.id)?.detail?.iconUrl)].filter(
          (candidate): candidate is string => !!candidate,
        ),
      ),
    );
  }

  function matching(entry: DappCatalogEntry, image: CachedDappIcon | undefined): image is CachedDappIcon {
    return !!image && image.savedAtUnixMs <= now() && candidates(entry).includes(image.sourceUrl);
  }

  function remember(key: string, image: CachedDappIcon) {
    images.delete(key);
    images.set(key, image);
    while (images.size > MAX_MEMORY_ICONS) images.delete(images.keys().next().value as string);
    notify();
  }

  function cancelLoads(onlineOnly = false) {
    for (const [key, load] of iconLoads) {
      if (onlineOnly && !load.online) continue;
      iconLoads.delete(key);
      load.controller.abort();
    }
  }

  async function fetchIcon(entry: DappCatalogEntry, signal: AbortSignal, online: boolean) {
    const key = entry.id;
    const diskKey = JSON.stringify([input.networkId, key]);
    const current = () => !closed && state.enabled && !signal.aborted;
    const readable = () => current() && online && iconReadable;
    const fresh = (image: CachedDappIcon) => now() - image.savedAtUnixMs < DAPP_ICON_WINNER_TTL_MS;
    let fallback = images.get(key);
    if (!matching(entry, fallback)) fallback = undefined;
    if (fallback && fresh(fallback)) return fallback.dataUri;
    if (!fallback && input.diskCache) {
      try {
        const stored = await input.diskCache.read(diskKey);
        if (!current()) return;
        if (matching(entry, stored)) {
          fallback = stored;
          remember(key, stored);
          if (fresh(stored)) return stored.dataUri;
        }
      } catch {
        // Local cache failure is a display miss, not a catalog failure.
      }
    }
    if (!readable()) return current() ? fallback?.dataUri : undefined;
    const candidateUrls = candidates(entry);
    const pref = cached(key)?.iconPreference;
    const urls =
      pref?.winner && (pref.winnerExpiresAt ?? 0) > now() && candidateUrls.includes(pref.winner)
        ? [pref.winner, ...candidateUrls.filter(item => item !== pref.winner)]
        : candidateUrls;
    const failures = { ...pref?.failures };
    for (const url of urls) {
      if (!readable()) return;
      if ((failures[url] ?? 0) > now()) continue;
      try {
        const image = await (input.transport.readDappIcon?.(url, signal) ?? input.transport.readIcon(url, signal));
        if (!readable() || !candidates(entry).includes(url)) return;
        const prefix = image.mimeType === 'image/svg+xml' ? svgIconPrefix : 'data:' + image.mimeType + ';base64,';
        if (!image.dataUri.startsWith(prefix)) continue;
        const savedAtUnixMs = Math.floor(now());
        const stored = { ...image, sourceUrl: url, savedAtUnixMs };
        remember(key, stored);
        delete failures[url];
        write(key, latest => {
          const mergedFailures = { ...latest?.iconPreference?.failures, ...failures };
          delete mergedFailures[url];
          return {
            savedAtUnixMs: latest?.savedAtUnixMs ?? 0,
            ...(latest?.detail ? { detail: latest.detail } : {}),
            ...(latest?.retryAfterUnixMs ? { retryAfterUnixMs: latest.retryAfterUnixMs } : {}),
            iconPreference: {
              winner: url,
              winnerExpiresAt: savedAtUnixMs + DAPP_ICON_WINNER_TTL_MS,
              failures: mergedFailures,
            },
          };
        });
        // The disk cache only accepts native-validated raster images.
        if (current() && image.mimeType !== 'image/svg+xml') {
          try {
            await input.diskCache?.write(diskKey, url, image);
          } catch {
            // Keep the validated session image when disk storage is unavailable.
          }
        }
        return current() ? image.dataUri : undefined;
      } catch (error) {
        if (!readable()) return;
        const kind = publicAssetFailure(error);
        if (kind === 'cancelled') return;
        failures[url] = now() + (kind === 'transient' ? DAPP_DETAIL_RETRY_MS : DAPP_ICON_FAILURE_TTL_MS);
      }
    }
    if (readable() && urls.length > 0)
      write(key, latest => ({
        savedAtUnixMs: latest?.savedAtUnixMs ?? 0,
        ...(latest?.detail ? { detail: latest.detail } : {}),
        ...(latest?.retryAfterUnixMs ? { retryAfterUnixMs: latest.retryAfterUnixMs } : {}),
        iconPreference: {
          ...(latest?.iconPreference?.winner
            ? {
                winner: latest.iconPreference.winner,
                winnerExpiresAt: latest.iconPreference.winnerExpiresAt,
              }
            : {}),
          failures: { ...latest?.iconPreference?.failures, ...failures },
        },
      }));
    return current() && matching(entry, fallback) ? fallback.dataUri : undefined;
  }

  return {
    available,
    readCachedDetail(appId) {
      const snapshot = cached(appId);
      return snapshot?.detail
        ? { detail: snapshot.detail, fromCache: true, stale: true, refreshFailed: false }
        : undefined;
    },
    async loadDetail(appId, signal, forceRefresh = false) {
      if (closed || signal.aborted || !validDappIdentity(input.networkId, appId))
        throw new Error('dapp-detail-unavailable');
      const previous = cached(appId);
      const timestamp = now();
      if (
        !forceRefresh &&
        previous?.detail &&
        !previous.retryAfterUnixMs &&
        previous.savedAtUnixMs <= timestamp &&
        timestamp - previous.savedAtUnixMs < DAPP_DETAIL_TTL_MS
      ) {
        return { detail: previous.detail, fromCache: true, stale: false, refreshFailed: false };
      }
      if (!forceRefresh && (previous?.retryAfterUnixMs ?? 0) > timestamp) {
        if (previous?.detail) return { detail: previous.detail, fromCache: true, stale: true, refreshFailed: true };
        throw new Error('dapp-detail-unavailable');
      }
      const ticket = ++revision;
      detailRequests.set(appId, ticket);
      const controller = new AbortController();
      detailControllers.add(controller);
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort);
      if (signal.aborted) controller.abort();
      const isCurrent = () =>
        !closed && !signal.aborted && !controller.signal.aborted && detailRequests.get(appId) === ticket;
      try {
        if (!available) throw new Error('dapp-detail-native-transport-unavailable');
        const body = await input.transport.readText(DETAIL_BASE_URL + encodeURIComponent(appId), controller.signal);
        const detail = detailFromFchain(JSON.parse(body), input.networkId, appId);
        if (!detail) throw new Error('dapp-detail-invalid');
        if (!isCurrent()) throw new Error('dapp-detail-retired');
        write(appId, latest => ({
          savedAtUnixMs: Math.floor(now()),
          detail,
          ...(latest?.iconPreference ? { iconPreference: latest.iconPreference } : {}),
        }));
        return { detail, fromCache: false, stale: false, refreshFailed: false };
      } catch (error) {
        if (!isCurrent()) throw error;
        write(appId, latest => ({
          savedAtUnixMs: latest?.savedAtUnixMs ?? previous?.savedAtUnixMs ?? 0,
          ...((latest?.detail ?? previous?.detail) ? { detail: latest?.detail ?? previous?.detail } : {}),
          ...(latest?.iconPreference ? { iconPreference: latest.iconPreference } : {}),
          retryAfterUnixMs: Math.floor(now()) + DAPP_DETAIL_RETRY_MS,
        }));
        const fallback = cached(appId)?.detail ?? previous?.detail;
        if (fallback) return { detail: fallback, fromCache: true, stale: true, refreshFailed: true };
        throw new Error('dapp-detail-unavailable');
      } finally {
        signal.removeEventListener('abort', abort);
        detailControllers.delete(controller);
      }
    },
    getIconState: () => state,
    subscribeIcons(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setIconsEnabled(value) {
      if (closed || value === consent) return;
      consent = value;
      if (!value) {
        cancelLoads();
        images.clear();
      }
      input.diskCache?.setEnabled(value);
      notify(available && value);
    },
    setIconsReadable(value) {
      if (closed || value === iconReadable) return;
      iconReadable = value;
      if (!value) cancelLoads(true);
    },
    readIcon(entry) {
      if (closed || !available || !state.enabled) return;
      const stored = images.get(entry.id);
      if (!matching(entry, stored)) return;
      images.delete(entry.id);
      images.set(entry.id, stored);
      return stored.dataUri;
    },
    async loadIcon(entry, signal, allowNetwork = true) {
      if (closed || !available || !state.enabled || signal.aborted) return;
      const urls = candidates(entry);
      if (!urls.length) return;
      const key = entry.id;
      const online = allowNetwork && iconReadable;
      const signature = JSON.stringify([online, urls.slice().sort()]);
      let load = iconLoads.get(key);
      if (load && (load.signature !== signature || load.controller.signal.aborted)) {
        iconLoads.delete(key);
        load.controller.abort();
        load = undefined;
      }
      if (!load) {
        const controller = new AbortController();
        const created: IconLoad = {
          signature,
          online,
          controller,
          promise: fetchIcon(entry, controller.signal, online),
          consumers: 0,
        };
        iconLoads.set(key, created);
        load = created;
        const settled = () => {
          if (iconLoads.get(key) === created) iconLoads.delete(key);
        };
        created.promise.then(settled, settled);
      }
      const shared = load;
      shared.consumers += 1;
      return new Promise<string | undefined>(resolve => {
        let done = false;
        const finish = (uri?: string) => {
          if (done) return;
          done = true;
          signal.removeEventListener('abort', abort);
          shared.consumers -= 1;
          if (shared.consumers === 0 && iconLoads.get(key) === shared) {
            iconLoads.delete(key);
            shared.controller.abort();
          }
          resolve(uri);
        };
        const abort = () => finish();
        signal.addEventListener('abort', abort);
        if (signal.aborted) abort();
        shared.promise.then(uri => finish(signal.aborted || shared.controller.signal.aborted ? undefined : uri), abort);
      });
    },
    close() {
      if (closed) return;
      closed = true;
      for (const controller of detailControllers) controller.abort();
      cancelLoads();
      input.diskCache?.close();
      images.clear();
      listeners.clear();
      detailRequests.clear();
      input.transport.close();
    },
  };
}
