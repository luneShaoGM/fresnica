import React, { useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { accountAvatarAddress, type AccountAvatarPort } from '@capabilities/contacts/AccountAvatars';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { AccountAvatarContext } from './accountAvatarContext';

const EMPTY = Object.freeze({ enabled: false, readable: false, revision: 0 });
const subscribeNothing = () => () => {};
const emptySnapshot = () => EMPTY;

export function AccountAvatar({
  address,
  active = true,
  size = 40,
  shape,
}: Readonly<{ address: string; active?: boolean; size?: number; shape?: "circle" }>) {
  const service = useContext(AccountAvatarContext);
  const snapshot = useSyncExternalStore(
    service?.subscribe ?? subscribeNothing,
    service?.getSnapshot ?? emptySnapshot,
    emptySnapshot,
  );
  const key = accountAvatarAddress(address);
  // Keep cached media during navigation transitions; active only gates new loads.
  const online = !!key && service?.allowsOnline(key) === true;
  const uri = online && key ? service?.read(key) : undefined;
  const scope = useRef<Readonly<{ key: string; service: AccountAvatarPort; revision: number }> | undefined>(undefined);
  useEffect(() => {
    if (!active || !key || !service || !online) {
      scope.current = undefined;
      return;
    }
    if (uri) {
      scope.current = { key, service, revision: snapshot.revision };
      return;
    }
    // Only an observed image can become an automatic expiry refresh.
    // Initial loads stay retryable when React replays mount effects.
    const onlyExpired =
      scope.current?.key === key && scope.current?.service === service && scope.current?.revision === snapshot.revision;
    const owner = new AbortController();
    service.load(key, owner.signal, { onlyExpired }).catch(() => undefined);
    return () => owner.abort();
  }, [active, key, service, online, snapshot.revision, uri]);
  return (
    <AccountAvatarImage
      uri={uri}
      seed={key}
      size={size}
      shape={shape}
      onError={() => {
        if (key && uri) service?.reject(key, uri);
      }}
    />
  );
}
