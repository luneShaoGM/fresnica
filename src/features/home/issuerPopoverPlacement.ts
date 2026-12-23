export type IssuerPopoverPlacement = Readonly<{
  bottom?: number;
  top?: number;
  maxHeight: number;
}>;

export function placeIssuerPopover(
  width: number,
  height: number,
  anchorTop: number,
  anchorHeight: number,
): IssuerPopoverPlacement | undefined {
  if (![width, height, anchorTop, anchorHeight].every(Number.isFinite) || width <= 32 || anchorHeight <= 0 ||
    anchorTop + anchorHeight <= 0 || anchorTop >= height) return undefined;
  const aboveEnd = Math.min(height - 8, anchorTop - 6);
  const belowStart = Math.max(8, anchorTop + anchorHeight + 6);
  const aboveSpace = aboveEnd - 8;
  const belowSpace = height - 8 - belowStart;
  if (aboveSpace >= 104 || (aboveSpace >= 64 && aboveSpace >= belowSpace)) {
    return { bottom: height - aboveEnd, maxHeight: aboveSpace };
  }
  return belowSpace >= 64 ? { top: belowStart, maxHeight: belowSpace } : undefined;
}
