import { PresentationPreferences } from './PresentationPreferences';
import { DEFAULT_GENERAL_PREFERENCES } from '@capabilities/preferences/generalPreferences';
import type { NetworkAccessContinuation } from './applicationSession';
import { BackupCaptureProtectionContext } from '../features/onboarding/backupCaptureProtection';
import { startRecoveryCaptureProtection } from '../platform/system/recoveryCaptureProtection';
import { SessionGate } from './SessionGate';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, StatusBar } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { useAppTheme } from '@ui/theme';

import {
  getDeviceLocale,
  getDeviceNumberLocale,
  LocalizationProvider,
  resolveLocale,
  type SupportedLocale,
} from '../locale';
import { createAppServices, type AppServices } from './createAppServices';
import { isRequestPayerSupported } from '../capabilities/request/requestPayers';
import { startRequestDeepLinkIntake } from './readModels/startRequestDeepLinkIntake';
import type { LedgerReadRuntimeSnapshot } from './readModels/LedgerReadRuntime';
import { startLedgerReadLifecycle } from './readModels/startLedgerReadLifecycle';
import { subscribeToInternetConnectivity } from '../platform/system/networkConnectivity';
import { reactNativeRequestDeepLink } from '../platform/system/requestDeepLink';
import type { DappNetworkResume } from './navigation/dappNetworkResume';
import { AppNavigator } from './navigation/AppNavigator';
import { OverlayHost } from './OverlayHost';
import { UiNativeProvider } from './UiNativeProvider';
import type { AppRuntimeState } from './runtimeState';
import { resolveAppBootstrap } from './resolveBootstrap';
import {
  parseRequestDeepLink,
  resolveRequestDeepLink,
  type RequestDeepLinkParsed,
  type RequestDeepLinkResolved,
} from './requestDeepLinkRouting';

const inactiveReads: LedgerReadRuntimeSnapshot = { foreground: false, connectivity: 'unknown' };
const noSubscription = () => () => {};
const inactiveSnapshot = () => inactiveReads;

