// Only read-only preflight may be raced. The caller must still await any native signing it starts.
export function runDappClassicPreflight<T>(
  remainingMs: () => number,
  signal: AbortSignal,
  isCurrent: () => boolean,
  read: (live: () => boolean) => Promise<T>,
): Promise<T | undefined> {
  return new Promise(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const live = () => {
      try {
        return !settled && !signal.aborted && isCurrent() && remainingMs() > 0;
      } catch {
        return false;
      }
    };
    const finish = (result?: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      resolve(result);
    };
    const abort = () => finish();
    if (!live()) {
      finish();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    const schedule = () => {
      const remaining = remainingMs();
      if (!live() || !Number.isFinite(remaining)) {
        finish();
        return;
      }
      timer = setTimeout(schedule, Math.min(2_147_483_647, Math.ceil(remaining)));
    };
    schedule();
    // Suppress both a late result and a late rejection; neither can reach the signer.
    Promise.resolve()
      .then(() => (live() ? read(live) : undefined))
      .then(result => finish(live() ? result : undefined), abort);
  });
}
