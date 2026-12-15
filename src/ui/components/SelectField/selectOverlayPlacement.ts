export type Frame = Readonly<{ x: number; y: number; width: number; height: number }>;

export function selectOverlayPlacement(host: Frame, trigger: Frame, keyboardTop: number | undefined,
  insets: Readonly<{ top: number; right: number; bottom: number; left: number }>,
  compact: boolean, desiredHeight: number) {
  if (![...Object.values(host), ...Object.values(trigger)].every(Number.isFinite) ||
    host.height <= 0 || host.width <= 0 || trigger.height <= 0 || trigger.width <= 0) return undefined;
  const leftEdge = insets.left + 8;
  const rightEdge = host.width - insets.right - 8;
  const top = insets.top + 8;
  const bottom = Math.min(host.height - insets.bottom, (keyboardTop ?? Infinity) - host.y) - 8;
  const x = trigger.x - host.x;
  const y = trigger.y - host.y;
  if (x + trigger.width <= 0 || x >= host.width || rightEdge <= leftEdge || bottom <= top) return undefined;
  const width = Math.min(rightEdge - leftEdge, Math.max(compact ? 192 : 0, trigger.width));
  const left = Math.max(leftEdge, Math.min(rightEdge - width, compact ? x + trigger.width - width : x));
  const belowStart = Math.max(top, y + trigger.height + 4);
  const aboveEnd = Math.min(bottom, y - 4);
  const below = bottom - belowStart;
  const above = aboveEnd - top;
  // Do not present an unselectable sliver (one 48dp row plus padding).
  if (Math.max(below, above) < 66 ||
    (keyboardTop === undefined && (y + trigger.height <= 0 || y >= host.height))) return undefined;
  const limit = Math.max(66, Math.min(desiredHeight, 360));
  return below >= limit || below >= above
    ? { left, width, top: belowStart, maxHeight: Math.min(360, below) }
    : { left, width, bottom: host.height - aboveEnd, maxHeight: Math.min(360, above) };
}
