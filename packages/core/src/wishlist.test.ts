import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WISHLIST_FILTER,
  TRASH_RETENTION_DAYS,
  activeWishlistFilterCount,
  daysLeftInTrash,
  expiredFromTrash,
  filterAndSortWishlist,
  filterWishlist,
  isInTrash,
  normalizeWishlistItem,
  parseWishlistFilter,
} from './wishlist';
import type { WishlistItem } from './types';

const NOW = new Date('2026-08-15T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

let counter = 0;
const makeItem = (overrides: Partial<WishlistItem> = {}): WishlistItem => ({
  id: `w${(counter += 1)}`,
  tmdbId: null,
  title: 'Untitled',
  titleDe: null,
  year: 2000,
  posterPath: null,
  runtime: 100,
  desiredFormat: null,
  genreIds: [],
  buyable: true,
  deletedAt: null,
  note: null,
  addedAt: daysAgo(10),
  ...overrides,
});

describe('normalizeWishlistItem', () => {
  it('fills in fields an older document does not have', () => {
    const legacy = {
      id: 'w1',
      tmdbId: 1726,
      title: 'Iron Man',
      year: 2008,
      posterPath: null,
      runtime: 126,
      addedAt: daysAgo(40),
    } as unknown as WishlistItem;

    const item = normalizeWishlistItem(legacy);
    expect(item.genreIds).toEqual([]);
    // Entries written before the flag existed were things you could buy.
    expect(item.buyable).toBe(true);
    expect(item.deletedAt).toBeNull();
    expect(item.title).toBe('Iron Man');
  });

  it('leaves a modern document alone', () => {
    const item = makeItem({ buyable: false, genreIds: [28] });
    expect(normalizeWishlistItem(item)).toEqual(item);
  });
});

describe('trash', () => {
  it('counts down from the retention window', () => {
    expect(daysLeftInTrash(makeItem({ deletedAt: daysAgo(0) }), NOW)).toBe(TRASH_RETENTION_DAYS);
    expect(daysLeftInTrash(makeItem({ deletedAt: daysAgo(10) }), NOW)).toBe(
      TRASH_RETENTION_DAYS - 10,
    );
  });

  it('never reports a negative number of days', () => {
    expect(daysLeftInTrash(makeItem({ deletedAt: daysAgo(90) }), NOW)).toBe(0);
  });

  it('separates live entries from deleted ones', () => {
    expect(isInTrash(makeItem())).toBe(false);
    expect(isInTrash(makeItem({ deletedAt: daysAgo(1) }))).toBe(true);
  });

  it('only reports entries past the window as expired', () => {
    const fresh = makeItem({ deletedAt: daysAgo(29) });
    const due = makeItem({ deletedAt: daysAgo(30) });
    const live = makeItem();

    const expired = expiredFromTrash([fresh, due, live], NOW);
    expect(expired.map((entry) => entry.id)).toEqual([due.id]);
  });
});

describe('filterWishlist', () => {
  const buyable = makeItem({ title: 'Heat', buyable: true, desiredFormat: '4k', genreIds: [28] });
  const upcoming = makeItem({ title: 'Dune Messiah', buyable: false, desiredFormat: 'combo' });
  const noFormat = makeItem({ title: 'Solaris', buyable: true, desiredFormat: null });

  const all = [buyable, upcoming, noFormat];
  const pick = (filter: Partial<typeof DEFAULT_WISHLIST_FILTER>) =>
    filterWishlist(all, { ...DEFAULT_WISHLIST_FILTER, ...filter })
      .map((entry) => entry.title)
      .sort();

  it('separates what you can buy from what you have to wait for', () => {
    expect(pick({ buyable: 'buyable' })).toEqual(['Heat', 'Solaris']);
    expect(pick({ buyable: 'upcoming' })).toEqual(['Dune Messiah']);
    expect(pick({ buyable: 'all' })).toEqual(['Dune Messiah', 'Heat', 'Solaris']);
  });

  it('matches the format you are holding out for', () => {
    expect(pick({ formats: ['4k'] })).toEqual(['Heat']);
    expect(pick({ formats: ['combo'] })).toEqual(['Dune Messiah']);
  });

  it('leaves out entries with no format in mind when a format is asked for', () => {
    expect(pick({ formats: ['4k', 'hd', 'combo'] })).toEqual(['Dune Messiah', 'Heat']);
  });

  it('searches titles and notes', () => {
    expect(pick({ query: 'messiah' })).toEqual(['Dune Messiah']);
    expect(pick({ query: 'nothing here' })).toEqual([]);
  });

  it('filters by genre', () => {
    expect(pick({ genreIds: [28] })).toEqual(['Heat']);
  });

  it('counts only the filters that narrow anything', () => {
    expect(activeWishlistFilterCount(DEFAULT_WISHLIST_FILTER)).toBe(0);
    expect(
      activeWishlistFilterCount({ ...DEFAULT_WISHLIST_FILTER, buyable: 'buyable', genreIds: [28] }),
    ).toBe(2);
  });
});

describe('sortWishlist', () => {
  const bySort = (items: WishlistItem[], direction: 'asc' | 'desc') =>
    filterAndSortWishlist(
      items,
      { ...DEFAULT_WISHLIST_FILTER, sort: 'releaseDate', direction },
      'en',
    ).map((entry) => entry.title);

  it('sinks unknown dates to the bottom in both directions', () => {
    const known = makeItem({ title: 'Known', year: 1999 });
    const unknown = makeItem({ title: 'Unknown', year: null });
    const later = makeItem({ title: 'Later', year: 2020 });
    const items = [unknown, later, known];

    expect(bySort(items, 'asc').at(-1)).toBe('Unknown');
    expect(bySort(items, 'desc').at(-1)).toBe('Unknown');
    expect(bySort(items, 'asc')[0]).toBe('Known');
    expect(bySort(items, 'desc')[0]).toBe('Later');
  });

  it('orders films released in the same year by their exact date', () => {
    const spring = makeItem({ title: 'Spring', year: 2026, releaseDate: '2026-03-04' });
    const autumn = makeItem({ title: 'Autumn', year: 2026, releaseDate: '2026-10-21' });
    const yearOnly = makeItem({ title: 'Year only', year: 2026, releaseDate: null });

    // A film with only a year leads the year it belongs to, rather than
    // dropping out of the ordering.
    expect(bySort([autumn, spring, yearOnly], 'asc')).toEqual(['Year only', 'Spring', 'Autumn']);
  });
});

describe('parseWishlistFilter', () => {
  it('round-trips through JSON', () => {
    const filter = {
      ...DEFAULT_WISHLIST_FILTER,
      query: 'dune',
      formats: ['combo' as const],
      buyable: 'upcoming' as const,
      sort: 'releaseDate' as const,
      genreIds: [878],
    };
    expect(parseWishlistFilter(JSON.parse(JSON.stringify(filter)))).toEqual(filter);
  });

  it('falls back per field', () => {
    const parsed = parseWishlistFilter({ sort: 'watchCount', buyable: 'upcoming', query: 'x' });
    // watchCount is a collection sort and means nothing here.
    expect(parsed.sort).toBe(DEFAULT_WISHLIST_FILTER.sort);
    expect(parsed.buyable).toBe('upcoming');
    expect(parsed.query).toBe('x');
  });

  it('carries an old stored "year" sort over to the date sort', () => {
    expect(parseWishlistFilter({ sort: 'year' }).sort).toBe('releaseDate');
  });

  it('survives nonsense', () => {
    expect(parseWishlistFilter(null)).toEqual(DEFAULT_WISHLIST_FILTER);
    expect(parseWishlistFilter('nope')).toEqual(DEFAULT_WISHLIST_FILTER);
  });
});
