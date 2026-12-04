const MAX_CLASSIC_SEQUENCE = 9_223_372_036_854_775_807n;

// Stellar sequence numbers are signed int64 on the wire, nonnegative for Classic
// account state. Keep the canonical decimal string and never normalize a JS number.
export function canonicalClassicSequence(value: unknown): string | undefined {
  return typeof value === 'string' && /^(?:0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= MAX_CLASSIC_SEQUENCE
    ? value
    : undefined;
}

export function isNextClassicSequence(current: unknown, requested: unknown): boolean {
  const canonicalCurrent = canonicalClassicSequence(current);
  const canonicalRequested = canonicalClassicSequence(requested);
  return (
    canonicalCurrent !== undefined &&
    canonicalRequested !== undefined &&
    BigInt(canonicalRequested) === BigInt(canonicalCurrent) + 1n
  );
}