export function App() {
  const [runtime, setRuntime] = useState<AppRuntimeState>({ kind: 'loading' });
  const [serviceGeneration, setServiceGeneration] = useState(0);
  const [locale, setLocale] = useState<SupportedLocale>(() => getDeviceLocale());
  const networkAccess = useRef<NetworkAccessContinuation | undefined>(undefined);
  const servicesRef = useRef<AppServices | undefined>(undefined);
  const pendingClose = useRef<{
    generation: number;
    resume: () => () => void;
    close: () => void;
  } | undefined>(undefined);
  const pendingDappResume = useRef<DappNetworkResume | undefined>(undefined);
  const pendingShareReturn = useRef<{ origin: string; expiresAt: number } | undefined>(undefined);
  const [dappResume, setDappResume] = useState<DappNetworkResume>();
  const selectNodeForDapp = useCallback(async (request: DappNetworkResume, action: () => Promise<void>) => {
    pendingDappResume.current = request;
    try {
      await action();
    } finally {
      if (pendingDappResume.current === request) pendingDappResume.current = undefined;
    }
  }, []);
  const stageShareReturn = useCallback((origin: string) => {
    // Android's Share promise resolves when it starts the chooser, before AppState changes.
    const request = { origin, expiresAt: performance.now() + 2000 };
    pendingShareReturn.current = request;
    return () => {
      if (pendingShareReturn.current === request) pendingShareReturn.current = undefined;
    };
  }, []);
  const consumeDappResume = useCallback((request: DappNetworkResume) => {
    setDappResume(current => (current === request ? undefined : current));
  }, []);
  const intake = useRef<ReturnType<typeof startRequestDeepLinkIntake> | undefined>(undefined);
  const linkGeneration = useRef(0);
  const resolvedFor = useRef<Readonly<{
    parsed: RequestDeepLinkParsed;
    runtime: AppRuntimeState;
    request: RequestDeepLinkResolved;
  }> | undefined>(undefined);
  const readRuntime = useSyncExternalStore(
    runtime.kind === 'ready' ? runtime.services.ledgerReadRuntime.subscribe : noSubscription,
    runtime.kind === 'ready' ? runtime.services.ledgerReadRuntime.getSnapshot : inactiveSnapshot,
    inactiveSnapshot,
  );
  const access = runtime.kind === 'ready' ? runtime.services.applicationSession : undefined;
  const accessSnapshot = useSyncExternalStore(
    access?.subscribe ?? noSubscription,
    access?.getSnapshot ?? (() => undefined),
  );
  const generalPreferences = runtime.kind === 'ready' ? runtime.services.generalPreferences : undefined;
  const preferences = useSyncExternalStore(
    generalPreferences?.subscribe ?? noSubscription,
    generalPreferences?.getSnapshot ?? (() => DEFAULT_GENERAL_PREFERENCES),
  );
  const [parsedDeepLink, setParsedDeepLink] = useState<RequestDeepLinkParsed>();
  const [resolvedDeepLink, setResolvedDeepLink] = useState<RequestDeepLinkResolved>();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        networkAccess.current?.cancel();
        networkAccess.current = undefined;
        pendingDappResume.current = undefined;
        const share = pendingShareReturn.current;
        pendingShareReturn.current = undefined;
        const preferences = share && servicesRef.current?.networkSettings?.getSnapshot().preferences;
        setDappResume(
          share && performance.now() < share.expiresAt && preferences
            ? { origin: share.origin, networkId: preferences.networkId }
            : undefined,
        );
      }
    });
    return () => {
      subscription.remove();
      networkAccess.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!accessSnapshot?.locked) return;
    pendingShareReturn.current = undefined;
    pendingDappResume.current = undefined;
    setDappResume(undefined);
    linkGeneration.current += 1;
    intake.current?.dismiss();
    resolvedFor.current = undefined;
    setParsedDeepLink(undefined);
    setResolvedDeepLink(undefined);
  }, [accessSnapshot?.locked]);

  const captureDeepLink = useCallback((rawUrl: string) => {
    const services = servicesRef.current;
    if (!services) return;
    linkGeneration.current += 1;
    const parsed = parseRequestDeepLink(services.request, rawUrl);
    resolvedFor.current = undefined;
    services.diagnostics.info('request-deep-link-received', { details: parsed.diagnostics });
    setParsedDeepLink(parsed);
    setResolvedDeepLink(undefined);
  }, []);

  useEffect(() => {
    const owner = startRequestDeepLinkIntake({
      port: reactNativeRequestDeepLink,
      onCapture: captureDeepLink,
      onFailure: () => servicesRef.current?.diagnostics.warn('request-deep-link-initial-read-failed'),
    });
    intake.current = owner;
    return () => {
      owner.close();
      if (intake.current === owner) intake.current = undefined;
    };
  }, [captureDeepLink]);

  useEffect(() => {
    intake.current?.setReady(
      runtime.kind === 'ready' &&
        runtime.bootstrap.kind === 'ready' &&
        runtime.services.networkSettings?.getSnapshot().preferences.selectionConfirmed !== false &&
        readRuntime.foreground &&
        !accessSnapshot?.locked,
    );
    return () => intake.current?.setReady(false);
  }, [runtime, readRuntime.foreground, accessSnapshot?.locked]);

  useEffect(() => {
    const previous = pendingClose.current;
    pendingClose.current = undefined;
    if (previous?.generation === serviceGeneration) return previous.resume();
    previous?.close();

    let mounted = true;
    let ownedServices: AppServices | undefined;
    let stopLedgerReadLifecycle: (() => void) | undefined;
    let stopSessionLifecycle: (() => void) | undefined;

    const continuation = networkAccess.current;
    void createAppServices({
      networkAccessContinuation: continuation,
      onNetworkChanged: nextAccess => {
        pendingShareReturn.current = undefined;
        networkAccess.current?.cancel();
        networkAccess.current = nextAccess;
        if (AppState.currentState === 'background') {
          nextAccess?.cancel();
          networkAccess.current = undefined;
        }
        const resume = pendingDappResume.current;
        pendingDappResume.current = undefined;
        setDappResume(
          nextAccess?.isValid() &&
            AppState.currentState === 'active' &&
            resume?.networkId === ownedServices?.networkSettings?.getSnapshot().preferences.networkId
            ? resume
            : undefined,
        );
        stopLedgerReadLifecycle?.();
        servicesRef.current = undefined;
        intake.current?.setReady(false);
        intake.current?.dismiss();
        linkGeneration.current += 1;
        resolvedFor.current = undefined;
        setParsedDeepLink(undefined);
        setResolvedDeepLink(undefined);
        setRuntime({ kind: 'loading' });
        setServiceGeneration(generation => generation + 1);
      },
    })
      .then(created => {
        if (networkAccess.current === continuation) networkAccess.current = undefined;
        if (!mounted) {
          created.close();
          return;
        }

        ownedServices = created;
        if (continuation && (!continuation.isValid() || AppState.currentState === 'background'))
          created.applicationSession?.lock();
        created.applicationSession?.setForeground(AppState.currentState === 'active');
        const sessionSubscription = AppState.addEventListener('change', state => {
          // Native authentication can make iOS inactive; only real background retires authority.
          if (state === 'background') created.applicationSession?.setForeground(false);
          if (state === 'active') created.applicationSession?.setForeground(true);
        });
        stopSessionLifecycle = () => sessionSubscription.remove();
        servicesRef.current = created;
        stopLedgerReadLifecycle = startLedgerReadLifecycle({
          runtime: created.ledgerReadRuntime,
          node: created.nodeReadSession,
          invalidation: created.ledgerReadInvalidation,
          coordinator: created.transactionRecovery,
          networkId: created.onboarding.networkId,
          getAccounts: () => created.send.repository.listAccounts(),
          onFailure: error => created.diagnostics.warn('ledger-read-lifecycle-recovery-failed', { details: { error } }),
          currentAppState: AppState.currentState,
          hasWalletBiometricSigning: created.send.walletAuthentication?.hasBiometricSigning,
          subscribeAppState: listener => {
            const subscription = AppState.addEventListener('change', listener);
            return () => subscription.remove();
          },
          subscribeConnectivity: listener => subscribeToInternetConnectivity(listener),
        });
        const storedLocale = created.localePreferences.getLocale();
        const resolvedLocale = resolveLocale(storedLocale ?? getDeviceLocale());
        if (!storedLocale) {
          created.localePreferences.setLocale(resolvedLocale);
        }
        setLocale(resolvedLocale);

        setRuntime({
          kind: 'ready',
          services: created,
          bootstrap: resolveAppBootstrap({
            onboarding: created.onboarding,
            accountSelectionPreferences: created.accountSelectionPreferences,
            onPreferenceFailure: (networkId, error) =>
              created.diagnostics.warn('default-account-clear-failed', {
                details: { networkId, error },
              }),
          }),
        });
      })
      .catch(error => {
        if (mounted) {
          setRuntime({ kind: 'error', message: readableError(error) });
        }
      });

    const close = () => {
      stopLedgerReadLifecycle?.();
      stopSessionLifecycle?.();
      if (servicesRef.current === ownedServices) servicesRef.current = undefined;
      ownedServices?.close();
    };
    const release = () => {
      mounted = false;
      if (!__DEV__ || !ownedServices || servicesRef.current !== ownedServices) {
        close();
        return;
      }
      // Fast Refresh replays effects synchronously while keeping ready state.
      // Only the same mounted owner and network generation may reclaim this Realm.
      const pending = {
        generation: serviceGeneration,
        resume: () => {
          mounted = true;
          return release;
        },
        close,
      };
      pendingClose.current = pending;
      queueMicrotask(() => {
        if (pendingClose.current !== pending) return;
        pendingClose.current = undefined;
        close();
      });
    };
    return release;
  }, [captureDeepLink, serviceGeneration]);

  useEffect(() => {
    if (
      accessSnapshot?.locked ||
      parsedDeepLink === undefined ||
      runtime.kind !== 'ready' ||
      runtime.bootstrap.kind !== 'ready' ||
      runtime.services.networkSettings?.getSnapshot().preferences.selectionConfirmed === false ||
      !readRuntime.foreground ||
      readRuntime.connectivity === 'offline' ||
      (resolvedFor.current?.parsed === parsedDeepLink && resolvedFor.current.runtime === runtime)
    )
      return;
    let active = true;
    const generation = linkGeneration.current;
    const isCurrent = () => active &&
      generation === linkGeneration.current &&
      readRuntime === runtime.services.ledgerReadRuntime.getSnapshot();
    resolveRequestDeepLink(
      runtime.services.send,
      parsedDeepLink,
      runtime.bootstrap.accounts,
      accountId => isRequestPayerSupported(runtime.services.send.repository, accountId),
      isCurrent,
    )
      .then(resolved => {
        if (resolved && isCurrent()) {
          resolvedFor.current = { parsed: parsedDeepLink, runtime, request: resolved };
          setResolvedDeepLink(resolved);
        }
      })
      .catch(() => {
        runtime.services.diagnostics.warn('request-deep-link-resolution-failed', {
          details: { category: parsedDeepLink.diagnostics.category },
        });
        if (isCurrent()) {
          const request = { kind: 'blocked', reason: 'lookup-failed' } as const;
          resolvedFor.current = { parsed: parsedDeepLink, runtime, request };
          setResolvedDeepLink(request);
        }
      });
    return () => {
      active = false;
    };
  }, [parsedDeepLink, runtime, readRuntime, accessSnapshot?.locked]);

  const refreshBootstrap = useCallback(() => {
    setRuntime(current => {
      if (current.kind !== 'ready') {
        return current;
      }

      return {
        ...current,
        bootstrapRevision: (current.bootstrapRevision ?? 0) + 1,
        bootstrap: resolveAppBootstrap({
          onboarding: current.services.onboarding,
          accountSelectionPreferences: current.services.accountSelectionPreferences,
          onPreferenceFailure: (networkId, error) =>
            current.services.diagnostics.warn('default-account-clear-failed', {
              details: { networkId, error },
            }),
        }),
      };
    });
  }, []);

  const handleChangeLocale = useCallback((nextLocale: SupportedLocale) => {
    servicesRef.current?.localePreferences.setLocale(nextLocale);
    setLocale(nextLocale);
  }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <PresentationPreferences controller={generalPreferences}>
        <UiNativeProvider locale={locale}>
          <ThemeStatusBar />
          <LocalizationProvider
            locale={locale}
            onChangeLocale={handleChangeLocale}
            numberLocale={preferences.systemSeparators ? getDeviceNumberLocale() : 'en'}
            displayPreferences={preferences}
          >
            <BackupCaptureProtectionContext.Provider value={startRecoveryCaptureProtection}>
            <OverlayHost>
              <SessionGate runtime={runtime} refresh={refreshBootstrap}>
                <AppNavigator
                  runtime={runtime}
                  onRefreshBootstrap={refreshBootstrap}
                  dappNetworkNavigation={{ resume: dappResume, consume: consumeDappResume, select: selectNodeForDapp, stageShareReturn }}
                  deepLink={resolvedDeepLink}
                  captureDeepLinkSession={(request, bindReadSnapshot) => {
                    const owned = resolvedFor.current;
                    const services = servicesRef.current;
                    const generation = linkGeneration.current;
                    const start = services?.ledgerReadRuntime.getSnapshot();
                    return () => {
                      if (owned?.request !== request || owned.runtime !== runtime ||
                          resolvedFor.current !== owned || linkGeneration.current !== generation ||
                          !services || servicesRef.current !== services || services.applicationSession?.getSnapshot().locked) {
                        return false;
                      }
                      const now = services.ledgerReadRuntime.getSnapshot();
                      return now.foreground && (!bindReadSnapshot || now === start);
                    };
                  }}
                  onRetryDeepLink={() => {
                    const previous = resolvedFor.current;
                    if (!previous || previous.request !== resolvedDeepLink) return;
                    linkGeneration.current += 1;
                    resolvedFor.current = undefined;
                    setResolvedDeepLink(undefined);
                    setParsedDeepLink(parsed => parsed === previous.parsed ? { ...parsed } : parsed);
                  }}
                  onDismissDeepLink={() => {
                    if (resolvedFor.current?.request !== resolvedDeepLink) return;
                    linkGeneration.current += 1;
                    intake.current?.dismiss();
                    resolvedFor.current = undefined;
                    setParsedDeepLink(undefined);
                    setResolvedDeepLink(undefined);
                  }}
                />
              </SessionGate>
            </OverlayHost>
            </BackupCaptureProtectionContext.Provider>
          </LocalizationProvider>
        </UiNativeProvider>
      </PresentationPreferences>
    </SafeAreaProvider>
  );
}

function ThemeStatusBar() {
  const theme = useAppTheme();
  return <StatusBar animated barStyle={theme.statusBarContent === 'dark' ? 'dark-content' : 'light-content'} />;
}

function readableError(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

export default App;
