import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  withDefaultLocation,
  withLocation,
  withRenamedLocation,
  withoutLocation,
} from './settings';
import {
  effectiveLocationId,
  locationName,
  movieIsAtLocation,
  movieLocationIds,
} from './locations';
import type { Copy, Movie } from './types';

const book = (defaultLocationId: string | null = 'home') => ({
  locations: [
    { id: 'home', name: 'Living room' },
    { id: 'cellar', name: 'The box in the cellar' },
  ],
  defaultLocationId,
});

const copy = (overrides: Partial<Copy> = {}): Copy => ({
  id: 'c1',
  format: 'combo',
  ...overrides,
});

const movie = (copies: Copy[]): Movie =>
  ({
    id: 'm1',
    tmdbId: null,
    title: 'Heat',
    year: 1995,
    releaseDate: null,
    runtime: 170,
    posterPath: null,
    backdropPath: null,
    genreIds: [],
    directors: [],
    copies,
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    watchCount: 0,
    lastWatchedAt: null,
  }) satisfies Movie;

describe('effectiveLocationId', () => {
  it('uses the location the copy names', () => {
    expect(effectiveLocationId(copy({ locationId: 'cellar' }), book())).toBe('cellar');
  });

  it('falls back to the default for a copy that predates locations', () => {
    // The whole point of the default: nothing added before this feature
    // existed ends up nowhere.
    expect(effectiveLocationId(copy(), book())).toBe('home');
    expect(effectiveLocationId(copy({ locationId: null }), book())).toBe('home');
  });

  it('falls back to the default when the location was deleted', () => {
    expect(effectiveLocationId(copy({ locationId: 'gone' }), book())).toBe('home');
  });

  it('has nowhere to put anything when no locations exist', () => {
    expect(effectiveLocationId(copy(), { locations: [], defaultLocationId: null })).toBeNull();
  });
});

describe('movieIsAtLocation', () => {
  it('matches when any copy is there', () => {
    // The 4K is home, the Blu-ray is at your brother's: the film is still here.
    const split = movie([
      copy({ id: 'a', locationId: 'home' }),
      copy({ id: 'b', locationId: 'cellar' }),
    ]);
    expect(movieIsAtLocation(split, ['home'], book())).toBe(true);
    expect(movieIsAtLocation(split, ['cellar'], book())).toBe(true);
  });

  it('does not match a location none of the copies are at', () => {
    expect(movieIsAtLocation(movie([copy({ locationId: 'cellar' })]), ['home'], book())).toBe(
      false,
    );
  });

  it('asking for nowhere in particular matches everything', () => {
    expect(movieIsAtLocation(movie([copy()]), [], book())).toBe(true);
  });

  it('lists every location a film is split across', () => {
    const split = movie([
      copy({ id: 'a', locationId: 'home' }),
      copy({ id: 'b', locationId: 'cellar' }),
      copy({ id: 'c' }),
    ]);
    expect(movieLocationIds(split, book()).sort()).toEqual(['cellar', 'home']);
  });
});

describe('locationName', () => {
  it('reads a name back, and shrugs at an unknown id', () => {
    expect(locationName('cellar', book())).toBe('The box in the cellar');
    expect(locationName('gone', book())).toBeNull();
    expect(locationName(null, book())).toBeNull();
  });
});

describe('normalizeSettings', () => {
  it('falls back completely for a shelf that has never opened settings', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('nonsense')).toEqual(DEFAULT_SETTINGS);
  });

  it('drops unusable locations and de-duplicates ids', () => {
    const parsed = normalizeSettings({
      locations: [
        { id: 'a', name: 'Home' },
        { id: 'a', name: 'Duplicate' },
        { id: 'b', name: '   ' },
        { name: 'No id' },
        'rubbish',
      ],
    });
    expect(parsed.locations).toEqual([{ id: 'a', name: 'Home' }]);
  });

  it('promotes the first location when the default points at nothing', () => {
    const parsed = normalizeSettings({
      locations: [{ id: 'a', name: 'Home' }],
      defaultLocationId: 'deleted-long-ago',
    });
    expect(parsed.defaultLocationId).toBe('a');
  });

  it('keeps a sort it recognises and discards one it does not', () => {
    const parsed = normalizeSettings({
      collectionSort: { key: 'releaseDate', direction: 'desc' },
      wishlistSort: { key: 'lastWatched', direction: 'sideways' },
    });
    expect(parsed.collectionSort).toEqual({ key: 'releaseDate', direction: 'desc' });
    // 'lastWatched' is a collection sort and means nothing on a wishlist.
    expect(parsed.wishlistSort).toEqual(DEFAULT_SETTINGS.wishlistSort);
  });
});

describe('editing the location list', () => {
  it('makes the first location the default', () => {
    const added = withLocation(DEFAULT_SETTINGS, { id: 'a', name: 'Home' });
    expect(added.defaultLocationId).toBe('a');

    const second = withLocation(added, { id: 'b', name: 'Cellar' });
    expect(second.defaultLocationId).toBe('a');
  });

  it('hands the default on when the default itself is deleted', () => {
    const settings = { ...DEFAULT_SETTINGS, ...book('home') };
    expect(withoutLocation(settings, 'home').defaultLocationId).toBe('cellar');
    // Deleting a non-default leaves the default alone.
    expect(withoutLocation(settings, 'cellar').defaultLocationId).toBe('home');
  });

  it('leaves no default when the last location goes', () => {
    const one = withLocation(DEFAULT_SETTINGS, { id: 'a', name: 'Home' });
    expect(withoutLocation(one, 'a').defaultLocationId).toBeNull();
  });

  it('refuses to rename a location to nothing', () => {
    const settings = { ...DEFAULT_SETTINGS, ...book() };
    expect(withRenamedLocation(settings, 'home', '   ')).toEqual(settings);
    expect(withRenamedLocation(settings, 'home', ' Attic ').locations[0]?.name).toBe('Attic');
  });

  it('will not make an unknown location the default', () => {
    const settings = { ...DEFAULT_SETTINGS, ...book() };
    expect(withDefaultLocation(settings, 'nope').defaultLocationId).toBe('home');
    expect(withDefaultLocation(settings, 'cellar').defaultLocationId).toBe('cellar');
  });
});
