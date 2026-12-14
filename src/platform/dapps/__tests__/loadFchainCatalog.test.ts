import {
  normalizeDappCatalogCache,
  type DappCatalogCacheRepository,
  type DappCatalogCacheSnapshot,
} from '../../../capabilities/dapp-catalog/catalogCache';
import { catalogEntriesFromFchain, catalogFromFchain, createFchainCatalog } from '../loadFchainCatalog';

const payload = {
  schemaVersion: 1,
  revision: 'rev-1',
  featured: [],
  all: [
    {
      identifier: 'demo',
      name: 'Demo',
      shortDescription: 'A public listing',
      primaryCategory: 'Tools',
      stage: 'production',
      launchUrls: { testnet: 'https://demo.example.org/app', mainnet: 'https://demo.example.org/main' },
    },
    {
      identifier: 'main-only',
      name: 'Main',
      shortDescription: 'Only on mainnet',
      primaryCategory: 'Tools',
      stage: 'production',
      launchUrls: { mainnet: 'https://main.example.org/' },
    },
  ],
};

function memoryCache(): DappCatalogCacheRepository & {
  snapshot: (networkId: string) => DappCatalogCacheSnapshot | undefined;
} {
  const records = new Map<string, DappCatalogCacheSnapshot>();
  return {
    read: networkId => records.get(networkId),
    replace: value => {
      const checked = normalizeDappCatalogCache(value, value.networkId);
      if (!checked) throw new Error('bad-cache');
      records.set(checked.networkId, checked);
    },
    snapshot: networkId => records.get(networkId),
  };
}

