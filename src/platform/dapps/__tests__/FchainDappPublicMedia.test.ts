import {
  DAPP_DETAIL_RETRY_MS,
  DAPP_DETAIL_TTL_MS,
  DAPP_ICON_FAILURE_TTL_MS,
  DAPP_ICON_WINNER_TTL_MS,
  type DappDetailCacheRepository,
  type DappDetailSnapshot,
} from '../../../capabilities/dapp-catalog/dappDetails';
import type { DappCatalogEntry } from '../../../capabilities/dapp-catalog/catalog';
import { PublicAssetError, type SafePublicTransport } from '../../assets/NativeSafePublicTransport';
import type { CachedTokenIcon, TokenIconDiskCache } from '../../assets/NativeTokenIconCache';
import { createFchainDappPublicMedia } from '../FchainDappPublicMedia';

const icon = 'https://cdn.example.org/demo.png';
const alternate = 'https://cdn.example.org/demo2.png';
const sample: DappCatalogEntry = {
  id: 'demo.app',
  title: 'Demo',
  description: 'Brief',
  category: 'Tools',
  websiteUrl: 'https://demo.example.org/app',
  iconUrl: icon,
};
const remote = {
  stage: 'production',
  identifier: 'demo.app',
  name: 'Demo',
  shortDescription: 'Brief',
  description: 'The detailed directory description',
  developer: {
    name: 'Developer',
    websiteUrl: 'https://project.example.org/',
    termsUrl: 'https://project.example.org/terms',
    privacyUrl: 'http://127.0.0.1/private',
    supportUrl: 'https://project.example.org/support',
  },
  primaryCategory: 'Tools',
  iconUrl: alternate,
  launchUrls: { mainnet: 'https://demo.example.org/app', testnet: 'https://demo.example.org/test' },
};

function memoryCache() {
  const values = new Map<string, DappDetailSnapshot>();
  const cache: DappDetailCacheRepository = {
    read: (network, appId) => values.get(JSON.stringify([network, appId])),
    replace: jest.fn(snapshot => values.set(JSON.stringify([snapshot.networkId, snapshot.appId]), snapshot)),
  };
  return { cache, values };
}

