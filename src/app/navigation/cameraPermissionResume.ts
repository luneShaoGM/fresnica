import { createContext, useContext, useMemo } from 'react';
import { supportsCameraPermissionResume } from '@platform/system/cameraPermissionPrompt';
import type { AccountRecord } from '@capabilities/account/types';
import type { StellarPaymentAsset } from '@capabilities/stellar/types';
import type { InitialState } from '@react-navigation/native';

import type { RequestIngressPort, RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';

type Session = Readonly<{ foreground: boolean; locked: boolean; revision: number; backgroundRevision: number }>;

export type WalletCameraScope = Readonly<{
  accountId: string;
  accountAddress: string;
  selectedAccountId: string;
  networkId: string;
}>;

export type QrImportResumeMode = 'import-secret' | 'import-mnemonic';

export type CameraPermissionScope =
  | Readonly<WalletCameraScope & { kind: 'send-recipient' | 'request-scan' }>
  | Readonly<WalletCameraScope & { kind: 'send-asset'; asset: StellarPaymentAsset }>
  | Readonly<WalletCameraScope & { kind: 'activity-contact'; operationId: string }>
  | Readonly<{ networkId: string; kind: 'account-import'; origin: 'home' | 'settings'; mode: QrImportResumeMode }>
  | Readonly<{ networkId: string; kind: 'add-contact' | 'home-watch-only' | 'settings-watch-only' }>;
type PermissionResult = Readonly<{ status: RequestCameraPermissionState; canRestore: boolean }>;

export type CameraPermissionResume = Readonly<{
  returned?: CameraPermissionReturn;
  request: (scope: CameraPermissionScope) => Promise<RequestCameraPermissionState>;
  retire: () => void;
}>;

export const CameraPermissionResumeContext = createContext<CameraPermissionResume | undefined>(undefined);

type Attempt = Readonly<{ scope: CameraPermissionScope; start: Session } & (
  { kind: 'pending' } | { kind: 'answered'; status: RequestCameraPermissionState }
)>;
type CameraPermissionReturn = Readonly<{ scope: CameraPermissionScope; status: RequestCameraPermissionState }>;

// Call sites explicitly opt in with an empty destination. Photo import, iOS
// and unqualified flows use the original ingress unchanged.
export function useScopedCameraIngress<T extends Pick<RequestIngressPort, 'requestCameraPermission'>>(
  ingress: T | undefined,
  scope: CameraPermissionScope | undefined,
): T | undefined {
  const request = useContext(CameraPermissionResumeContext)?.request;
  return useMemo(() => {
    if (!ingress || !scope || !request || !supportsCameraPermissionResume()) return ingress;
    return { ...ingress, requestCameraPermission: () => request(scope) };
  }, [ingress, request, scope]);
}

// Held only above the foreground navigator, for one native request in the
// current wallet session. No payment fields, camera callbacks or grants.
export function createCameraPermissionResume(
  getSession: () => Session | undefined,
  requestNative: () => Promise<PermissionResult>,
) {
  let attempt: Attempt | undefined;
  const listeners = new Set<() => void>();
  const update = (next?: Attempt) => {
    attempt = next;
    for (const listener of listeners) listener();
  };
  const owns = (candidate: Attempt) => attempt === candidate;
  return {
    getSnapshot: () => attempt,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retire() {
      if (attempt) update();
    },
    async request(scope: CameraPermissionScope) {
      const start = getSession();
      if (attempt || !start?.foreground || start.locked) return 'denied' as const;
      const owned = { kind: 'pending' as const, scope, start };
      update(owned);
      const timeout = setTimeout(() => { if (owns(owned)) update(); }, 30_000);
      try {
        const result = await requestNative();
        const current = getSession();
        if (owns(owned)) update(result.canRestore && isPermissionReturn(current, owned)
          ? { kind: 'answered', scope, start, status: result.status } : undefined);
        return result.status;
      } catch (error) {
        if (owns(owned)) update();
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

function isPermissionReturn(current: Session | undefined, attempt: Attempt): boolean {
  return !!current && !current.locked && current.backgroundRevision === attempt.start.backgroundRevision + 1 &&
    current.revision === attempt.start.revision + 1;
}

export function cameraPermissionReturn(attempt: Attempt | undefined, session: Session) {
  if (!attempt || !session.foreground || !isPermissionReturn(session, attempt)) return {};
  return attempt.kind === 'pending' ? { waiting: true } : { returned: { scope: attempt.scope, status: attempt.status } };
}

export function cameraPermissionScopeIsCurrent(
  scope: CameraPermissionScope,
  current: Readonly<{
    networkId: string;
    selectedAccountId?: string;
    accounts: readonly AccountRecord[];
    isWatchOnly: (id: string) => boolean;
  }>,
): boolean {
  if (scope.networkId !== current.networkId) return false;
  if (!('accountId' in scope)) return true;
  if (scope.selectedAccountId !== current.selectedAccountId) return false;
  const needsSigner = scope.kind === 'send-recipient' || scope.kind === 'send-asset';
  return current.accounts.some(account => account.id === scope.accountId && account.address === scope.accountAddress &&
    account.networkId === scope.networkId && !account.hidden &&
    (!needsSigner || (account.identityKind === 'classic' && !current.isWatchOnly(account.id))));
}

export function cameraPermissionInitialState({ scope, status }: CameraPermissionReturn): InitialState {
  switch (scope.kind) {
    case 'send-recipient':
      return cameraStack('home', [{ name: 'home' }, {
        name: 'send-form', params: { accountId: scope.accountId, resumeRecipient: true },
      }]);
    case 'send-asset':
      // This is the public asset from the Asset Details entry alone. The
      // standard Send mount reloads balances and refuses a missing exact asset.
      return cameraStack('home', [{ name: 'home' }, {
        name: 'send-form', params: { accountId: scope.accountId, initialAsset: scope.asset },
      }]);
    case 'request-scan':
      return cameraStack('home', [{ name: 'home' }, {
        name: 'request', params: { accountId: scope.accountId, initialScan: true, resumeScanPermission: status },
      }]);
    case 'activity-contact':
      // Re-read the public history operation. Never restore the contact editor,
      // selected participant, address, memo, draft, scan or callback.
      return cameraStack('activity', [{ name: 'activity' }, {
        name: 'operation-details', params: { accountId: scope.accountId, operationId: scope.operationId },
      }]);
    case 'add-contact':
      return cameraStack('settings', [
        { name: 'settings-home' }, { name: 'address-book', params: { resumeAddContact: true } },
      ]);
    case 'account-import': {
      // Restore only the active empty form. A new Scan tap is mandatory.
      const page = { name: 'add-account', params: { resumeImportMode: scope.mode } };
      return scope.origin === 'home'
        ? cameraStack('home', [{ name: 'home' }, page])
        : cameraStack('settings', [{ name: 'settings-home' }, { name: 'accounts-settings' }, page]);
    }
    case 'home-watch-only':
      return cameraStack('home', [
        { name: 'home' }, { name: 'add-account', params: { resumeWatchOnly: true } },
      ]);
    case 'settings-watch-only':
      return cameraStack('settings', [
        { name: 'settings-home' }, { name: 'accounts-settings' }, { name: 'add-account', params: { resumeWatchOnly: true } },
      ]);
  }
}

function cameraStack(tab: 'home' | 'settings' | 'activity', routes: InitialState['routes']): InitialState {
  return { index: 0, routes: [{ name: 'main', state: {
    index: 0, routes: [{ name: tab, state: { index: routes.length - 1, routes } }],
  } }] };
}
