import {
  catalogCategories,
  filterCatalogEntries,
  listedFeaturedEntries,
  uniqueCatalogEntriesByOrigin,
  uniqueCatalogTitlesByOrigin,
  type DappCatalogEntry,
} from '../catalog';
import { unconfiguredDappCatalog } from '../../../platform/dapps/unconfiguredDappCatalog';

const entries: readonly DappCatalogEntry[] = [
  { id: 'first', title: 'Alpha Wallet', description: 'Send and receive', category: 'Wallets', websiteUrl: 'https://a.example' },
  { id: 'second', title: 'Blue Explorer', description: 'Search the ledger', category: 'Tools', websiteUrl: 'https://b.example' },
  { id: 'third', title: 'Beta Wallet', description: 'Manage assets', category: 'Wallets', websiteUrl: 'https://c.example' },
];

describe('S14 read-only dApp catalog', () => {
  it('derives categories from received entries, rather than invented catalog categories', () => {
    expect(catalogCategories(entries)).toEqual(['Wallets', 'Tools']);
    expect(catalogCategories([])).toEqual([]);
  });

  it('filters exact categories and case-insensitive title, description or category matches', () => {
    expect(filterCatalogEntries(entries, 'Wallets', 'wallet').map(entry => entry.id)).toEqual(['first', 'third']);
    expect(filterCatalogEntries(entries, undefined, 'LEDGER').map(entry => entry.id)).toEqual(['second']);
    expect(filterCatalogEntries(entries, 'Tools', 'wallet')).toEqual([]);
  });

  it('preserves backend order, ignores whitespace-only search and does not alter original entries', () => {
    expect(filterCatalogEntries(entries, undefined, '  ').map(entry => entry.id)).toEqual(['first', 'second', 'third']);
    expect(entries.map(entry => entry.id)).toEqual(['first', 'second', 'third']);
  });

  it('matches normalized terms across public title, identifier, description, category and hostname', () => {
    const listing = {
      ...entries[1],
      id: 'lune-v2',
      title: 'Échange Explorer',
      websiteUrl: 'https://public.exchange.example.org/private?unlistedQuery=hidden',
    };
    const source = [entries[0], listing, entries[2]];
    expect(filterCatalogEntries(source, 'Tools', '  ＬＵＮＥ   ECHANGE   ledger public  ')).toEqual([listing]);
    expect(filterCatalogEntries(source, undefined, 'exchange.example.org')).toEqual([listing]);
    expect(filterCatalogEntries(source, undefined, 'https://public.exchange.example.org/a-different-path')).toEqual([listing]);
    expect(filterCatalogEntries(source, undefined, 'notexchange.example.org')).toEqual([]);
    expect(filterCatalogEntries(source, undefined, 'unlistedQuery')).toEqual([]);
    expect(filterCatalogEntries(source, undefined, 'private')).toEqual([]);
    expect(filterCatalogEntries(source, 'Wallets', 'exchange.example.org')).toEqual([]);
  });

  it('allows one typo in a longer identity word, without fuzzy host, short or description matches', () => {
    expect(filterCatalogEntries(entries, undefined, 'blue explroer')).toEqual([entries[1]]);
    expect(filterCatalogEntries(entries, undefined, 'explrer')).toEqual([entries[1]]);
    expect(filterCatalogEntries(entries, undefined, 'blua')).toEqual([]);
    expect(filterCatalogEntries(entries, undefined, 'ledgr')).toEqual([]);
    expect(filterCatalogEntries(entries, undefined, 'a.exampel')).toEqual([]);
  });

  it('presents only exact directory matches in featured order using canonical display metadata', () => {
    const featured = [
      { ...entries[2], title: 'Unmatched metadata' },
      { ...entries[0], websiteUrl: 'https://a.example/alternate-path' },
      entries[1],
      entries[2],
      { ...entries[0], id: 'featured-only' },
    ];
    const result = listedFeaturedEntries(entries, featured);
    expect(result).toEqual([entries[2], entries[1]]);
    expect(result[0]).toBe(entries[2]);
  });

  it('labels only unique canonical origins without carrying path/query or accepting malformed URLs', () => {
    const named = { ...entries[0], websiteUrl: 'https://example.org/app?session=private' };
    const second = { ...entries[1], websiteUrl: 'https://example.org:444/' };
    const conflict = { ...entries[2], websiteUrl: 'https://example.org:443/other' };
    const invalid = { ...entries[2], websiteUrl: 'invalid://example.org' };
    expect(uniqueCatalogEntriesByOrigin([named, invalid, second])).toEqual(new Map([
      ['https://example.org', named],
      ['https://example.org:444', second],
    ]));
    expect(uniqueCatalogTitlesByOrigin([named, second, conflict, named])).toEqual(
      new Map([['https://example.org:444', second.title]]),
    );
    expect(uniqueCatalogEntriesByOrigin([named, second, conflict, named])).toEqual(
      new Map([['https://example.org:444', second]]),
    );
  });

  it('has an honest unavailable result without generating fake entries', async () => {
    await expect(unconfiguredDappCatalog.load()).resolves.toEqual({ kind: 'unavailable' });
  });
});