describe('LC5 S14 dApp detail and icon candidate consumer', () => {
  it('holds 24-hour detail without network work and supports per-network exact identity', async () => {
    let now = 1000;
    const { cache } = memoryCache();
    const transport: SafePublicTransport = {
      available: true,
      readText: jest.fn(async () => JSON.stringify(remote)),
      readIcon: jest.fn(),
      close: jest.fn(),
    };
    const service = createFchainDappPublicMedia({ networkId: 'stellar-mainnet', cache, transport, now: () => now });
    const first = await service.loadDetail('demo.app', new AbortController().signal);
    expect(first).toMatchObject({
      detail: { id: 'demo.app', developerName: 'Developer', iconUrl: alternate },
      fromCache: false,
      stale: false,
    });
    expect(transport.readText).toHaveBeenCalledWith(
      'https://dapp.fchain.io/v1/dapps/demo.app',
      expect.any(AbortSignal),
    );
    expect(first.detail).toMatchObject({
      developerWebsite: remote.developer.websiteUrl,
      termsUrl: remote.developer.termsUrl,
      supportUrl: remote.developer.supportUrl,
      supportedNetworks: ['stellar-mainnet', 'stellar-testnet'],
    });
    expect(first.detail.privacyUrl).toBeUndefined();
    expect(service.readCachedDetail('demo.app')?.detail.longDescription).toBe(remote.description);
    now += DAPP_DETAIL_TTL_MS - 1;
    expect(await service.loadDetail('demo.app', new AbortController().signal)).toMatchObject({
      fromCache: true,
      stale: false,
    });
    expect(transport.readText).toHaveBeenCalledTimes(1);
    const testnet = createFchainDappPublicMedia({
      networkId: 'stellar-testnet',
      cache,
      transport: { ...transport, close: jest.fn() },
      now: () => now,
    });
    expect(testnet.readCachedDetail('demo.app')).toBeUndefined();
    service.close();
    testnet.close();
  });

  it('retains the previous detail across offline failure and retries after 30-second cooldown', async () => {
    let now = 1000;
    const { cache } = memoryCache();
    let offline = false;
    const readText = jest.fn(async () => {
      if (offline) throw new Error('offline');
      return JSON.stringify(remote);
    });
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      now: () => now,
      transport: { available: true, readText, readIcon: jest.fn(), close: jest.fn() },
    });
    await service.loadDetail('demo.app', new AbortController().signal);
    now += DAPP_DETAIL_TTL_MS;
    offline = true;
    const failed = await service.loadDetail('demo.app', new AbortController().signal);
    expect(failed).toMatchObject({ fromCache: true, stale: true, refreshFailed: true });
    now += DAPP_DETAIL_RETRY_MS - 1;
    await service.loadDetail('demo.app', new AbortController().signal);
    expect(readText).toHaveBeenCalledTimes(2);
    now += 1;
    offline = false;
    await expect(service.loadDetail('demo.app', new AbortController().signal)).resolves.toMatchObject({
      fromCache: false,
      stale: false,
      refreshFailed: false,
    });
    expect(readText).toHaveBeenCalledTimes(3);
    service.close();
  });

  it('rejects invalid and outdated detail responses rather than poisoning the last-good cache', async () => {
    const { cache } = memoryCache();
    let nextResponse!: (value: string) => void;
    const readText = jest.fn(
      () =>
        new Promise<string>(resolve => {
          nextResponse = resolve;
        }),
    );
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      transport: { available: true, readText, readIcon: jest.fn(), close: jest.fn() },
    });
    const abort = new AbortController();
    const pending = service.loadDetail('demo.app', abort.signal);
    abort.abort();
    nextResponse(JSON.stringify(remote));
    await expect(pending).rejects.toThrow();
    expect(service.readCachedDetail('demo.app')).toBeUndefined();
    await expect(service.loadDetail('../secret', new AbortController().signal)).rejects.toThrow();
    expect(readText).toHaveBeenCalledTimes(1);
    service.close();
  });

  it('honors saved opt-out, caches only local data and records winner/failure evidence', async () => {
    let now = 10_000;
    const { cache } = memoryCache();
    const readIcon = jest.fn(async (url: string) => {
      if (url === icon) throw new PublicAssetError('invalid');
      return { mimeType: 'image/png' as const, dataUri: 'data:image/png;base64,iVBORw0KGgo=' };
    });
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      now: () => now,
      initialEnabled: false,
      transport: { available: true, readText: jest.fn(async () => JSON.stringify(remote)), readIcon, close: jest.fn() },
    });
    expect(service.getIconState().enabled).toBe(false);
    expect(await service.loadIcon(sample, new AbortController().signal)).toBeUndefined();
    expect(readIcon).not.toHaveBeenCalled();

    // The detail provides the secondary icon candidate. No details fetched
    // automatically by loading list icons.
    await service.loadDetail('demo.app', new AbortController().signal);
    service.setIconsEnabled(true);
    expect(await service.loadIcon(sample, new AbortController().signal)).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(readIcon).toHaveBeenCalledTimes(2);
    expect(service.readIcon(sample)).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(cache.read('stellar-mainnet', 'demo.app')?.iconPreference).toMatchObject({
      winner: alternate,
      failures: { [icon]: now + DAPP_ICON_FAILURE_TTL_MS },
    });

    now += 10 * 60 * 1000;
    expect(service.readIcon(sample)).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(await service.loadIcon(sample, new AbortController().signal)).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(readIcon).toHaveBeenCalledTimes(2); // Fresh image remains usable for 30 days.
    service.setIconsEnabled(false);
    expect(service.readIcon(sample)).toBeUndefined();
    await service.loadIcon(sample, new AbortController().signal);
    expect(readIcon).toHaveBeenCalledTimes(2);
    service.close();
  });

  it('uses only a validated detail icon when the list has no icon and never discovers a favicon automatically', async () => {
    const { cache } = memoryCache();
    const readIcon = jest.fn(async () => ({
      mimeType: 'image/png' as const,
      dataUri: 'data:image/png;base64,iVBORw0KGgo=',
    }));
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      transport: { available: true, readText: jest.fn(async () => JSON.stringify(remote)), readIcon, close: jest.fn() },
    });
    const listEntry = { ...sample, iconUrl: undefined };
    expect(await service.loadIcon(listEntry, new AbortController().signal)).toBeUndefined();
    await service.loadDetail('demo.app', new AbortController().signal);
    expect(service.getIconState().enabled).toBe(true);
    expect(await service.loadIcon(listEntry, new AbortController().signal)).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(readIcon).toHaveBeenCalledWith(alternate, expect.any(AbortSignal));
    expect(service.readIcon(listEntry)).toBe('data:image/png;base64,iVBORw0KGgo=');
    service.close();
  });

  it('keeps the complete old detail when a new response has a wrong identity or dangerous link', async () => {
    let response: Record<string, unknown> = remote;
    const { cache } = memoryCache();
    let now = 500;
    const readText = jest.fn(async () => JSON.stringify(response));
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      now: () => now,
      transport: { available: true, readText, readIcon: jest.fn(), close: jest.fn() },
    });
    const previous = await service.loadDetail('demo.app', new AbortController().signal);
    now += DAPP_DETAIL_TTL_MS;
    response = { ...remote, identifier: 'another.app' };
    expect(await service.loadDetail('demo.app', new AbortController().signal)).toMatchObject({
      detail: previous.detail,
      fromCache: true,
      stale: true,
      refreshFailed: true,
    });
    const saved = cache.read('stellar-mainnet', 'demo.app');
    expect(saved?.detail).toEqual(previous.detail);
    expect(saved?.savedAtUnixMs).toBe(500);
    now += DAPP_DETAIL_RETRY_MS;
    response = { ...remote, launchUrls: { mainnet: 'http://127.0.0.1/', testnet: 'https://safe.example.org/' } };
    expect(await service.loadDetail('demo.app', new AbortController().signal)).toMatchObject({
      detail: previous.detail,
      fromCache: true,
      stale: true,
      refreshFailed: true,
    });
    expect(cache.read('stellar-mainnet', 'demo.app')?.detail).toEqual(previous.detail);
    service.close();
  });

  it.each(['icon-first', 'detail-first'] as const)(
    'preserves both cached detail and icon evidence when %s finishes first',
    async completionOrder => {
      let now = 10_000;
      const { cache } = memoryCache();
      const oldDetail = { ...remote, description: 'Original directory description' };
      const updatedDetail = { ...remote, description: 'Refreshed directory description' };
      let replyDetail!: (body: string) => void;
      const pendingDetailResponse = new Promise<string>(resolve => {
        replyDetail = resolve;
      });
      let detailCalls = 0;
      const readText = jest.fn(() => {
        detailCalls += 1;
        return detailCalls === 1 ? Promise.resolve(JSON.stringify(oldDetail)) : pendingDetailResponse;
      });
      const imageResult = { mimeType: 'image/png' as const, dataUri: 'data:image/png;base64,iVBORw0KGgo=' };
      let replyIcon!: (value: typeof imageResult) => void;
      const pendingIconResponse = new Promise<typeof imageResult>(resolve => {
        replyIcon = resolve;
      });
      const readIcon = jest.fn((url: string) =>
        url === icon ? Promise.reject(new PublicAssetError('invalid')) : pendingIconResponse,
      );
      const service = createFchainDappPublicMedia({
        networkId: 'stellar-mainnet',
        cache,
        transport: { available: true, readText, readIcon, close: jest.fn() },
        now: () => now,
      });

      await service.loadDetail('demo.app', new AbortController().signal);
      now += DAPP_DETAIL_TTL_MS;
      service.setIconsEnabled(true);
      const refresh = service.loadDetail('demo.app', new AbortController().signal);
      const iconLoad = service.loadIcon(sample, new AbortController().signal);

      if (completionOrder === 'icon-first') {
        replyIcon(imageResult);
        await expect(iconLoad).resolves.toBe(imageResult.dataUri);
        replyDetail(JSON.stringify(updatedDetail));
        await expect(refresh).resolves.toMatchObject({ detail: { longDescription: updatedDetail.description } });
      } else {
        replyDetail(JSON.stringify(updatedDetail));
        await expect(refresh).resolves.toMatchObject({ detail: { longDescription: updatedDetail.description } });
        replyIcon(imageResult);
        await expect(iconLoad).resolves.toBe(imageResult.dataUri);
      }

      const saved = cache.read('stellar-mainnet', sample.id);
      expect(saved?.detail?.longDescription).toBe(updatedDetail.description);
      expect(saved?.savedAtUnixMs).toBe(now);
      expect(saved?.retryAfterUnixMs).toBeUndefined();
      expect(saved?.iconPreference).toMatchObject({
        winner: alternate,
        failures: { [icon]: now + DAPP_ICON_FAILURE_TTL_MS },
      });
      service.close();
    },
  );

  it('preserves an icon winner when a concurrent detail refresh fails', async () => {
    let now = 10_000;
    const { cache } = memoryCache();
    let rejectRefresh!: (error: Error) => void;
    const pendingRefresh = new Promise<string>((_, reject) => {
      rejectRefresh = reject;
    });
    let calls = 0;
    const readText = jest.fn(() => {
      calls += 1;
      return calls === 1 ? Promise.resolve(JSON.stringify(remote)) : pendingRefresh;
    });
    const readIcon = jest.fn((url: string) =>
      url === icon
        ? Promise.reject(new PublicAssetError('invalid'))
        : Promise.resolve({ mimeType: 'image/png' as const, dataUri: 'data:image/png;base64,iVBORw0KGgo=' }),
    );
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      now: () => now,
      transport: { available: true, readText, readIcon, close: jest.fn() },
    });

    await service.loadDetail(sample.id, new AbortController().signal);
    now += DAPP_DETAIL_TTL_MS;
    service.setIconsEnabled(true);
    const refresh = service.loadDetail(sample.id, new AbortController().signal);
    await service.loadIcon(sample, new AbortController().signal);
    rejectRefresh(new Error('offline'));
    await expect(refresh).resolves.toMatchObject({ fromCache: true, stale: true, refreshFailed: true });

    expect(cache.read('stellar-mainnet', sample.id)).toMatchObject({
      retryAfterUnixMs: now + DAPP_DETAIL_RETRY_MS,
      iconPreference: {
        winner: alternate,
        failures: { [icon]: now + DAPP_ICON_FAILURE_TTL_MS },
      },
    });
    service.close();
  });

  it('preserves freshly refreshed details when all concurrent icon candidates fail', async () => {
    let now = 10_000;
    const { cache } = memoryCache();
    const refreshed = { ...remote, description: 'New detail must survive rejected icons' };
    let finishRefresh!: (body: string) => void;
    const pendingRefresh = new Promise<string>(resolve => {
      finishRefresh = resolve;
    });
    let calls = 0;
    const readText = jest.fn(() => {
      calls += 1;
      return calls === 1 ? Promise.resolve(JSON.stringify(remote)) : pendingRefresh;
    });
    let rejectPrimaryIcon!: (error: Error) => void;
    const pendingPrimaryIcon = new Promise<never>((_, reject) => {
      rejectPrimaryIcon = reject;
    });
    const readIcon = jest.fn((url: string) =>
      url === icon ? pendingPrimaryIcon : Promise.reject(new PublicAssetError('invalid')),
    );
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache,
      now: () => now,
      transport: { available: true, readText, readIcon, close: jest.fn() },
    });

    await service.loadDetail(sample.id, new AbortController().signal);
    now += DAPP_DETAIL_TTL_MS;
    service.setIconsEnabled(true);
    const refresh = service.loadDetail(sample.id, new AbortController().signal);
    const iconLoad = service.loadIcon(sample, new AbortController().signal);
    finishRefresh(JSON.stringify(refreshed));
    await expect(refresh).resolves.toMatchObject({ detail: { longDescription: refreshed.description } });
    rejectPrimaryIcon(new PublicAssetError('invalid'));
    await expect(iconLoad).resolves.toBeUndefined();

    expect(cache.read('stellar-mainnet', sample.id)).toMatchObject({
      savedAtUnixMs: now,
      detail: { longDescription: refreshed.description },
      iconPreference: {
        failures: {
          [icon]: now + DAPP_ICON_FAILURE_TTL_MS,
          [alternate]: now + DAPP_ICON_FAILURE_TTL_MS,
        },
      },
    });
    service.close();
  });

  it('never issues dApp icon requests when native module is unavailable or the session is retired', async () => {
    const readIcon = jest.fn();
    const transport: SafePublicTransport = {
      available: false,
      readText: jest.fn(),
      readIcon,
      close: jest.fn(),
    };
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache: memoryCache().cache,
      transport,
    });
    expect(service.available).toBe(false);
    service.setIconsEnabled(true);
    expect(service.getIconState().enabled).toBe(false);
    await service.loadIcon(sample, new AbortController().signal);
    expect(readIcon).not.toHaveBeenCalled();
    await expect(service.loadDetail('demo.app', new AbortController().signal)).rejects.toThrow();
    service.close();
    expect(transport.close).toHaveBeenCalledTimes(1);
  });
});

