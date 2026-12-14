import { createTokenIconPort, TOKEN_ICON_FRESHNESS_MS } from '../TokenIconPort';
import { PublicAssetError } from '../NativeSafePublicTransport';
import type { CachedTokenIcon, TokenIconDiskCache } from '../NativeTokenIconCache';
import type { TokenMetadataPort } from '../TokenMetadataResolver';

const issuer = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const asset = { kind: 'credit' as const, code: 'Usd', issuer };
const primary = 'https://cdn.example.org/primary.png';
const fallback = 'https://cdn.example.org/fallback.png';
const image = { mimeType: 'image/png' as const, dataUri: 'data:image/png;base64,aGVsbG8=' };
const key = (network = 'stellar-mainnet', identity = asset) =>
  JSON.stringify([network, identity.code, identity.issuer]);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

// Port-level persistence fixture only; real file format/decoding/eviction are
// exercised separately by Android JUnit and the Swift native cache fixture.
function fixture() {
  let now = 1_000_000;
  const stored = new Map<string, CachedTokenIcon>();
  function disk(): TokenIconDiskCache {
    let enabled = false;
    return {
      setEnabled: jest.fn(value => {
        enabled = value;
        if (!value) stored.clear();
      }),
      read: jest.fn(async identity => (enabled ? stored.get(identity) : undefined)),
      write: jest.fn(async (identity, sourceUrl, bytes) => {
        if (enabled) stored.set(identity, { ...bytes, sourceUrl, savedAtUnixMs: now });
      }),
      remove: jest.fn(async identity => {
        stored.delete(identity);
      }),
      close: jest.fn(() => {
        enabled = false;
      }),
    };
  }
  function session(networkId = 'stellar-mainnet', diskCache = disk()) {
    const metadata: TokenMetadataPort = {
      peek: jest.fn(() => ({ source: 'curated', icons: [primary, fallback] })),
      resolve: jest.fn(async () => ({ fromCache: true, stale: false, refreshFailed: false })),
      retryTransientFailures: jest.fn(),
      close: jest.fn(),
    };
    const readIcon = jest.fn(async () => image);
    const diagnostic = jest.fn();
    const service = createTokenIconPort({
      networkId,
      metadata,
      diskCache,
      now: () => now,
      initialEnabled: true,
      transport: { available: true, readIcon, readText: jest.fn(), close: jest.fn() },
      onDiagnostic: diagnostic,
    });
    return { service, readIcon, metadata, diskCache, diagnostic };
  }
  return {
    stored,
    session,
    disk,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

it('keeps 32 token icons in memory and rehydrates the least recently used icon offline', async () => {
  const f = fixture();
  const { service, diskCache, readIcon } = f.session();
  service.setReadable(false);
  const assets = Array.from({ length: 33 }, (_, i) => ({ ...asset, code: 'A' + i }));
  for (const a of assets) f.stored.set(key('stellar-mainnet', a), { ...image, sourceUrl: primary, savedAtUnixMs: f.now() });
  const signal = new AbortController().signal;
  for (const a of assets.slice(0, 32)) await service.loadIcon(a, signal);
  expect(service.readIcon(assets[0])).toBe(image.dataUri); // Touch oldest; the second is now least recently used.
  await service.loadIcon(assets[32], signal);
  expect(service.readIcon(assets[0])).toBe(image.dataUri);
  expect(service.readIcon(assets[1])).toBeUndefined();
  for (const a of assets.slice(2)) expect(service.readIcon(a)).toBe(image.dataUri);
  expect(await service.loadIcon(assets[1], signal)).toBe(image.dataUri);
  expect(diskCache.read).toHaveBeenCalledTimes(34);
  expect(readIcon).not.toHaveBeenCalled();
  service.close();
});

it('reuses persisted bytes after service restart offline, with exact network/code/issuer partitions', async () => {
  const f = fixture();
  const first = f.session();
  await first.service.loadIcon(asset, new AbortController().signal);
  expect(f.stored.get(key())?.sourceUrl).toBe(primary);
  first.service.close();
  expect(f.stored.has(key())).toBe(true);
  const restarted = f.session();
  restarted.service.setReadable(false);
  expect(await restarted.service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  expect(restarted.service.readIcon(asset)).toBe(image.dataUri);
  expect(restarted.readIcon).not.toHaveBeenCalled();
  expect(restarted.metadata.resolve).not.toHaveBeenCalled();
  expect(await restarted.service.loadIcon({ ...asset, code: 'USD' }, new AbortController().signal)).toBeUndefined();
  expect(
    await restarted.service.loadIcon(
      { ...asset, issuer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF' },
      new AbortController().signal,
    ),
  ).toBeUndefined();
  const testnet = f.session('stellar-testnet');
  testnet.service.setReadable(false);
  expect(await testnet.service.loadIcon(asset, new AbortController().signal)).toBeUndefined();
  expect(testnet.readIcon).not.toHaveBeenCalled();
  restarted.service.close();
  testnet.service.close();
});

it('retains stale bytes on offline startup and failed refresh without advancing saved freshness', async () => {
  const f = fixture();
  f.stored.set(key(), { ...image, sourceUrl: fallback, savedAtUnixMs: f.now() });
  f.advance(TOKEN_ICON_FRESHNESS_MS);
  const { service, readIcon, diskCache } = f.session();
  service.setReadable(false);
  expect(await service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  service.setReadable(true);
  readIcon.mockRejectedValue(new PublicAssetError('transient'));
  const pending = service.loadIcon(asset, new AbortController().signal);
  expect(service.readIcon(asset)).toBe(image.dataUri);
  expect(await pending).toBe(image.dataUri);
  expect(readIcon.mock.calls).toHaveLength(2);
  expect(jest.mocked(diskCache.write)).not.toHaveBeenCalled();
  expect(f.stored.get(key())?.savedAtUnixMs).toBe(f.now() - TOKEN_ICON_FRESHNESS_MS);
  expect(service.readIcon(asset)).toBe(image.dataUri);
  service.close();
});

it('tries the persisted successful source before the original candidate order', async () => {
  const f = fixture();
  f.stored.set(key(), { ...image, sourceUrl: fallback, savedAtUnixMs: f.now() });
  f.advance(TOKEN_ICON_FRESHNESS_MS);
  const { service, readIcon } = f.session();
  expect(await service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  expect(readIcon).toHaveBeenCalledTimes(1);
  expect(readIcon).toHaveBeenCalledWith(fallback, expect.any(AbortSignal));
  expect(f.stored.get(key())?.sourceUrl).toBe(fallback);
  expect(f.stored.get(key())?.savedAtUnixMs).toBe(f.now());
  service.close();
});

it('publishes known bytes before slow issuer enrichment and keeps that enrichment cancellable', async () => {
  const f = fixture();
  const { service, readIcon, metadata, diagnostic } = f.session();
  let finish!: () => void;
  let metadataSignal!: AbortSignal;
  jest.mocked(metadata.resolve).mockImplementation((_asset, signal) => {
    metadataSignal = signal;
    return new Promise(resolve => {
      finish = () => resolve({ fromCache: false, stale: false, refreshFailed: false });
    });
  });
  const controller = new AbortController();
  const pending = service.loadIcon(asset, controller.signal);
  await flush();
  expect(readIcon).toHaveBeenCalledTimes(1);
  expect(service.readIcon(asset)).toBe(image.dataUri);
  expect(metadataSignal.aborted).toBe(false);
  controller.abort();
  expect(await pending).toBeUndefined();
  expect(metadataSignal.aborted).toBe(true);
  finish();
  await flush();
  expect(diagnostic.mock.calls.flat()).toEqual(['downloaded']);
  service.close();
});

it('clears memory/disk on privacy OFF and cannot publish a late disk hydration after OFF/ON', async () => {
  const f = fixture();
  const disk = f.disk();
  let finish!: (value: CachedTokenIcon) => void;
  jest.mocked(disk.read).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const { service, readIcon } = f.session('stellar-mainnet', disk);
  const old = service.loadIcon(asset, new AbortController().signal);
  await flush();
  service.setEnabled(false);
  expect(await old).toBeUndefined();
  expect(service.readIcon(asset)).toBeUndefined();
  expect(disk.setEnabled).toHaveBeenLastCalledWith(false);
  service.setEnabled(true);
  finish({ ...image, sourceUrl: primary, savedAtUnixMs: f.now() });
  await flush();
  expect(service.readIcon(asset)).toBeUndefined();
  expect(readIcon).not.toHaveBeenCalled();
  await service.loadIcon(asset, new AbortController().signal);
  expect(readIcon).toHaveBeenCalledTimes(1);
  service.setEnabled(false);
  expect(f.stored.size).toBe(0);
  service.close();
});

it('ignores disk failures without poisoning good candidates or blocking online display', async () => {
  const f = fixture();
  const disk = f.disk();
  jest.mocked(disk.read).mockRejectedValue(new Error('unavailable'));
  jest.mocked(disk.write).mockRejectedValue(new Error('full'));
  const { service, readIcon, diagnostic } = f.session('stellar-mainnet', disk);
  expect(await service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  expect(service.readIcon(asset)).toBe(image.dataUri);
  expect(readIcon).toHaveBeenCalledTimes(1);
  expect(diagnostic).toHaveBeenCalledWith('downloaded');
  expect(diagnostic.mock.calls.flat()).not.toContain('download-transient');
  service.close();
});

it('recovery clears only transient candidate failures, never starts loads without consumers', async () => {
  const f = fixture();
  const { service, readIcon, metadata } = f.session();
  readIcon.mockRejectedValueOnce(new PublicAssetError('blocked'));
  readIcon.mockRejectedValueOnce(new PublicAssetError('transient'));
  expect(await service.loadIcon(asset, new AbortController().signal)).toBeUndefined();
  const before = service.getSnapshot().retryRevision;
  service.setReadable(false);
  service.setReadable(true);
  expect(service.getSnapshot().retryRevision).toBe(before + 2);
  expect(metadata.retryTransientFailures).toHaveBeenCalledTimes(1);
  expect(readIcon).toHaveBeenCalledTimes(2);
  expect(await service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  expect(readIcon).toHaveBeenLastCalledWith(fallback, expect.any(AbortSignal));
  expect(readIcon).toHaveBeenCalledTimes(3);
  service.setReadable(true);
  expect(service.getSnapshot().retryRevision).toBe(before + 2);
  service.close();
});

it('keeps disk consent through an unsupported network and still clears on actual privacy OFF', () => {
  const f = fixture();
  f.stored.set(key(), { ...image, sourceUrl: primary, savedAtUnixMs: f.now() });
  const { service, diskCache } = f.session('custom-network');
  expect(service.getSnapshot().enabled).toBe(false);
  expect(diskCache.setEnabled).toHaveBeenLastCalledWith(true);
  expect(f.stored.has(key())).toBe(true);
  service.setEnabled(false);
  expect(diskCache.setEnabled).toHaveBeenLastCalledWith(false);
  expect(f.stored.size).toBe(0);
  service.close();
});

it('rehydrates from disk before network slots occupied by unrelated slow assets', async () => {
  const f = fixture();
  f.stored.set(key(), { ...image, sourceUrl: primary, savedAtUnixMs: f.now() });
  const { service, readIcon } = f.session();
  readIcon.mockImplementation(() => new Promise(() => undefined));
  const controllers = [new AbortController(), new AbortController()];
  const slow = controllers.map((controller, index) =>
    service.loadIcon({ ...asset, code: 'T' + index }, controller.signal),
  );
  await flush();
  expect(readIcon).toHaveBeenCalledTimes(2);
  expect(await service.loadIcon(asset, new AbortController().signal)).toBe(image.dataUri);
  controllers.forEach(controller => controller.abort());
  expect(await Promise.all(slow)).toEqual([undefined, undefined]);
  service.close();
});

it('shares an in-flight disk warm-up with a newly visible row without cancelling the download', async () => {
  const f = fixture();
  const { service, readIcon, diskCache } = f.session();
  let finish!: () => void;
  let finishWrite!: () => void;
  readIcon.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(image); }));
  jest.mocked(diskCache.write).mockImplementationOnce(() => new Promise(resolve => { finishWrite = resolve; }));
  const warmScope = new AbortController();
  const warm = service.prefetchIcon!(asset, warmScope.signal);
  await flush();
  finish();
  await flush();
  expect(service.readIcon(asset)).toBeUndefined();

  const visible = service.loadIcon(asset, new AbortController().signal);
  expect(service.readIcon(asset)).toBe(image.dataUri);
  warmScope.abort();
  finishWrite();
  expect(await visible).toBe(image.dataUri);
  expect(readIcon).toHaveBeenCalledTimes(1);
  await warm;
  service.close();
});

it('uses existing stale disk icons during warm-up and never enriches the full catalog', async () => {
  const f = fixture();
  f.stored.set(key(), { ...image, sourceUrl: primary, savedAtUnixMs: f.now() - TOKEN_ICON_FRESHNESS_MS });
  const { service, readIcon, metadata } = f.session();
  const signal = new AbortController().signal;
  await service.prefetchIcon!(asset, signal);
  expect(await service.readCachedIcon!(asset, signal)).toBe(image.dataUri);
  expect(service.readIcon(asset)).toBeUndefined();
  jest.mocked(metadata.peek).mockReturnValueOnce(undefined);
  await service.prefetchIcon!({ ...asset, code: 'NoLogo' }, signal);
  expect(readIcon).not.toHaveBeenCalled();
  expect(metadata.resolve).not.toHaveBeenCalled();
  service.close();
});

it('starts the newly visible icon before the queued catalog warmer', async () => {
  const f = fixture();
  const { service, readIcon, metadata } = f.session();
  jest.mocked(metadata.peek).mockImplementation(a => ({
    source: 'curated', icons: ['https://cdn.example.org/' + a.code + '.png'],
  }));
  const callbacks: Array<() => void> = [];
  readIcon.mockImplementation(() => new Promise(resolve => { callbacks.push(() => resolve(image)); }));
  const controller = new AbortController();
  const a = { ...asset, code: 'A' }, b = { ...asset, code: 'B' };
  const visible = { ...asset, code: 'Visible' }, background = { ...asset, code: 'Background' };
  const pending = [service.loadIcon(a, controller.signal), service.loadIcon(b, controller.signal),
    service.prefetchIcon!(background, controller.signal), service.loadIcon(visible, controller.signal)];
  await flush();
  expect(readIcon).toHaveBeenCalledTimes(2);
  callbacks[0]();
  await flush();
  expect(jest.mocked(readIcon).mock.calls[2]?.[0]).toBe('https://cdn.example.org/Visible.png');
  controller.abort();
  callbacks.forEach(finish => finish());
  await Promise.all(pending);
  service.close();
});