describe('S14 FChain public catalog', () => {
  it('uses only public HTTPS URLs from the active network; a listing never grants access', () => {
    expect(catalogEntriesFromFchain(payload, 'stellar-testnet')).toEqual([
      {
        id: 'demo',
        title: 'Demo',
        description: 'A public listing',
        category: 'Tools',
        websiteUrl: 'https://demo.example.org/app',
      },
    ]);
    expect(catalogEntriesFromFchain(payload, 'stellar-mainnet').map(e => e.id)).toEqual(['demo', 'main-only']);
    expect(() =>
      catalogEntriesFromFchain(
        { ...payload, all: [{ ...payload.all[0], launchUrls: { testnet: 'http://localhost/' } }] },
        'stellar-testnet',
      ),
    ).toThrow('dapp-catalog-entry');
  });

  it('keeps sanitized icon candidates but never fails a valid catalog row for a bad optional icon', () => {
    const source = payload.all[0];
    const icon = 'https://cdn.example.org/demo.png';
    const safe = catalogEntriesFromFchain({ ...payload, all: [{ ...source, iconUrl: icon }] }, 'stellar-mainnet');
    expect(safe).toMatchObject([{ id: 'demo', iconUrl: icon }]);
    for (const candidate of [
      'http://127.0.0.1/private.png',
      'https://localhost/favicon.png',
      'https://user:password@cdn.example.org/app.png',
      'data:image/png;base64,iVBORw0KGgo=',
    ]) {
      const normalized = catalogEntriesFromFchain(
        { ...payload, all: [{ ...source, iconUrl: candidate }] },
        'stellar-mainnet',
      );
      expect(normalized).toEqual([
        {
          id: 'demo',
          title: 'Demo',
          description: 'A public listing',
          category: 'Tools',
          websiteUrl: 'https://demo.example.org/main',
        },
      ]);
    }
  });

  it('rejects unsupported networks without fetching or reusing testnet URLs', async () => {
    const fetchImpl = jest.fn();
    const catalog = createFchainCatalog({
      cache: memoryCache(),
      networkId: 'stellar-futurenet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(catalog.load()).resolves.toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('stores the network-scoped result, conditional GET, and reports stale fallback on failure', async () => {
    const cache = memoryCache();
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200, headers: { etag: '"revision"' } }))
      .mockRejectedValueOnce(new Error('offline'));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 20,
    });

    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready', entries: [{ id: 'demo' }] });
    expect(cache.snapshot('stellar-testnet')?.etag).toBe('"revision"');
    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready', stale: true, entries: [{ id: 'demo' }] });
    expect(fetchImpl.mock.calls[1][1].headers['If-None-Match']).toBe('"revision"');
    expect(cache.snapshot('stellar-mainnet')).toBeUndefined();
  });

  it('requires composition to opt the pinned directory into automatic read access', async () => {
    const row = catalogEntriesFromFchain(payload, 'stellar-testnet')[0];
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
    const catalog = createFchainCatalog({ cache: memoryCache(), networkId: 'stellar-testnet', fetchImpl });
    await catalog.load();
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
  });

  it('attests only a fresh validated live FChain row with exact id and network URL', async () => {
    let now = 1000;
    const cache = memoryCache();
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => now,
      trustLiveDirectory: true,
    });
    const row = catalogEntriesFromFchain(payload, 'stellar-testnet')[0];

    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
    expect(catalog.readCached?.()).toEqual({ kind: 'unavailable' });
    await catalog.load();
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(true);
    expect(catalog.isTrustedLiveEntry?.({ ...row, websiteUrl: 'https://other.example.org/' })).toBe(false);
    expect(catalog.isTrustedLiveEntry?.({ ...row, id: 'impostor' })).toBe(false);
    expect(
      catalog.isTrustedLiveEntry?.({
        ...row,
        websiteUrl: 'https://demo.example.org/main',
      }),
    ).toBe(false);
    now += 5 * 60 * 1000 + 1;
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
    // Persisted public rows never resurrect live session attestation.
    const restarted = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => now,
    });
    expect(restarted.readCached?.()).toMatchObject({ kind: 'ready', stale: true });
    expect(restarted.isTrustedLiveEntry?.(row)).toBe(false);
  });

  it('retires live trust when revalidating, restores it only on real conditional 304, and clears on error', async () => {
    let now = 1000;
    const cache = memoryCache();
    let release!: (response: Response) => void;
    const refresh = new Promise<Response>(resolve => {
      release = resolve;
    });
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200, headers: { etag: '"rev"' } }))
      .mockReturnValueOnce(refresh)
      .mockRejectedValueOnce(new Error('network-offline'));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => now,
      trustLiveDirectory: true,
    });
    const row = catalogEntriesFromFchain(payload, 'stellar-testnet')[0];
    await catalog.load();
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(true);

    const refreshing = catalog.load();
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
    now += 100;
    release(new Response(null, { status: 304 }));
    await expect(refreshing).resolves.toMatchObject({ kind: 'ready' });
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(true);
    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready', stale: true });
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
    catalog.close();
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
  });

  it('does not send a persisted validator or trust a cold-session 304, then trusts a fresh 200', async () => {
    const cache = memoryCache();
    const response = () => new Response(JSON.stringify(payload), { status: 200, headers: { etag: '"rev"' } });
    const seed = createFchainCatalog({ cache, networkId: 'stellar-testnet', fetchImpl: async () => response() });
    await seed.load();
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(response());
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl,
      trustLiveDirectory: true,
    });
    const row = catalogEntriesFromFchain(payload, 'stellar-testnet')[0];
    expect(catalog.readCached?.()).toMatchObject({ kind: 'ready', stale: true });
    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready', stale: true });
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({ Accept: 'application/json', 'Cache-Control': 'no-cache' });
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(false);
    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready' });
    expect(catalog.isTrustedLiveEntry?.(row)).toBe(true);
  });

  it('reuses only same-session live directory results, without extending trust or crossing network boundaries', async () => {
    let now = 1_000;
    const cache = memoryCache();
    const fetchImpl = jest.fn().mockImplementation(async () => new Response(JSON.stringify(payload)));
    const networkId = 'stellar-testnet';
    const opts = { cache, networkId, fetchImpl, now: () => now, trustLiveDirectory: true };
    const catalog = createFchainCatalog(opts);
    const entry = catalogEntriesFromFchain(payload, networkId)[0];
    expect(catalog.readReusable()).toBeUndefined();
    await catalog.load();

    now += 299_999;
    expect(catalog.readReusable()).toMatchObject({ kind: 'ready', entries: [entry] });
    expect(catalog.readReusable()).not.toHaveProperty('stale');
    expect(catalog.isTrustedLiveEntry?.(entry)).toBe(true);
    const reopened = createFchainCatalog(opts);
    expect(reopened.readReusable()).toBeUndefined();
    expect(reopened.readCached()).toMatchObject({ kind: 'ready', entries: [entry], stale: true });
    expect(reopened.isTrustedLiveEntry?.(entry)).toBe(false);
    expect(createFchainCatalog({ ...opts, networkId: 'stellar-mainnet' }).readReusable()).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    now += 2;
    expect(catalog.readReusable()).toBeUndefined();
    expect(reopened.readReusable()).toBeUndefined();
    expect(catalog.readCached()).toMatchObject({ kind: 'ready', entries: [entry], stale: true });
    expect(catalog.isTrustedLiveEntry?.(entry)).toBe(false);

    await catalog.load();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(catalog.isTrustedLiveEntry?.(entry)).toBe(true);
    catalog.close();
    expect(catalog.readReusable()).toBeUndefined();
  });

  it('reuses a real empty response after a genuine 304 without promoting persisted rows', async () => {
    let now = 1_000;
    const cache = memoryCache();
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ schemaVersion: 1, all: [] }), {
        headers: { etag: '"verified-empty"' },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const opts = { cache, networkId: 'stellar-testnet', fetchImpl, now: () => now, trustLiveDirectory: true };
    const catalog = createFchainCatalog(opts);
    await catalog.load();
    now += 300_001;
    expect(catalog.readReusable()).toBeUndefined();
    await catalog.load();
    expect(catalog.readReusable()).toEqual({ kind: 'ready', entries: [] });
    const reopened = createFchainCatalog(opts);
    expect(reopened.readReusable()).toBeUndefined();
    expect(reopened.readCached()).toEqual({ kind: 'ready', entries: [], stale: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('uses 304 as validated fresh cache, without stale warning', async () => {
    const cache = memoryCache();
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200, headers: { etag: '"rev"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 20,
    });
    await catalog.load();
    const result = await catalog.load();
    expect(result.kind).toBe('ready');
    expect(result).not.toHaveProperty('stale');
  });

  it('treats unexpected schema as error, not a legitimate empty catalog', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify({ all: [] }), { status: 200 }));
    const cache = memoryCache();
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(catalog.load()).rejects.toThrow('dapp-catalog-unavailable');
    expect(cache.snapshot('stellar-testnet')).toBeUndefined();
  });

  it('does not reuse a different network cache when the request fails', async () => {
    const cache = memoryCache();
    cache.replace({
      schemaVersion: 1,
      networkId: 'stellar-mainnet',
      savedAtUnixMs: 20,
      entries: [
        { id: 'main', title: 'Main', description: 'Main', category: 'Tools', websiteUrl: 'https://main.example.org/' },
      ],
    });
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch,
    });
    await expect(catalog.load()).rejects.toThrow('dapp-catalog-unavailable');
  });

  it('keeps a prior snapshot when a remote schema changes unexpectedly', async () => {
    const cache = memoryCache();
    cache.replace({
      schemaVersion: 1,
      networkId: 'stellar-testnet',
      savedAtUnixMs: 20,
      entries: [
        { id: 'old', title: 'Old', description: 'Old', category: 'Tools', websiteUrl: 'https://old.example.org/' },
      ],
    });
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ schemaVersion: 2, all: [] }), { status: 200 }),
        ) as unknown as typeof fetch,
    });
    await expect(catalog.load()).resolves.toMatchObject({ kind: 'ready', stale: true, entries: [{ id: 'old' }] });
    expect(cache.snapshot('stellar-testnet')?.entries[0].id).toBe('old');
  });
  it.each([
    ['missing active fields', { schemaVersion: 1, all: [{ stage: 'production' }] }],
    [
      'bad active URL',
      { schemaVersion: 1, all: [{ ...payload.all[0], launchUrls: { testnet: 'http://localhost/' } }] },
    ],
    ['mixed valid and malformed active rows', { schemaVersion: 1, all: [payload.all[0], { stage: 'beta' }] }],
    ['nonobject catalog row', { schemaVersion: 1, all: [null] }],
    ['missing stage', { schemaVersion: 1, all: [{ ...payload.all[0], stage: undefined }] }],
  ])('keeps valid cache and offline restart after %s', async (_case, body) => {
    const cache = memoryCache();
    const old = {
      schemaVersion: 1 as const,
      networkId: 'stellar-testnet',
      savedAtUnixMs: 123,
      entries: [
        {
          id: 'saved',
          title: 'Saved',
          description: 'Old verified cache',
          category: 'Tools',
          websiteUrl: 'https://saved.example.org/',
        },
      ],
    };
    cache.replace(old);
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch,
      now: () => 999,
    });
    await expect(catalog.load()).resolves.toMatchObject({
      kind: 'ready',
      stale: true,
      entries: [{ id: 'saved' }],
    });
    expect(cache.snapshot('stellar-testnet')).toEqual(old);

    // Simulated offline restart: a new Catalog instance must hydrate the same previous cache.
    const fetchImpl = jest.fn();
    const restarted = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(restarted.readCached()).toMatchObject({
      kind: 'ready',
      stale: true,
      entries: [{ id: 'saved' }],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('accepts a deliberately empty catalog, and excludes inactive and other-network rows', async () => {
    const cache = memoryCache();
    cache.replace({
      schemaVersion: 1,
      networkId: 'stellar-testnet',
      savedAtUnixMs: 10,
      entries: [
        { id: 'old', title: 'Old', description: 'Old', category: 'Tools', websiteUrl: 'https://old.example.org/' },
      ],
    });
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            schemaVersion: 1,
            all: [{ stage: 'archived' }, payload.all[1]],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ schemaVersion: 1, all: [] }), { status: 200 }));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 20,
    });
    await expect(catalog.load()).resolves.toEqual({ kind: 'ready', entries: [] });
    expect(cache.snapshot('stellar-testnet')?.entries).toEqual([]);
    await expect(catalog.load()).resolves.toEqual({ kind: 'ready', entries: [] });
    expect(cache.snapshot('stellar-testnet')?.entries).toEqual([]);
  });

  it('rejects a malformed active entry when no cache exists', async () => {
    const cache = memoryCache();
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-mainnet',
      fetchImpl: jest.fn(
        async () =>
          new Response(
            JSON.stringify({
              schemaVersion: 1,
              all: [{ stage: 'production' }],
            }),
            { status: 200 },
          ),
      ) as unknown as typeof fetch,
    });
    await expect(catalog.load()).rejects.toThrow('dapp-catalog-unavailable');
    expect(cache.snapshot('stellar-mainnet')).toBeUndefined();
  });

  it('validates the whole response even when more than 500 entries are returned', async () => {
    const cache = memoryCache();
    const entries = Array.from({ length: 500 }, (_, index) => ({
      ...payload.all[0],
      identifier: 'item-' + index,
    }));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn(
        async () =>
          new Response(JSON.stringify({ schemaVersion: 1, all: [...entries, { stage: 'production' }] }), {
            status: 200,
          }),
      ) as unknown as typeof fetch,
    });
    await expect(catalog.load()).rejects.toThrow('dapp-catalog-unavailable');
    expect(cache.snapshot('stellar-testnet')).toBeUndefined();
  });

  it('hydrates public cached catalog offline without fetching or leaking to another network', () => {
    const cache = memoryCache();
    cache.replace({
      schemaVersion: 1,
      networkId: 'stellar-mainnet',
      savedAtUnixMs: 20,
      entries: [
        { id: 'main', title: 'Main', description: 'Main', category: 'Tools', websiteUrl: 'https://main.example.org/' },
      ],
    });
    const fetchImpl = jest.fn();
    const mainnet = createFchainCatalog({
      cache,
      networkId: 'stellar-mainnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const testnet = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(mainnet.readCached()).toEqual({
      kind: 'ready',
      stale: true,
      entries: cache.snapshot('stellar-mainnet')?.entries,
    });
    expect(testnet.readCached()).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('retires an in-flight catalog fetch before it can write to Realm or update the new session', async () => {
    const cache = memoryCache();
    let complete!: (response: Response) => void;
    const fetchImpl = jest.fn(
      (_url: string, _options: RequestInit) =>
        new Promise<Response>(resolve => {
          complete = resolve;
        }),
    );
    const oldSession = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const pending = oldSession.load();
    const signal = fetchImpl.mock.calls[0][1].signal as AbortSignal;
    oldSession.close();
    expect(signal.aborted).toBe(true);
    complete(new Response(JSON.stringify(payload), { status: 200 }));
    await expect(pending).rejects.toThrow('network-session-retired');
    expect(cache.snapshot('stellar-testnet')).toBeUndefined();
    expect(oldSession.readCached()).toEqual({ kind: 'unavailable' });
    await expect(oldSession.load()).rejects.toThrow('network-session-retired');
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const newSession = createFchainCatalog({
      cache,
      networkId: 'stellar-mainnet',
      fetchImpl: jest.fn(async () => new Response(JSON.stringify(payload), { status: 200 })) as unknown as typeof fetch,
      now: () => 30,
    });
    await expect(newSession.load()).resolves.toMatchObject({
      kind: 'ready',
      entries: [{ id: 'demo' }, { id: 'main-only' }],
    });
    expect(cache.snapshot('stellar-testnet')).toBeUndefined();
    expect(cache.snapshot('stellar-mainnet')?.entries).toHaveLength(2);
  });

  it('keeps public cache across same-network node renewal without returning a retired fallback', async () => {
    const cache = memoryCache();
    cache.replace({
      schemaVersion: 1,
      networkId: 'stellar-testnet',
      savedAtUnixMs: 20,
      entries: [
        {
          id: 'saved',
          title: 'Saved',
          description: 'Cached',
          category: 'Tools',
          websiteUrl: 'https://saved.example.org/',
        },
      ],
    });
    let failFetch!: (error: Error) => void;
    const oldSession = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn(
        () =>
          new Promise<Response>((_resolve, reject) => {
            failFetch = reject;
          }),
      ) as unknown as typeof fetch,
    });
    const pending = oldSession.load();
    oldSession.close();
    failFetch(new Error('offline'));
    await expect(pending).rejects.toThrow('network-session-retired');
    expect(cache.snapshot('stellar-testnet')?.entries[0].id).toBe('saved');

    // A verified endpoint change reuses the network partition but not the old catalog session.
    const renewed = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn() as unknown as typeof fetch,
    });
    expect(renewed.readCached()).toMatchObject({ kind: 'ready', stale: true, entries: [{ id: 'saved' }] });
  });

  it('blocks a late response body after session retirement even if abort is ignored', async () => {
    const cache = memoryCache();
    let completeBody!: (value: string) => void;
    const text = jest.fn(
      () =>
        new Promise<string>(resolve => {
          completeBody = resolve;
        }),
    );
    const response = {
      status: 200,
      url: 'https://dapp.fchain.io/v1',
      headers: new Headers(),
      text,
    } as unknown as Response;
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: jest.fn(async () => response) as unknown as typeof fetch,
    });
    const pending = catalog.load();
    for (let i = 0; i < 10 && text.mock.calls.length === 0; i += 1) await Promise.resolve();
    expect(text).toHaveBeenCalledTimes(1);
    catalog.close();
    completeBody(JSON.stringify(payload));
    await expect(pending).rejects.toThrow('network-session-retired');
    expect(cache.snapshot('stellar-testnet')).toBeUndefined();
  });
});

