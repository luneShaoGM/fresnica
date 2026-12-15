import { HORIZON_NODE_PROBE_TIMEOUT_MS } from '@capabilities/network/NodeHealthMonitor';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import { createHorizonPublicReadGateway } from '@platform/stellar/HorizonPublicReadGateway';
import { createNodeReadSession, NODE_READ_TIMING as timing } from '../createNodeReadSession';
import { createLedgerReadRuntime } from '../LedgerReadRuntime';
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function settle() {
  for (let i = 0; i < 24; i++) await Promise.resolve();
}
function setup() {
  const runtime = createLedgerReadRuntime();
  const probe = jest.fn(async (_endpoint: string, _signal: AbortSignal) => 'expected-network');
  const state = jest.fn();
  const node = createNodeReadSession({
    runtime,
    probe,
    endpoint: 'https://first.test/',
    networkPassphrase: 'expected-network',
    onState: state,
    random: () => 1,
  });
  return { runtime, probe, state, node };
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
describe('shared node read session', () => {
  it('publishes shared health transitions and removes a screen listener without closing the session', async () => {
    const s = setup();
    const changed = jest.fn();
    const unsubscribe = s.node.subscribe(changed);
    expect(s.node.getSnapshot().phase).toBe('checking');
    await settle();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(s.node.getSnapshot().phase).toBe('healthy');
    s.runtime.update({ foreground: false, connectivity: 'offline' });
    expect(s.node.getSnapshot().phase).toBe('paused');
    expect(changed).toHaveBeenCalledTimes(2);
    unsubscribe();
    s.runtime.update({ foreground: true, connectivity: 'online' });
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    expect(changed).toHaveBeenCalledTimes(2);
    await expect(s.node.run(async () => 'still shared')).resolves.toBe('still shared');
    s.node.close();
  });
  it('validates the network before allowing any read and keeps business request errors separate', async () => {
    const s = setup();
    const load = jest.fn(async () => 'value');
    await expect(s.node.run(load)).rejects.toMatchObject({ kind: 'checking' });
    expect(load).not.toHaveBeenCalled();
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    await expect(s.node.run(load)).resolves.toBe('value');
    await expect(
      s.node.run(async () => {
        throw new NodeReadError('request');
      }),
    ).rejects.toMatchObject({ kind: 'request' });
    expect(s.node.getSnapshot().phase).toBe('healthy');
    s.node.close();
    await settle();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('keeps Home balances readable and Activity retryable after an isolated operations 404', async () => {
    const s = setup();
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    const rawAccount = {
      account_id: 'Ga',
      balances: [{ asset_type: 'native', balance: '9.0000000' }],
      last_modified_ledger: 42,
    };
    const ok = (body: unknown) => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => body,
    });
    const http = jest
      .fn()
      .mockResolvedValueOnce({ status: 404 })
      .mockResolvedValueOnce(ok(rawAccount))
      .mockResolvedValueOnce(ok(rawAccount))
      .mockResolvedValueOnce(ok({ _embedded: { records: [] } }));
    const reads = createHorizonPublicReadGateway(http);
    const history = () =>
      s.node.run((signal, endpoint) => reads.loadAccountOperations(endpoint, { address: 'Ga', limit: 15 }, signal));
    const balance = () => s.node.run((signal, endpoint) => reads.loadAccountBalances(endpoint, 'Ga', signal));
    const inFlightBalance = deferred<string>();
    const oldBalance = s.node.run(() => inFlightBalance.promise);
    await settle();

    await expect(history()).rejects.toMatchObject({ kind: 'request' });
    expect(s.node.getSnapshot().phase).toBe('healthy');
    inFlightBalance.resolve('still-readable');
    await expect(oldBalance).resolves.toBe('still-readable');
    await expect(balance()).resolves.toMatchObject({ status: 'active', address: 'Ga' });
    await expect(history()).resolves.toMatchObject({ status: 'active', address: 'Ga', records: [] });
    expect(http).toHaveBeenCalledTimes(4);
    s.node.close();
  });
  it('rejects a wrong-network endpoint until another endpoint is validated', async () => {
    const s = setup();
    s.probe.mockResolvedValueOnce('wrong-network');
    await settle();
    expect(s.node.getSnapshot()).toMatchObject({ phase: 'wrong-network', failure: 'wrong-network' });
    const load = jest.fn();
    await expect(s.node.run(load)).rejects.toMatchObject({ kind: 'cooldown' });
    expect(load).not.toHaveBeenCalled();
    s.node.replaceEndpoint('https://second.test');
    await settle();
    await expect(s.node.run(async (_signal, endpoint) => endpoint)).resolves.toBe('https://second.test');
    s.node.close();
  });
  it('honors long Retry-After across manual retry, concurrent success and background/foreground', async () => {
    const s = setup();
    await settle();
    const old = deferred<string>();
    const oldResult = s.node.run(() => old.promise).catch((error: unknown) => error);
    await settle();
    await expect(
      s.node.run(async () => {
        throw new NodeReadError('rate-limited', 120000);
      }),
    ).rejects.toMatchObject({ kind: 'rate-limited' });
    old.resolve('late-success');
    expect(await oldResult).toMatchObject({ kind: 'superseded' });
    s.node.retry();
    s.node.retry();
    expect(s.probe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10000);
    s.runtime.update({ foreground: false, connectivity: 'online' });
    jest.advanceTimersByTime(100000);
    s.runtime.update({ foreground: true, connectivity: 'online' });
    expect(s.node.getSnapshot()).toMatchObject({ phase: 'cooldown', failure: 'rate-limited' });
    const load = jest.fn();
    await expect(s.node.run(load)).rejects.toMatchObject({ kind: 'cooldown' });
    expect(load).not.toHaveBeenCalled();
    jest.advanceTimersByTime(9999);
    expect(s.probe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(2);
    expect(s.node.getSnapshot().phase).toBe('healthy');
    s.node.retry();
    expect(s.probe).toHaveBeenCalledTimes(2);
    s.node.close();
  });
  it('accepts a slow verified root without increasing the business-read deadline', async () => {
    const s = setup();
    const root = deferred<string>();
    s.probe.mockReturnValueOnce(root.promise);
    await settle();
    jest.advanceTimersByTime(21_000);
    expect(s.node.getSnapshot().phase).toBe('checking');
    expect(s.probe.mock.calls[0]?.[1].aborted).toBe(false);
    const load = jest.fn(async () => 'data');
    await expect(s.node.run(load)).rejects.toMatchObject({ kind: 'checking' });
    expect(load).not.toHaveBeenCalled();

    root.resolve('expected-network');
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    await expect(s.node.run(load)).resolves.toBe('data');
    s.node.close();
  });
  it('expires a hung verification and ignores its delayed result', async () => {
    const s = setup();
    const root = deferred<string>();
    s.probe.mockReturnValueOnce(root.promise);
    await settle();
    jest.advanceTimersByTime(HORIZON_NODE_PROBE_TIMEOUT_MS);
    await settle();
    expect(s.node.getSnapshot()).toMatchObject({ phase: 'cooldown', failure: 'timeout' });
    expect(s.probe.mock.calls[0]?.[1].aborted).toBe(true);
    root.resolve('expected-network');
    await settle();
    expect(s.node.getSnapshot().phase).toBe('cooldown');
    s.node.close();
  });
  it('reprobes the same node immediately once on manual retry of a transient fault', async () => {
    const s = setup();
    await settle();
    const fail = () =>
      s.node.run(async () => {
        throw new NodeReadError('unavailable');
      });
    await expect(fail()).rejects.toMatchObject({ kind: 'unavailable' });
    s.probe.mockRejectedValueOnce(new NodeReadError('unavailable'));
    s.node.retry();
    s.node.retry();
    expect(s.node.getSnapshot().phase).toBe('checking');
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(2);
    expect(s.probe.mock.calls[1]?.[0]).toBe('https://first.test');

    s.node.retry();
    s.node.retry();
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(2 * timing.retry);
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(3);
    expect(s.node.getSnapshot().phase).toBe('healthy');

    jest.advanceTimersByTime(timing.stable);
    await s.node.run(async () => 'stable');
    await expect(fail()).rejects.toMatchObject({ kind: 'unavailable' });
    s.node.retry();
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(4);
    s.node.close();
  });
  it('does not accelerate a server-signaled 503 cooldown via manual retries', async () => {
    const s = setup();
    await settle();
    await expect(
      s.node.run(async () => {
        throw new NodeReadError('unavailable', 5000);
      }),
    ).rejects.toMatchObject({ kind: 'unavailable' });
    s.node.retry();
    jest.advanceTimersByTime(4999);
    s.node.retry();
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await settle();
    expect(s.probe).toHaveBeenCalledTimes(2);
    s.node.close();
  });
  it('aborts a timed-out read without invalidating the node or scheduling another probe', async () => {
    const s = setup();
    await settle();
    const current = s.node.getSnapshot();
    s.state.mockClear();
    const response = deferred<string>();
    let signal!: AbortSignal;
    const request = s.node.run(received => {
      signal = received;
      return response.promise;
    });
    const result = request.catch((error: unknown) => error);
    await settle();
    jest.advanceTimersByTime(timing.timeout);
    expect(await result).toMatchObject({ kind: 'timeout' });
    expect(signal.aborted).toBe(true);
    expect(s.node.getSnapshot()).toBe(current);
    expect(jest.getTimerCount()).toBe(0);
    s.node.retry();
    response.resolve('obsolete');
    await settle();
    expect(s.state).not.toHaveBeenCalled();
    expect(s.probe).toHaveBeenCalledTimes(1);
    s.node.close();
  });
  it('isolates old reads and probe responses across endpoint changes', async () => {
    const s = setup();
    const oldProbe = deferred<string>();
    s.probe.mockReturnValueOnce(oldProbe.promise);
    await settle();
    s.node.replaceEndpoint('https://second.test');
    await settle();
    oldProbe.resolve('wrong-network');
    await settle();
    expect(s.node.getSnapshot()).toMatchObject({ endpoint: 'https://second.test', phase: 'healthy' });
    const response = deferred<string>();
    const old = s.node.run(() => response.promise).catch((error: unknown) => error);
    await settle();
    const oldLease = s.node.getSnapshot().generation;
    s.node.replaceEndpoint('https://third.test');
    await settle();
    response.resolve('old-node-data');
    expect(await old).toMatchObject({ kind: 'superseded' });
    s.node.reportFailure(new NodeReadError('rate-limited', 600000), oldLease);
    expect(s.node.getSnapshot()).toMatchObject({ endpoint: 'https://third.test', phase: 'healthy' });
    s.node.close();
  });
  it('does not diagnose ordinary runtime/caller cancellation as a node outage or dispatch an already aborted request', async () => {
    const s = setup();
    await settle();
    const controller = new AbortController();
    controller.abort();
    const load = jest.fn();
    await expect(s.node.run(load, controller.signal)).rejects.toMatchObject({ kind: 'superseded' });
    expect(load).not.toHaveBeenCalled();
    const response = deferred<string>();
    const old = s.node.run(() => response.promise).catch((error: unknown) => error);
    await settle();
    s.runtime.update({ foreground: false, connectivity: 'offline' });
    expect(await old).toMatchObject({ kind: 'superseded' });
    expect(s.node.getSnapshot()).toMatchObject({ phase: 'paused' });
    expect(s.node.getSnapshot().failure).toBeUndefined();
    jest.advanceTimersByTime(300000);
    expect(s.probe).toHaveBeenCalledTimes(1);
    s.runtime.update({ foreground: true, connectivity: 'online' });
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    s.node.close();
  });
  it('uses capped backoff for a persistently broken route despite successful root probes', async () => {
    const s = setup();
    await settle();
    for (let i = 0; i < 8; i++) {
      await expect(
        s.node.run(async () => {
          throw new NodeReadError('unavailable');
        }),
      ).rejects.toMatchObject({ kind: 'unavailable' });
      const count = s.probe.mock.calls.length;
      const delay = Math.min(timing.maxRetry, timing.retry * 2 ** Math.min(i, 5));
      jest.advanceTimersByTime(delay - 1);
      expect(s.probe).toHaveBeenCalledTimes(count);
      jest.advanceTimersByTime(1);
      await settle();
      expect(s.node.getSnapshot().phase).toBe('healthy');
    }
    s.node.close();
    await settle();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('recovers from malformed/request-level root failures instead of remaining stuck checking', async () => {
    const s = setup();
    s.probe.mockRejectedValueOnce(new NodeReadError('request'));
    await settle();
    expect(s.node.getSnapshot()).toMatchObject({ phase: 'cooldown', failure: 'protocol' });
    jest.advanceTimersByTime(timing.retry);
    await settle();
    expect(s.node.getSnapshot().phase).toBe('healthy');
    s.node.close();
  });
  it('invalid endpoints preserve the active session and close rejects all late work without new timers', async () => {
    const s = setup();
    await settle();
    const before = s.node.getSnapshot();
    for (const endpoint of [
      'http://insecure.test',
      'https://user:pass@secret.test',
      'https://node.test?token=x',
      'https://node.test#fragment',
    ])
      expect(() => s.node.replaceEndpoint(endpoint)).toThrow('invalid-horizon-endpoint');
    expect(s.node.getSnapshot()).toBe(before);
    const response = deferred<string>();
    const old = s.node.run(() => response.promise).catch((error: unknown) => error);
    await settle();
    s.node.close();
    s.node.close();
    response.resolve('late');
    expect(await old).toMatchObject({ kind: 'superseded' });
    s.node.retry();
    await expect(s.node.run(async () => 'no')).rejects.toMatchObject({ kind: 'paused' });
    await settle();
    expect(jest.getTimerCount()).toBe(0);
  });
});
