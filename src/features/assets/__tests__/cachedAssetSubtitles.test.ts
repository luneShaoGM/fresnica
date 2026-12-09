import { cachedAssetSubtitles } from '../cachedAssetSubtitles';

const credit = (code: string, issuer: string) => ({ kind: 'credit' as const, code, issuer });
const first = credit('USD', 'GABC' + 'A'.repeat(48) + 'CDEF');
const second = credit('USD', 'GABC' + 'B'.repeat(48) + 'CDEF');
const third = credit('USD', 'GXYZ' + 'C'.repeat(48) + 'ZYXW');

it('uses the locally available domain or canonical abbreviated issuer', () => {
  const readDomain = jest.fn().mockReturnValueOnce('one.example').mockReturnValueOnce(undefined);
  const subtitle = cachedAssetSubtitles([first, first, { kind: 'native' }, third], readDomain);
  expect(readDomain.mock.calls).toEqual([[first], [third]]);
  expect(subtitle(first)).toEqual({ text: 'one.example', numberOfLines: 1 });
  expect(subtitle(third)).toEqual({ text: 'GXYZ...ZYXW', numberOfLines: 1 });
});

it('shows issuers instead of equal cached domains for equal tickers', () => {
  const subtitle = cachedAssetSubtitles([first, third], () => 'same.example');
  expect(subtitle(first)).toEqual({ text: 'GABC...CDEF', numberOfLines: 1 });
  expect(subtitle(third)).toEqual({ text: 'GXYZ...ZYXW', numberOfLines: 1 });
});

it('lets colliding exact issuer labels wrap rather than shorten them again', () => {
  const subtitle = cachedAssetSubtitles([first, second], () => 'same.example');
  expect(subtitle(first)).toEqual({ text: first.issuer, numberOfLines: undefined });
  expect(subtitle(second)).toEqual({ text: second.issuer, numberOfLines: undefined });
});
