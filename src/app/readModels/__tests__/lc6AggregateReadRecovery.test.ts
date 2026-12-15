import type { AccountRecord } from '@capabilities/account/types';
import type { StellarAccountBalanceResult } from '@capabilities/stellar/types';
import type { HistoryOperationResult } from '@capabilities/history/HistoryGateway';
import { loadBalanceSnapshot } from '@capabilities/balance/loadBalanceSnapshot';
import {
  cacheBalanceSnapshotBestEffort,
  readBalanceCacheBestEffort,
} from '@capabilities/balance/BalanceCacheHydration';
import { loadHistoryPage } from '@capabilities/history/loadHistoryPage';
import {
  cacheHistoryOnlineEntriesBestEffort,
  readHistoryCacheSnapshotBestEffort,
} from '@capabilities/history/HistoryCacheHydration';
import { HISTORY_CACHE_SCHEMA_VERSION } from '@capabilities/history/HistoryCacheRepository';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import { InMemoryHistoryCacheRepository } from '../../../platform/persistence/memory/InMemoryHistoryCacheRepository';
import { InMemoryPendingSubmissionRepository } from '../../../platform/persistence/memory/InMemoryPendingSubmissionRepository';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import { createTransactionReconciliationCoordinator } from '../../transaction/TransactionReconciliationCoordinator';
import { createDisplayReadGateway } from '../createDisplayReadGateway';
import { createLedgerReadInvalidationStore } from '../LedgerReadInvalidationStore';
import { createLedgerReadRuntime, type InternetConnectivity } from '../LedgerReadRuntime';
import { createNodeReadSession, NODE_READ_TIMING } from '../createNodeReadSession';
import { startLedgerReadLifecycle } from '../startLedgerReadLifecycle';
import { startPostSubmitReadConvergence } from '../startPostSubmitReadConvergence';

