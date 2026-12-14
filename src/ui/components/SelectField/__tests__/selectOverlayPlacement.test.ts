import { selectOverlayPlacement } from '../selectOverlayPlacement';

const frame = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const none = { top: 0, right: 0, bottom: 0, left: 0 };

it('anchors a small Settings pill at its right edge in the screen viewport, not its scroll offset', () => {
  const result = selectOverlayPlacement(frame(6, 80, 340, 600), frame(250, 180, 72, 44), undefined, none, true, 244);
  expect(result).toEqual({ left: 124, top: 148, width: 192, maxHeight: 360 });
});

it('keeps a long menu above a lower trigger inside the current sheet/IME viewport', () => {
  const result = selectOverlayPlacement(frame(0, 24, 320, 650), frame(10, 330, 300, 48), 390,
    { top: 24, right: 10, bottom: 24, left: 10 }, false, 850);
  expect(result).toEqual({ left: 18, bottom: 348, width: 284, maxHeight: 270 });
});

it('keeps already-open search results reachable above a trigger covered by the keyboard', () => {
  const result = selectOverlayPlacement(frame(0, 0, 300, 600), frame(4, 405, 298, 44), 245, none, false, 400);
  expect(result).toEqual({ left: 8, bottom: 363, width: 284, maxHeight: 229 });
});

it('closes instead of leaving an empty barrier if the anchor is detached or neither side fits a full choice', () => {
  for (const anchor of [frame(0, 8, 100, 90), frame(0, 150, 100, 44), frame(0, 30, 0, 44), frame(NaN, 0, 20, 44)]) {
    expect(selectOverlayPlacement(frame(0, 0, 300, 120), anchor, undefined, none, true, 240)).toBeUndefined();
  }
});