describe('network-scoped dApp icon bytes', () => {
  const image = { mimeType: 'image/png' as const, dataUri: 'data:image/png;base64,iVBORw0KGgo=' };

  it('hydrates private list rows only from local bytes, even online, without fetching missing icons or detail metadata', async () => {
    const now = 11_000;
    const read = jest.fn(async (key: string) => key === JSON.stringify(['stellar-testnet', sample.id])
      ? { ...image, sourceUrl: icon, savedAtUnixMs: now } : undefined);
    const transport = { available: true, readText: jest.fn(), readDappIcon: jest.fn(), readIcon: jest.fn(), close: jest.fn() };
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-testnet', cache: memoryCache().cache, initialEnabled: true, now: () => now, transport,
      diskCache: { read, setEnabled: jest.fn(), write: jest.fn(), remove: jest.fn(), close: jest.fn() },
    });
    service.setIconsReadable(true);
    const signal = new AbortController().signal;
    expect(await service.loadIcon(sample, signal, false)).toBe(image.dataUri);
    expect(await service.loadIcon({ ...sample, id: 'no.disk' }, signal, false)).toBeUndefined();
    expect(await service.loadIcon({ ...sample, id: 'no.metadata', iconUrl: undefined }, signal, false)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
    expect(transport.readText).not.toHaveBeenCalled();
    expect(transport.readDappIcon).not.toHaveBeenCalled();
    expect(transport.readIcon).not.toHaveBeenCalled();
    service.close();
  });

  it('reopens a disk image offline, refreshes after 30 days, and rejects a changed source or network', async () => {
    let now = 10_000;
    const bytes = new Map<string, CachedTokenIcon>();
    const cache = memoryCache().cache;
    const makeDisk = (): TokenIconDiskCache => ({
      setEnabled: value => {
        if (!value) bytes.clear();
      },
      read: async key => bytes.get(key),
      write: async (key, sourceUrl, value) => {
        bytes.set(key, { ...value, sourceUrl, savedAtUnixMs: now });
      },
      remove: async key => {
        bytes.delete(key);
      },
      close: jest.fn(),
    });
    const readIcon = jest.fn(async () => image);
    const makeService = (networkId = 'stellar-mainnet') =>
      createFchainDappPublicMedia({
        networkId,
        cache,
        diskCache: makeDisk(),
        now: () => now,
        transport: { available: true, readText: jest.fn(), readIcon, close: jest.fn() },
      });
    const signal = new AbortController().signal;
    const original = makeService();
    expect(await original.loadIcon(sample, signal)).toBe(image.dataUri);
    original.close();
    now += DAPP_ICON_WINNER_TTL_MS - 1;
    const reopened = makeService();
    reopened.setIconsReadable(false);
    expect(await reopened.loadIcon(sample, signal, false)).toBe(image.dataUri);
    expect(readIcon).toHaveBeenCalledTimes(1);
    const otherNetwork = makeService('stellar-testnet');
    expect(await otherNetwork.loadIcon(sample, signal, false)).toBeUndefined();
    expect(await reopened.loadIcon({ ...sample, iconUrl: alternate }, signal, false)).toBeUndefined();
    expect(reopened.readIcon({ ...sample, iconUrl: alternate })).toBeUndefined();
    now += 1;
    reopened.setIconsReadable(true);
    expect(await reopened.loadIcon(sample, signal)).toBe(image.dataUri);
    expect(readIcon).toHaveBeenCalledTimes(2);
    reopened.setIconsEnabled(false);
    expect(bytes.size).toBe(0);
    expect(reopened.readIcon(sample)).toBeUndefined();
    reopened.close();
    otherNetwork.close();
  });

  it('shares one download and does not cancel the other visible consumer', async () => {
    let complete!: (value: typeof image) => void;
    const readIcon = jest.fn(
      () =>
        new Promise<typeof image>(resolve => {
          complete = resolve;
        }),
    );
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache: memoryCache().cache,
      transport: { available: true, readText: jest.fn(), readIcon, close: jest.fn() },
    });
    const first = new AbortController();
    const second = new AbortController();
    const a = service.loadIcon(sample, first.signal);
    const b = service.loadIcon(sample, second.signal);
    first.abort();
    await expect(a).resolves.toBeUndefined();
    expect(readIcon).toHaveBeenCalledTimes(1);
    complete(image);
    await expect(b).resolves.toBe(image.dataUri);
    expect(service.readIcon(sample)).toBe(image.dataUri);
    service.close();
  });

  it('discards late completion after opt-out, including a rapid re-enable', async () => {
    let complete!: (value: typeof image) => void;
    const diskCache: TokenIconDiskCache = {
      setEnabled: jest.fn(),
      read: jest.fn(async () => undefined),
      write: jest.fn(),
      remove: jest.fn(),
      close: jest.fn(),
    };
    const readIcon = jest.fn(
      () =>
        new Promise<typeof image>(resolve => {
          complete = resolve;
        }),
    );
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache: memoryCache().cache,
      diskCache,
      transport: { available: true, readText: jest.fn(), readIcon, close: jest.fn() },
    });
    const pending = service.loadIcon(sample, new AbortController().signal);
    await Promise.resolve();
    expect(readIcon).toHaveBeenCalledTimes(1);
    service.setIconsEnabled(false);
    service.setIconsEnabled(true);
    complete(image);
    await expect(pending).resolves.toBeUndefined();
    expect(service.readIcon(sample)).toBeUndefined();
    expect(diskCache.write).not.toHaveBeenCalled();
    service.close();
  });

  it('uses a short retry for transient queue or network errors', async () => {
    let now = 1000;
    const readIcon = jest.fn().mockRejectedValueOnce(new PublicAssetError('transient')).mockResolvedValue(image);
    const service = createFchainDappPublicMedia({
      networkId: 'stellar-mainnet',
      cache: memoryCache().cache,
      now: () => now,
      transport: { available: true, readText: jest.fn(), readIcon, close: jest.fn() },
    });
    const signal = new AbortController().signal;
    await expect(service.loadIcon(sample, signal)).resolves.toBeUndefined();
    now += DAPP_DETAIL_RETRY_MS - 1;
    await expect(service.loadIcon(sample, signal)).resolves.toBeUndefined();
    expect(readIcon).toHaveBeenCalledTimes(1);
    now += 1;
    await expect(service.loadIcon(sample, signal)).resolves.toBe(image.dataUri);
    expect(readIcon).toHaveBeenCalledTimes(2);
    service.close();
  });
});

