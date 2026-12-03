type RequestContinueRouting<Resolution> = Readonly<{
  isCurrentAttempt: () => boolean;
  isCurrentRoute: () => boolean;
  read: () => Promise<Resolution>;
  onCurrentResult: (result: Resolution) => void;
}>;

// Awaiting live Payment eligibility must never authorize navigation for a stale route or account.
export async function resolveRequestIfCurrent<Resolution>({
  isCurrentAttempt,
  isCurrentRoute,
  read,
  onCurrentResult,
}: RequestContinueRouting<Resolution>): Promise<Resolution | undefined> {
  if (!isCurrentAttempt() || !isCurrentRoute()) return;

  const result = await read();

  if (!isCurrentAttempt() || !isCurrentRoute()) return;
  onCurrentResult(result);
  return result;
}

/**
 * Monotonic focus epoch. A previously focused Request route can become focused
 * again before a slow eligibility promise settles; its earlier attempt must not revive.
 */
export function createRequestRouteFocusLifetime() {
  let generation = 0;
  let focused = false;
  return {
    focus(): void {
      generation += 1;
      focused = true;
    },
    blur(): void {
      generation += 1;
      focused = false;
    },
    capture(): () => boolean {
      const captured = generation;
      return () => focused && generation === captured;
    },
  };
}
