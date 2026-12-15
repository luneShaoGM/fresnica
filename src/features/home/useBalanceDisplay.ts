import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import {
  cacheBalanceSnapshotBestEffort,
  readBalanceCacheBestEffort,
  type BalanceProductDependencies,
} from '@capabilities/balance/BalanceCacheHydration';
import { loadBalanceSnapshot } from '@capabilities/balance/loadBalanceSnapshot';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import { projectFeatureError } from '../featureError';
import { failBalanceRefresh, startBalanceRefresh, type BalanceDisplayState } from './balanceReadModel';

export function useBalanceDisplay(
  account: AccountRecord,
  dependencies: BalanceProductDependencies,
  active: boolean,
  invalidationRevision: number,
): {
  state: BalanceDisplayState;
  revalidating: boolean;
  refresh: (beforeLoad?: () => Promise<unknown>, showProgress?: boolean) => Promise<void> | undefined;
  verifiedInactive?: boolean;
  hasFreshInactiveSnapshot: () => boolean;
} {
  const [state, setState] = useState<BalanceDisplayState>({ kind: 'loading' });
  const [pending, setPending] = useState<{ request: number; partition: string; revision: number }>();
  const version = useRef(0);
  const acceptedInactiveRequest = useRef<number | undefined>(undefined);
  const acceptedPartition = useRef<string | undefined>(undefined);
  const verifiedInactivePartition = useRef<string | undefined>(undefined);
  const enabled = useRef(active);
  const partition = JSON.stringify([dependencies.networkId, account.networkId, account.id, account.address, account.identityKind]);
  const live = useRef({ active, account, dependencies, invalidationRevision });
  live.current = { active, account, dependencies, invalidationRevision };
  const ownsScope = useCallback(() =>
    live.current.active && live.current.account === account && live.current.dependencies === dependencies &&
    live.current.invalidationRevision === invalidationRevision, [account, dependencies, invalidationRevision]);
  const displayedPartition = useRef(partition);

  const refresh = useCallback(
    (beforeLoad?: () => Promise<unknown>, showProgress = false) => {
      if (!enabled.current || !ownsScope()) return;
      const request = ++version.current;
      const owns = () => request === version.current && ownsScope();
      setPending({ request, partition, revision: invalidationRevision });
      const changed = displayedPartition.current !== partition;
      displayedPartition.current = partition;
      if (changed) verifiedInactivePartition.current = undefined;
      const silent = !showProgress && !changed && acceptedPartition.current === partition;
      const cached =
        dependencies.networkId === account.networkId ? readBalanceCacheBestEffort(dependencies, account) : undefined;
      if (!silent)
        setState(current =>
          !changed && current.kind === 'error'
            ? current
            : startBalanceRefresh(changed ? { kind: 'loading' } : current, cached),
        );
      const before = beforeLoad
        ? Promise.resolve()
            .then(beforeLoad)
            .catch(() => undefined)
        : Promise.resolve();
      return before
        .then(async () => {
          if (!owns()) return;
          const snapshot = await loadBalanceSnapshot(dependencies, account);
          if (!owns()) return;
          const updatedAt = dependencies.now();
          cacheBalanceSnapshotBestEffort(dependencies, account, snapshot, updatedAt);
          acceptedPartition.current = partition;
          verifiedInactivePartition.current = snapshot.status === 'inactive' ? partition : undefined;
          acceptedInactiveRequest.current = snapshot.status === 'inactive' ? request : undefined;
          setState(current => {
            if (
              silent &&
              current.kind === 'ready' &&
              JSON.stringify(current.snapshot) === JSON.stringify(snapshot) &&
              !current.stale &&
              !current.refreshFailed
            )
              return current;
            return {
              kind: 'ready',
              snapshot,
              stale: false,
              refreshing: false,
              refreshFailed: false,
              ...(snapshot.status === 'unsupported-account' ? {} : { lastSuccessfulUpdateAt: updatedAt }),
            };
          });
        })
        .catch(error => {
          if (!owns()) return;
          // A foreground root probe is not a failed balance request. Health
          // publication invalidates this read once the node finishes checking.
          if ((error instanceof NodeReadError && (error.kind === 'checking' || error.kind === 'superseded')) ||
              (error instanceof Error && error.message === 'ledger-read-superseded')) {
            setState(current => current.kind === 'ready' && !current.refreshing
              ? { ...current, stale: true, refreshing: true }
              : current);
            return;
          }
          const message = projectFeatureError(error, {
            fallbackMessage: 'Unable to load balances.',
            fallbackRetryable: true,
          }).message;
          setState(current =>
            silent && current.kind === 'ready' && current.refreshFailed && !current.refreshing
              ? current
              : failBalanceRefresh(current, message),
          );
        })
        .finally(() => {
          if (owns()) setPending(undefined);
        });
    },
    [account, dependencies, invalidationRevision, ownsScope, partition],
  );

  useEffect(() => {
    enabled.current = active;
    if (!active) return;
    refresh();
    return () => {
      enabled.current = false;
      version.current += 1;
    };
  }, [active, invalidationRevision, refresh]);

  const hasFreshInactiveSnapshot = useCallback(
    () =>
      enabled.current &&
      ownsScope() &&
      displayedPartition.current === partition &&
      verifiedInactivePartition.current === partition &&
      acceptedInactiveRequest.current === version.current,
    [ownsScope, partition],
  );

  return {
    hasFreshInactiveSnapshot,
    revalidating: active && pending?.request === version.current && pending.partition === partition &&
      pending.revision === invalidationRevision,
    state: displayedPartition.current === partition ? state : ({ kind: 'loading' } as BalanceDisplayState),
    verifiedInactive: verifiedInactivePartition.current === partition,
    refresh,
  };
}
