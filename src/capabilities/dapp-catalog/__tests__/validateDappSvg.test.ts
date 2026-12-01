import { validateDappSvg } from '../validateDappSvg';

const view = (body: string, attrs = 'viewBox="0 0 32 32"') => '<svg ' + attrs + '>' + body + '</svg>';
const path = '<path d="M4 17.5C9.5 17.5 14.5 6.5 20 6.5" stroke="#ffffff" stroke-width="4.2"/>';

it('normalizes bounded geometry and a fill-only named palette; omits CSS and metadata', () => {
  expect(validateDappSvg(view('<g translate="4">' + path + '</g>'))).toBeUndefined();
  const safe =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    view(
      '<defs><style>.cls-1{fill:#abc;}</style></defs><g transform="translate(4 4)" fill="none">' +
        '<path class="cls-1" d="M1,1c-1,1,2,2,3,3Z"/>' +
        path +
        '</g>',
      'id="Layer_1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1920"',
    );
  expect(validateDappSvg(safe)).toBe(
    '<svg viewBox="0 0 1920 1920"><g transform="translate(4 4)" fill="none">' +
      '<path d="M 1 1 c -1 1 2 2 3 3 Z" fill="#abc"/>' +
      '<path d="M 4 17.5 C 9.5 17.5 14.5 6.5 20 6.5" stroke="#ffffff" stroke-width="4.2"/></g></svg>',
  );
});

it.each([
  '<script/>',
  '<image href="https://example.com/a"/>',
  '<foreignObject/>',
  '<use href="#foo"/>',
  '<animate/>',
  '<path d="M0 0" onload="x"/>',
  '<path d="M0 0" fill="url(#x)"/>',
  '<style>@import "example";</style>',
  '<defs><style>.x{fill:#abc;stroke:#fff}</style></defs>',
  '<path d="M0 0 A32 32 0 0 0 1 1"/>',
  '<path d="M0"/>',
  '<path d="M0 0 L"/>',
  '<path d="M0 0 L100000 0"/>',
  '<path d="M0 0 4.123456789 1"/>',
  '<rect width="0" height="2"/>',
  '<path d="M0 0" d="M0 1"/>',
  '<g><g><g><g><g><g><g><g>' + path + '</g></g></g></g></g></g></g></g>',
  '<path d="M0 0 ' + '1 1 '.repeat(2049).trimEnd() + '"/>',
  '<path d="M0 0 L1 1"/><g>'.repeat(110),
])('rejects unsupported features or budget violations %#', body => {
  expect(validateDappSvg(view(body + path))).toBeUndefined();
});

it('rejects XML entities, foreign roots, mismatches, duplicate roots, and out-of-range view boxes', () => {
  for (const svg of [
    '<!DOCTYPE svg>' + view(path),
    view(path.replace('#ffffff', '&#x23;fff')),
    view(path, 'viewBox="0 0 0 32"'),
    view(path, 'viewBox="0 0 10001 32"'),
    view(path).replace('</svg>', '</g>'),
    view(path) + view(path),
    ' '.repeat(65_537) + view(path),
  ])
    expect(validateDappSvg(svg)).toBeUndefined();
});
