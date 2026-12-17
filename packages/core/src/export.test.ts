import { describe, expect, it } from 'vitest';
import { EXPORT_SCHEMA, ImportError, buildExport, exportFilename, parseExport } from './export';
import { DEFAULT_SETTINGS } from './settings';
import { makeCopy, makeMovie, makeWatch } from './test-fixtures';

const NOW = new Date('2026-08-14T12:00:00.000Z');

describe('buildExport', () => {
  it('stamps the schema and version', () => {
    const result = buildExport({
      movies: [],
      watches: [],
      wishlist: [],
      appVersion: '1.0.0',
      now: NOW,
    });
    expect(result.schema).toBe(EXPORT_SCHEMA);
    expect(result.appVersion).toBe('1.0.0');
    expect(result.exportedAt).toBe('2026-08-14T12:00:00.000Z');
  });

  it('names the file by date', () => {
    expect(exportFilename(NOW)).toBe('physical-movies-2026-08-14.json');
  });
});

describe('parseExport', () => {
  const movie = makeMovie({
    title: 'Alien',
    year: 1979,
    runtime: 117,
    copies: [makeCopy({ format: 'combo', edition: 'Steelbook', locationId: 'shelf-2' })],
  });
  const watch = makeWatch({ movieId: movie.id, rating: 5 });
  const payload = buildExport({
    movies: [movie],
    watches: [watch],
    wishlist: [],
    appVersion: '1.0.0',
    now: NOW,
  });

  it('round-trips a real export', () => {
    const parsed = parseExport(JSON.stringify(payload), NOW);
    expect(parsed.skipped).toBe(0);
    expect(parsed.movies).toEqual([movie]);
    expect(parsed.watches).toEqual([watch]);
  });

  it('accepts an already-parsed object', () => {
    expect(parseExport(payload, NOW).movies).toHaveLength(1);
  });

  it('skips unreadable entries instead of failing the whole file', () => {
    const parsed = parseExport(
      { ...payload, movies: [movie, { id: 'no-title' }, null, 'nonsense'] },
      NOW,
    );
    expect(parsed.movies).toHaveLength(1);
    expect(parsed.skipped).toBe(3);
  });

  it('clamps an out-of-range rating', () => {
    const parsed = parseExport({ ...payload, watches: [{ ...watch, rating: 9 }] }, NOW);
    expect(parsed.watches[0]?.rating).toBe(5);
  });

  it('fills in defaults for a hand-written minimal file', () => {
    const parsed = parseExport(
      { schema: EXPORT_SCHEMA, movies: [{ id: 'a', title: 'Heat' }] },
      NOW,
    );
    const imported = parsed.movies[0];
    expect(imported?.copies).toEqual([]);
    expect(imported?.genreIds).toEqual([]);
    expect(imported?.watchCount).toBe(0);
    expect(imported?.addedAt).toBe('2026-08-14T12:00:00.000Z');
  });

  it('rejects anything that is not an export', () => {
    expect(() => parseExport('nope', NOW)).toThrow(ImportError);
    expect(() => parseExport('{}', NOW)).toThrow(/schema/);
    expect(() => parseExport({ schema: 'letterboxd/1' }, NOW)).toThrow(/unknown schema/);
  });

  it('refuses a schema version it does not understand', () => {
    expect(() => parseExport({ schema: 'physical-movies.export/2', movies: [] }, NOW)).toThrow(
      /newer than this app/,
    );
  });

  it('refuses an export with nothing in it', () => {
    expect(() => parseExport({ schema: EXPORT_SCHEMA, movies: [] }, NOW)).toThrow(/no entries/);
  });
});

describe('locations survive a round trip', () => {
  // An export with no entries at all is rejected, so give it one.
  const movies = [makeMovie({ copies: [makeCopy({ locationId: 'cellar' })] })];
  const settings = {
    ...DEFAULT_SETTINGS,
    locations: [{ id: 'cellar', name: 'The box in the cellar' }],
    defaultLocationId: 'cellar',
  };

  it('carries the location names out with the discs', () => {
    // A copy stores an id; without the names travelling too, an import lands
    // on a shelf where that id means nothing.
    const file = buildExport({
      movies,
      watches: [],
      wishlist: [],
      settings,
      appVersion: '1.0.0',
    });
    expect(parseExport(JSON.stringify(file)).settings?.locations).toEqual(settings.locations);
  });

  it('reports no settings for a file written before locations existed', () => {
    const file = buildExport({ movies, watches: [], wishlist: [], appVersion: '1.0.0' });
    expect(parseExport(JSON.stringify(file)).settings).toBeNull();
  });

  it('treats an empty location list as nothing to restore', () => {
    const file = buildExport({
      movies,
      watches: [],
      wishlist: [],
      settings: DEFAULT_SETTINGS,
      appVersion: '1.0.0',
    });
    expect(parseExport(JSON.stringify(file)).settings).toBeNull();
  });
});
