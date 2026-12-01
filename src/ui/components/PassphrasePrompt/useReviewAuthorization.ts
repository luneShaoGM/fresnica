import { useCallback, useRef, useState, type RefObject } from 'react';
import type { PassphraseInputHandle } from '../PassphraseInput';

export function useReviewAuthorization(
  inputRef: RefObject<PassphraseInputHandle | null>,
  setHasValue: (value: boolean) => void,
) {
  const [ticket, setTicket] = useState<symbol>();
  const live = useRef<symbol | undefined>(undefined);

  const clear = useCallback(() => {
    live.current = undefined;
    inputRef.current?.clear();
    setHasValue(false);
    setTicket(undefined);
  }, [inputRef, setHasValue]);

  const open = useCallback(() => {
    if (live.current !== undefined) return;
    inputRef.current?.clear();
    setHasValue(false);
    const next = Symbol();
    live.current = next;
    setTicket(next);
  }, [inputRef, setHasValue]);

  const owns = useCallback(
    (candidate: symbol | undefined) => candidate !== undefined && live.current === candidate,
    [],
  );

  return { ticket, open, clear, owns };
}
