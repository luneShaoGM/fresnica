import { shouldDismissSheetSwipe, shouldStartSheetSwipe } from '../AppModal';

describe('AppModal sheet drag-dismiss threshold', () => {
  it('closes after a deliberate downward distance', () => {
    expect(shouldDismissSheetSwipe(111, 0)).toBe(true);
    expect(shouldDismissSheetSwipe(110, 0)).toBe(false);
  });
  it('closes on a downward flick, but not a small accidental movement', () => {
    expect(shouldDismissSheetSwipe(30, 1300)).toBe(true);
    expect(shouldDismissSheetSwipe(10, 2000)).toBe(false);
  });
  it('keeps the sheet open after upward or short slow gestures', () => {
    expect(shouldDismissSheetSwipe(-120, -2000)).toBe(false);
    expect(shouldDismissSheetSwipe(32, 400)).toBe(false);
  });
});

describe('AppModal sheet drag direction', () => {
  it.each([
    [24, 10, true],
    [24, -10, true],
    [10, 24, false],
    [10, -24, false],
    [24, 24, false],
    [-24, 10, false],
    [8, 0, false],
  ])('classifies dy=%s dx=%s as %s', (dy, dx, accepted) => {
    expect(shouldStartSheetSwipe(dy, dx)).toBe(accepted);
  });
});
