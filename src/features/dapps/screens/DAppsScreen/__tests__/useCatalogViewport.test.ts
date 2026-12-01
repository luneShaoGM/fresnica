import { intersectingRows } from '../useCatalogViewport';

describe('catalog row visibility', () => {
  const rows = new Map([
    ['featured:demo', { top: 180, height: 80 }],
    ['all:demo', { top: 280, height: 80 }],
    ['all:later', { top: 360, height: 80 }],
    ['all:unmeasured', { top: 200, height: 0 }],
  ]);
  it('loads nothing without a measured viewport and excludes exact edge contact', () => {
    expect(intersectingRows(rows, { top: 0, height: 0 }, 20)).toEqual([]);
    expect(intersectingRows(rows, { top: 0, height: 200 }, 20)).toEqual([]);
  });
  it('tracks actual row ranges, content inset and scrolling independently for duplicates', () => {
    expect(intersectingRows(rows, { top: 200, height: 100 }, 20)).toEqual(['featured:demo']);
    expect(intersectingRows(rows, { top: 300, height: 100 }, 20)).toEqual(['all:demo', 'all:later']);
  });
});