describe('A4 explicit featured catalog data', () => {
  it('uses featured order and per-network launch URLs, never an all/popular fallback', () => {
    const source = {
      ...payload,
      featured: [payload.all[1], payload.all[0], payload.all[0]],
      popular: [payload.all[0]],
    };
    expect(catalogFromFchain(source, 'stellar-mainnet').featured?.map(entry => [entry.id, entry.websiteUrl])).toEqual([
      ['main-only', 'https://main.example.org/'],
      ['demo', 'https://demo.example.org/main'],
    ]);
    expect(catalogFromFchain(source, 'stellar-testnet').featured?.map(entry => entry.id)).toEqual(['demo']);
    expect(catalogFromFchain({ ...payload, featured: undefined }, 'stellar-testnet')).not.toHaveProperty('featured');
    expect(catalogFromFchain({ ...source, featured: [] }, 'stellar-testnet').featured).toEqual([]);
  });

  it('persists featured independently and retains it on conditional 304, bad refresh and offline read', async () => {
    const cache = memoryCache();
    const featured = { ...payload.all[0], identifier: 'featured-only', name: 'Featured' };
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...payload, featured: [featured] }), {
          status: 200,
          headers: { etag: '"featured"' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...payload, featured: 'invalid' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...payload, featured: [] }), { status: 200 }));
    const catalog = createFchainCatalog({
      cache,
      networkId: 'stellar-testnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 10,
    });
    await expect(catalog.load()).resolves.toMatchObject({ featured: [{ id: 'featured-only' }] });
    expect(catalog.isTrustedLiveEntry?.(cache.snapshot('stellar-testnet')!.featured![0])).toBe(false);
    await expect(catalog.load()).resolves.toMatchObject({ featured: [{ id: 'featured-only' }] });
    expect(fetchImpl.mock.calls[1][1].headers['If-None-Match']).toBe('"featured"');
    await expect(catalog.load()).resolves.toMatchObject({ stale: true, featured: [{ id: 'featured-only' }] });
    expect(catalog.readCached()).toMatchObject({ stale: true, featured: [{ id: 'featured-only' }] });
    expect(createFchainCatalog({ cache, networkId: 'stellar-mainnet' }).readCached()).toEqual({ kind: 'unavailable' });
    await expect(catalog.load()).resolves.toMatchObject({ featured: [] });
    expect(cache.snapshot('stellar-testnet')?.featured).toEqual([]);
  });
});

it('forces full refresh of a legacy ETag snapshot to recover previously discarded featured metadata', async () => {
  const cache = memoryCache();
  const entries = catalogEntriesFromFchain(payload, 'stellar-testnet');
  cache.replace({
    schemaVersion: 1,
    networkId: 'stellar-testnet',
    savedAtUnixMs: 1,
    entries,
    etag: '"old"',
    lastModified: 'yesterday',
  });
  const fetchImpl = jest
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...payload, featured: [payload.all[0]] }), { status: 200 }));
  const catalog = createFchainCatalog({
    cache,
    networkId: 'stellar-testnet',
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  await expect(catalog.load()).resolves.toMatchObject({ stale: true, entries });
  expect(catalog.readCached()).not.toHaveProperty('featured');
  expect(fetchImpl.mock.calls[0][1].headers).toEqual({ Accept: 'application/json' });
  await expect(catalog.load()).resolves.toMatchObject({ featured: [{ id: 'demo' }] });
});