const networkId = 'stellar-testnet';
const timestamp = new Date('2026-10-26T00:00:00Z');
const account = (id: string, network = networkId): AccountRecord => ({
  id,
  networkId: network,
  address: `G${id}`,
  identityKind: 'classic',
  hidden: false,
  label: id,
  sortOrder: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
});
const a = account('A');
const b = account('B');
const mainnet = account('A', 'stellar-mainnet');
const partition = (value: AccountRecord) => ({ networkId: value.networkId, accountAddress: value.address });
const balances = (address: string, amount = '5.0000000'): StellarAccountBalanceResult => ({
  status: 'active',
  address,
  balances: [{ kind: 'native', balance: amount }],
});
const history = (address: string): HistoryOperationResult => ({
  status: 'active',
  address,
  records: [
    {
      id: `op-${address}`,
      pagingToken: `page-${address}`,
      type: 'future_operation',
      occurredAt: '2026-10-26T00:00:00Z',
      transactionHash: `tx-${address}`,
      sourceAccount: address,
    },
  ],
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
async function settle() {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}
async function tick(ms: number) {
  jest.advanceTimersByTime(ms);
  await settle();
}

function setup() {
  const runtime = createLedgerReadRuntime();
  runtime.update({ foreground: false, connectivity: 'unknown' });
  const invalidation = createLedgerReadInvalidationStore();
  const balanceCache = new InMemoryBalanceCacheRepository();
  const historyCache = new InMemoryHistoryCacheRepository();
  const probe = jest.fn(async () => 'test-network');
  const node = createNodeReadSession({
    runtime,
    endpoint: 'https://node.test',
    networkPassphrase: 'test-network',
    probe,
    onState: jest.fn(),
    random: () => 1,
  });
  const liveBalances = jest.fn(async (address: string): Promise<StellarAccountBalanceResult> => balances(address));
  const liveHistory = jest.fn(async (input: { address: string }): Promise<HistoryOperationResult> =>
    history(input.address),
  );
  const display = createDisplayReadGateway({
    runtime,
    getAccountRevision: address =>
      JSON.stringify(
        [a, b].filter(item => item.address === address).map(item => invalidation.getRevision(networkId, item.id)),
      ),
    gateway: {
      loadAccountBalances: address => node.run(() => liveBalances(address)),
      loadAccountOperations: input => node.run(() => liveHistory(input)),
      loadOperation: () => Promise.resolve({ status: 'not-found' }),
    },
  });
  const balanceDeps = { gateway: display, networkId, cache: balanceCache, now: () => timestamp };
  const historyDeps = { gateway: display, networkId, cache: historyCache, now: () => timestamp };
  let onAppState!: (state: string) => void;
  let onConnectivity!: (state: InternetConnectivity) => void;
  const reconcile = jest.fn().mockResolvedValue([]);
  const stop = startLedgerReadLifecycle({
    runtime,
    node,
    invalidation,
    coordinator: { reconcile },
    networkId,
    getAccounts: () => [a, b, mainnet],
    currentAppState: 'background',
    subscribeAppState: listener => {
      onAppState = listener;
      return () => {};
    },
    subscribeConnectivity: listener => {
      onConnectivity = listener;
      return () => {};
    },
    onFailure: jest.fn(),
  });
  const saveBalance = async (value: AccountRecord) => {
    const snapshot = await loadBalanceSnapshot(balanceDeps, value);
    cacheBalanceSnapshotBestEffort(balanceDeps, value, snapshot, timestamp);
    return snapshot;
  };
  const saveHistory = async (value: AccountRecord) => {
    const page = await loadHistoryPage(historyDeps, value);
    if (page.status === 'active') cacheHistoryOnlineEntriesBestEffort(historyDeps, value, page.entries, timestamp);
    return page;
  };
  return {
    runtime,
    node,
    probe,
    invalidation,
    reconcile,
    balanceCache,
    historyCache,
    balanceDeps,
    historyDeps,
    liveBalances,
    liveHistory,
    appState: (state: string) => onAppState(state),
    connectivity: (state: InternetConnectivity) => onConnectivity(state),
    saveBalance,
    saveHistory,
    close: async () => {
      stop();
      node.close();
      await settle();
      expect(jest.getTimerCount()).toBe(0);
    },
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('LC6-A merged lifecycle / node / display / cache contract', () => {
  it('hydrates only matching offline snapshots, then revalidates both read models after online recovery', async () => {
    const current = setup();
    current.balanceCache.replaceSnapshot(partition(a), {
      schemaVersion: 1,
      lastSuccessfulUpdateAt: timestamp,
      balance: {
        status: 'active',
        address: a.address,
        balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '1.0000000' }],
        hiddenLiquidityPoolShareCount: 0,
      },
    });
    current.historyCache.replaceSnapshot(partition(a), {
      schemaVersion: HISTORY_CACHE_SCHEMA_VERSION,
      lastSuccessfulHorizonUpdateAt: timestamp,
      entries: [],
      details: [],
    });
    current.balanceCache.replaceSnapshot(partition(mainnet), {
      schemaVersion: 1,
      lastSuccessfulUpdateAt: timestamp,
      balance: { status: 'inactive', address: mainnet.address },
    });
    current.connectivity('offline');
    current.appState('active');
    expect(readBalanceCacheBestEffort(current.balanceDeps, a)?.balance.status).toBe('active');
    expect(readHistoryCacheSnapshotBestEffort(current.historyDeps, a)?.entries).toEqual([]);
    expect(readBalanceCacheBestEffort(current.balanceDeps, b)).toBeUndefined();
    expect(readHistoryCacheSnapshotBestEffort(current.historyDeps, b)).toBeUndefined();
    await expect(current.saveBalance(a)).rejects.toThrow('ledger-read-offline');
    await expect(current.saveHistory(a)).rejects.toThrow('ledger-read-offline');
    expect(current.probe).not.toHaveBeenCalled();
    expect(current.liveBalances).not.toHaveBeenCalled();
    expect(current.liveHistory).not.toHaveBeenCalled();

    current.connectivity('online');
    await settle();
    expect(current.node.getSnapshot().phase).toBe('healthy');
    expect(current.invalidation.getRevision(networkId, a.id)).toBeGreaterThan(0);
    expect((await current.saveBalance(a)).status).toBe('active');
    expect((await current.saveHistory(a)).status).toBe('active');
    expect(readBalanceCacheBestEffort(current.balanceDeps, a)?.balance).toMatchObject({
      status: 'active',
      balances: [{ balance: '5.0000000' }],
    });
    expect(readHistoryCacheSnapshotBestEffort(current.historyDeps, a)?.entries).toMatchObject([
      { id: `op-${a.address}` },
    ]);
    expect(current.balanceCache.getSnapshot(partition(mainnet))?.balance.status).toBe('inactive');
    expect(current.historyCache.getSnapshot(partition(b))).toBeUndefined();
    expect(current.reconcile).toHaveBeenCalledWith('node-recovery');
    await current.close();
  });

  it('keeps a parallel Home read live when Activity times out and ignores late history after retry', async () => {
    const current = setup();
    current.connectivity('online');
    current.appState('active');
    await settle();
    current.reconcile.mockClear();

    const slowHistory = deferred<HistoryOperationResult>();
    const balance = deferred<StellarAccountBalanceResult>();
    current.liveHistory.mockReturnValueOnce(slowHistory.promise);
    current.liveBalances.mockReturnValueOnce(balance.promise);
    const timedOut = current.saveHistory(a).catch((error: unknown) => error);
    await settle();
    // Start Home later so its own deadline has not yet elapsed when Activity times out.
    await tick(1000);
    const home = current.saveBalance(a).catch((error: unknown) => error);
    await settle();
    await tick(NODE_READ_TIMING.timeout - 1000);
    expect(await timedOut).toMatchObject({ kind: 'timeout' });
    balance.resolve(balances(a.address));
    expect(await home).toMatchObject({ status: 'active', address: a.address });
    expect(readBalanceCacheBestEffort(current.balanceDeps, a)?.balance.status).toBe('active');
    expect(current.historyCache.getSnapshot(partition(a))).toBeUndefined();

    await expect(current.saveHistory(a)).resolves.toMatchObject({ status: 'active' });
    slowHistory.resolve({ ...history('obsolete'), address: a.address });
    await settle();
    expect(readHistoryCacheSnapshotBestEffort(current.historyDeps, a)?.entries).toMatchObject([
      { id: `op-${a.address}` },
    ]);
    expect(current.liveHistory).toHaveBeenCalledTimes(2);
    expect(current.liveBalances).toHaveBeenCalledTimes(1);
    expect(current.probe).toHaveBeenCalledTimes(1);
    expect(current.reconcile).not.toHaveBeenCalled();
    await current.close();
  });

  it('discards late A reads on background/offline while B recovers without writing A cache', async () => {
    const current = setup();
    current.connectivity('online');
    current.appState('active');
    await settle();
    expect(current.node.getSnapshot().phase).toBe('healthy');

    const oldBalance = deferred<StellarAccountBalanceResult>();
    const oldHistory = deferred<HistoryOperationResult>();
    current.liveBalances.mockReturnValueOnce(oldBalance.promise);
    current.liveHistory.mockReturnValueOnce(oldHistory.promise);
    const staleBalance = current.saveBalance(a).catch((error: unknown) => error);
    const staleHistory = current.saveHistory(a).catch((error: unknown) => error);
    await settle();
    expect(current.liveBalances).toHaveBeenCalledWith(a.address);
    expect(current.liveHistory).toHaveBeenCalledWith(expect.objectContaining({ address: a.address }));
    current.appState('background');
    current.connectivity('offline');
    const oldBalanceOutcome = await staleBalance;
    const oldHistoryOutcome = await staleHistory;
    expect(oldBalanceOutcome).toMatchObject({ kind: 'superseded' });
    expect(oldHistoryOutcome).toMatchObject({ kind: 'superseded' });
    oldBalance.resolve(balances(a.address, '999.0000000'));
    oldHistory.resolve(history(a.address));
    await settle();
    expect(current.balanceCache.getSnapshot(partition(a))).toBeUndefined();
    expect(current.historyCache.getSnapshot(partition(a))).toBeUndefined();

    current.connectivity('online');
    expect(current.node.getSnapshot().phase).toBe('paused');
    current.appState('active');
    await settle();
    expect(current.node.getSnapshot().phase).toBe('healthy');
    await Promise.all([current.saveBalance(b), current.saveHistory(b)]);
    expect(readBalanceCacheBestEffort(current.balanceDeps, b)?.balance).toMatchObject({
      status: 'active',
      address: b.address,
    });
    expect(readHistoryCacheSnapshotBestEffort(current.historyDeps, b)?.entries).toMatchObject([
      { id: `op-${b.address}` },
    ]);
    expect(current.balanceCache.getSnapshot(partition(a))).toBeUndefined();
    expect(current.historyCache.getSnapshot(partition(a))).toBeUndefined();
    await current.close();
  });

  it('reconciles the original hash and converges its public reads after node cooldown', async () => {
    const current = setup();
    current.connectivity('online');
    current.appState('active');
    await settle();

    const pending = new InMemoryPendingSubmissionRepository();
    const hash = `tx-${a.address}`;
    pending.create({
      id: `${networkId}:${hash}`,
      networkId,
      accountId: a.id,
      sourceAddress: a.address,
      transactionHash: hash,
      intentKind: 'payment',
      intentKey: hash,
      state: 'uncertain',
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const outcome = jest.fn(async (transactionHash: string) => ({
      status: 'confirmed' as const,
      transactionHash,
      ledger: 50,
    }));
    const coordinator = createTransactionReconciliationCoordinator({
      repository: pending,
      networkId,
      readInvalidation: current.invalidation,
      gateway: {
        loadTransactionOutcome: transactionHash => current.node.run(() => outcome(transactionHash)),
      },
    });
    current.liveBalances.mockResolvedValueOnce({
      status: 'active',
      address: a.address,
      balances: [{ kind: 'native', balance: '5.0000000' }],
      lastModifiedLedger: 50,
    });
    const completed = jest.fn();
    const stopConvergence = startPostSubmitReadConvergence({
      runtime: current.runtime,
      node: current.node,
      invalidation: current.invalidation,
      pending,
      coordinator,
      networkId,
      balance: current.balanceDeps,
      history: current.historyDeps,
      getAccount: id => (id === a.id ? a : undefined),
      onComplete: completed,
    });

    current.node.reportFailure(new NodeReadError('rate-limited', 20000), current.node.getSnapshot().generation);
    current.invalidation.invalidate({ networkId, accountId: a.id, transactionHash: hash });
    await tick(19999);
    expect(outcome).not.toHaveBeenCalled();
    expect(current.liveBalances).not.toHaveBeenCalled();
    expect(current.balanceCache.getSnapshot(partition(a))).toBeUndefined();
    expect(current.historyCache.getSnapshot(partition(a))).toBeUndefined();
    await tick(1);
    expect(current.node.getSnapshot().phase).toBe('healthy');
    await tick(1000);
    expect(pending.get(networkId, hash)).toMatchObject({ state: 'confirmed', ledger: 50 });
    expect(completed).toHaveBeenCalledWith('converged');
    expect(current.balanceCache.getSnapshot(partition(a))?.balance).toMatchObject({
      status: 'active',
      balances: [{ balance: '5.0000000' }],
    });
    expect(current.historyCache.getSnapshot(partition(a))?.entries).toMatchObject([{ transactionHash: hash }]);
    expect(current.balanceCache.getSnapshot(partition(b))).toBeUndefined();
    await tick(60000);
    expect(outcome).toHaveBeenCalledTimes(1);
    stopConvergence();
    await current.close();
  });

  it('rejects unverified network reads for both models until a matching endpoint is verified', async () => {
    const current = setup();
    current.probe.mockResolvedValueOnce('different-network');
    current.connectivity('online');
    current.appState('active');
    await settle();
    expect(current.node.getSnapshot().phase).toBe('wrong-network');
    await expect(current.saveBalance(a)).rejects.toMatchObject({ kind: 'cooldown' });
    await expect(current.saveHistory(a)).rejects.toMatchObject({ kind: 'cooldown' });
    expect(current.liveBalances).not.toHaveBeenCalled();
    expect(current.liveHistory).not.toHaveBeenCalled();
    expect(current.balanceCache.getSnapshot(partition(a))).toBeUndefined();
    expect(current.historyCache.getSnapshot(partition(a))).toBeUndefined();

    current.node.replaceEndpoint('https://verified.test');
    await settle();
    expect(current.node.getSnapshot().phase).toBe('healthy');
    expect(current.probe).toHaveBeenLastCalledWith('https://verified.test', expect.any(AbortSignal));
    await Promise.all([current.saveBalance(a), current.saveHistory(a)]);
    expect(current.balanceCache.getSnapshot(partition(a))).toBeDefined();
    expect(current.historyCache.getSnapshot(partition(a))).toBeDefined();
    await current.close();
  });
});