it('uses the vector-aware transport only for directory logos and keeps normalized vectors out of raster disk storage', async () => {
  const svg = 'data:image/svg+xml,<svg viewBox="0 0 32 32"><path d="M 0 0 L 1 1"/></svg>';
  const diskCache = {
    read: jest.fn(),
    write: jest.fn(),
    remove: jest.fn(),
    setEnabled: jest.fn(),
    close: jest.fn(),
  };
  const transport: SafePublicTransport = {
    available: true,
    readText: jest.fn(),
    readIcon: jest.fn(),
    readDappIcon: jest.fn(async () => ({ mimeType: 'image/svg+xml' as const, dataUri: svg })),
    close: jest.fn(),
  };
  const media = createFchainDappPublicMedia({
    networkId: 'stellar-mainnet',
    cache: memoryCache().cache,
    transport,
    diskCache,
  });
  const signal = new AbortController().signal;
  await expect(media.loadIcon(sample, signal)).resolves.toBe(svg);
  expect(media.readIcon(sample)).toBe(svg);
  expect(transport.readDappIcon).toHaveBeenCalledTimes(1);
  expect(transport.readIcon).not.toHaveBeenCalled();
  expect(diskCache.write).not.toHaveBeenCalled();
  media.setIconsEnabled(false);
  expect(media.readIcon(sample)).toBeUndefined();
  await expect(media.loadIcon(sample, signal)).resolves.toBeUndefined();
  expect(transport.readDappIcon).toHaveBeenCalledTimes(1);
  media.close();
});
