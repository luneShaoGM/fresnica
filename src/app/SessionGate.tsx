import { configureLockFrost, prepareLockFrost } from '../platform/system/lockFrost';
import type { LockFrostSurfaceId } from '@ui/components/Screen/lockFrostSurface';
import { LockBlurView } from '../platform/system/LockBlurView';
import { leaseSessionServices } from './leaseSessionServices';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { AppRuntimeState } from './runtimeState';
import { SessionUnlockScreen } from '../features/security/SessionUnlockScreen/SessionUnlockScreen';
import { SessionControlsContext } from '../features/security/sessionControls';
import { readNativePrivacyState, revealForegroundSurface } from '../platform/system/privacyShield';
import type { ForegroundResume } from './navigation/foregroundResume';
import { requestCameraPermissionPrompt } from '../platform/system/cameraPermissionPrompt';
import {
  createCameraPermissionResume,
  cameraPermissionReturn,
  type CameraPermissionResume,
} from './navigation/cameraPermissionResume';
import type { LockResume } from './navigation/lockDestination';
import { createSendReviewResumeStore, type SendReviewResume } from './navigation/sendReviewResume';
import type { ApplicationSessionSnapshot } from './applicationSession';

const unguarded: ApplicationSessionSnapshot = {
  locked: false,
  foreground: true,
  revision: 0,
  backgroundRevision: 0,
  canLock: false,
};
const subscribeNothing = () => () => {};
const readUnguarded = () => unguarded;
export function SessionGate({
  runtime,
  refresh,
  children,
}: Readonly<{
  runtime: AppRuntimeState;
  refresh: () => void;
  children: React.ReactElement<{
    runtime: AppRuntimeState;
    onLockSurface?: (source?: LockFrostSurfaceId) => void;
    foregroundResume?: ForegroundResume;
    lockResume?: LockResume;
    sendReviewResume?: SendReviewResume;
    cameraPermissionResume?: CameraPermissionResume;
  }>;
}>) {
  const acknowledged = useRef({ native: 0, js: 0 });
  const session = runtime.kind === 'ready' ? runtime.services.applicationSession : undefined;
  const snapshot = useSyncExternalStore(session?.subscribe ?? subscribeNothing, session?.getSnapshot ?? readUnguarded);
  // Retire the entire navigator on background. Remember only a safe destination
  // in the same unlocked session; never keep the old navigation state.
  const foregroundDestination = useMemo(
    () => !session || snapshot.locked ? undefined : { current: undefined as ForegroundResume['destination'] },
    [session, snapshot.locked],
  );
  const sendReviewResumeStore = useMemo(createSendReviewResumeStore, [session]);
  const recipientPermission = useMemo(
    () => createCameraPermissionResume(() => session?.getSnapshot(), requestCameraPermissionPrompt),
    [session],
  );
  const recipientPermissionAttempt = useSyncExternalStore(recipientPermission.subscribe, recipientPermission.getSnapshot);
  const recipientReturn = cameraPermissionReturn(recipientPermissionAttempt, snapshot);
  const lockDestination = useMemo(
    () => ({ session, current: undefined as LockResume['destination'], awaitingRestore: false }),
    [session],
  );
  useLayoutEffect(() => {
    if (lockDestination.session && snapshot.locked) lockDestination.awaitingRestore = true;
  }, [lockDestination, snapshot.locked]);
  useLayoutEffect(() => {
    if (snapshot.locked) recipientPermission.retire();
  }, [recipientPermission, snapshot.locked]);
  // Frost has a separate lifetime: only the surface identifier survives lock.
  const frost = useMemo(() => ({ session, source: undefined as LockFrostSurfaceId | undefined }), [session]);
  const claimAutomaticUnlock = useMemo(() => {
    let available = !!session && snapshot.locked;
    return () => {
      if (!available) return false;
      available = false;
      return true;
    };
  }, [session, snapshot.locked]);
  const isCurrent = () => {
    const current = frost.session?.getSnapshot();
    return current?.foreground && !current.locked && current.revision === snapshot.revision;
  };
  const onLockSurface = (source?: LockFrostSurfaceId) => {
    if (!isCurrent()) return;
    frost.source = source;
    configureLockFrost(source);
  };
  const lock = () => {
    if (!session || !isCurrent()) return;
    const source = frost.source;
    // Queue the drawing before unmount. Never await a cosmetic effect to revoke access.
    if (source) prepareLockFrost(source);
    sendReviewResumeStore.capture(undefined, snapshot.backgroundRevision);
    recipientPermission.retire();
    session.lock();
  };
  const leasedRuntime = useMemo(
    () =>
      runtime.kind === 'ready' && session
        ? { ...runtime, services: leaseSessionServices(runtime.services, snapshot.revision) }
        : runtime,
    [runtime, session, snapshot.revision],
  );
  useEffect(() => {
    session?.refreshInventory();
  }, [session, runtime]);
  // A system permission Activity causes an ordinary foreground bootstrap refresh.
  // Publishing the one-shot camera return first makes the fresh form immediately
  // lose its service lease when the account inventory arrives, closing its camera.
  const refreshRevision = runtime.kind === 'ready' ? (runtime.bootstrapRevision ?? 0) : -1;
  const foregroundRefresh = useMemo(() => ({
    session,
    foreground: snapshot.foreground,
    backgroundRevision: snapshot.backgroundRevision,
    before: undefined as number | undefined,
  }), [session, snapshot.foreground, snapshot.backgroundRevision]);
  const currentRefresh = useRef(refreshRevision);
  useLayoutEffect(() => { currentRefresh.current = refreshRevision; }, [refreshRevision]);
  useEffect(() => {
    if (foregroundRefresh.session && foregroundRefresh.foreground) {
      foregroundRefresh.before = currentRefresh.current;
      refresh();
    }
  }, [foregroundRefresh, refresh]);
  useLayoutEffect(() => {
    if (!snapshot.foreground) return;
    let live = true;
    const frame = requestAnimationFrame(() => {
      readNativePrivacyState()
        .then(native => {
          if (!live || !native) return;
          // Loading and startup errors are non-sensitive. Uncover them without
          // retiring a missed background; the ready session still locks first.
          if (runtime.kind !== 'ready' || !session) return revealForegroundSurface(native.generation);
          if (session.getSnapshot() !== snapshot) return;
          const missed =
            native.backgroundCount - acknowledged.current.native >
            snapshot.backgroundRevision - acknowledged.current.js;
          acknowledged.current = { native: native.backgroundCount, js: snapshot.backgroundRevision };
          if (missed) {
            session.retireMissedBackground();
            return;
          }
          return revealForegroundSurface(native.generation);
        })
        .catch(() => undefined);
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [snapshot, runtime.kind, session]);
  if (!snapshot.foreground) return null;
  if (session && snapshot.locked)
    return (
      <SessionUnlockScreen
        key={snapshot.revision}
        backdrop={frost.source ? <LockBlurView sourceId={frost.source} /> : undefined}
        claimAutomaticUnlock={claimAutomaticUnlock}
        unlock={session.unlock}
        cancel={session.cancelUnlock}
        canUseBiometrics={session.canUseBiometrics}
        unlockWithBiometrics={session.unlockWithBiometrics}
      />
    );
  if (recipientReturn.waiting || (recipientReturn.returned &&
    (foregroundRefresh.before === undefined || refreshRevision <= foregroundRefresh.before))) return null;

  return (
    <SessionControlsContext.Provider value={session ? { canLock: snapshot.canLock, lock } : undefined}>
      <React.Fragment key={snapshot.revision}>
        {React.cloneElement(children, {
          runtime: leasedRuntime,
          onLockSurface,
          cameraPermissionResume: session ? {
            returned: recipientReturn.returned,
            request: recipientPermission.request,
            retire: recipientPermission.retire,
          } : undefined,
          sendReviewResume: session ? {
            destination: snapshot.passphraseChanged ? undefined :
              sendReviewResumeStore.afterBackground(snapshot.backgroundRevision),
            capture: destination => {
              if (isCurrent()) sendReviewResumeStore.capture(destination, snapshot.backgroundRevision);
            },
          } : undefined,
          lockResume: session ? {
            destination: lockDestination.awaitingRestore ? lockDestination.current : undefined,
            capture: destination => {
              if (!isCurrent()) return;
              lockDestination.awaitingRestore = false;
              lockDestination.current = destination;
            },
          } : undefined,
          foregroundResume: foregroundDestination ? {
            destination: snapshot.passphraseChanged ? { kind: 'settings', path: ['settings-home', 'security-settings'] } : foregroundDestination.current,
            capture: destination => {
              if (isCurrent()) foregroundDestination.current = destination;
            },
          } : undefined,
        })}
      </React.Fragment>
    </SessionControlsContext.Provider>
  );
}
