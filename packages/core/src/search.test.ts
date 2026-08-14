import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTER,
  activeFilterCount,
  filterMovies,
  matchesQuery,
  normalize,
  sortMovies,
  parseFilter,
  sortableTitle,
} from './search';
import { discCount, isFullyLoanedOut, movieHasFormat } from './formats';
import { makeCopy, makeMovie } from './test-fixtures';

describe('normalize', () => {
  it('folds diacritics and the sharp s', () => {
    expect(normalize('Amélie')).toBe('amelie');
    expect(normalize('Große Freiheit')).toBe('grosse freiheit');
    expect(normalize('WALL·E')).toBe('wall e');
  });
});

describe('sortableTitle', () => {
  it('files titles under the word a shelf owner would look for', () => {
    expect(sortableTitle('The Thing')).toBe('thing');
    expect(sortableTitle('Das Boot')).toBe('boot');
    expect(sortableTitle('A Clockwork Orange')).toBe('clockwork orange');
  });

  it('leaves a title alone when the first word is not an article', () => {
    expect(sortableTitle('Alien')).toBe('alien');
    expect(sortableTitle('Theatre of Blood')).toBe('theatre of blood');
  });
});

describe('matchesQuery', () => {
  const movie = makeMovie({
    title: 'Blade Runner 2049',
    titleDe: 'Blade Runner 2049',
    directors: ['Denis Villeneuve'],
    copies: [makeCopy({ format: 'combo', edition: 'Steelbook' })],
  });

  it('requires every token but not their order', () => {
    expect(matchesQuery(movie, 'blade 2049')).toBe(true);
    expect(matchesQuery(movie, '2049 blade')).toBe(true);
    expect(matchesQuery(movie, 'blade dune')).toBe(false);
  });

  it('searches directors and editions too', () => {
    expect(matchesQuery(movie, 'villeneuve')).toBe(true);
    expect(matchesQuery(movie, 'steelbook')).toBe(true);
  });

  it('matches everything on an empty query', () => {
    expect(matchesQuery(movie, '   ')).toBe(true);
  });
});

describe('format helpers', () => {
  it('treats a combo case as holding both discs', () => {
    const combo = makeMovie({ copies: [makeCopy({ format: 'combo' })] });
    expect(movieHasFormat(combo, '4k')).toBe(true);
    expect(movieHasFormat(combo, 'hd')).toBe(true);
    expect(movieHasFormat(combo, 'combo')).toBe(true);
    expect(discCount(combo)).toBe(2);
  });

  it('does not claim 4K for a plain Blu-ray', () => {
    const hd = makeMovie({ copies: [makeCopy({ format: 'hd' })] });
    expect(movieHasFormat(hd, '4k')).toBe(false);
    expect(discCount(hd)).toBe(1);
  });

  it('is only fully lent out when no copy is left', () => {
    const loan = { to: 'Jan', since: '2026-01-01', note: null };
    const partly = makeMovie({
      copies: [makeCopy({ format: 'hd', loan }), makeCopy({ format: '4k' })],
    });
    const fully = makeMovie({ copies: [makeCopy({ format: 'hd', loan })] });
    expect(isFullyLoanedOut(partly)).toBe(false);
    expect(isFullyLoanedOut(fully)).toBe(true);
  });
});

describe('filterMovies', () => {
  const uhd = makeMovie({ title: 'Dune', copies: [makeCopy({ format: '4k' })] });
  const blu = makeMovie({ title: 'Heat', copies: [makeCopy({ format: 'hd' })], watchCount: 3 });
  const combo = makeMovie({ title: 'Alien', copies: [makeCopy({ format: 'combo' })] });

  it('includes combo cases when filtering for 4K', () => {
    const result = filterMovies([uhd, blu, combo], { ...DEFAULT_FILTER, formats: ['4k'] });
    expect(result.map((m) => m.title).sort()).toEqual(['Alien', 'Dune']);
  });

  it('separates played from never played', () => {
    expect(
      filterMovies([uhd, blu, combo], { ...DEFAULT_FILTER, watchState: 'watched' }).map(
        (m) => m.title,
      ),
    ).toEqual(['Heat']);
    expect(
      filterMovies([uhd, blu, combo], { ...DEFAULT_FILTER, watchState: 'unwatched' })
        .map((m) => m.title)
        .sort(),
    ).toEqual(['Alien', 'Dune']);
  });

  it('counts only the filters that narrow anything', () => {
    expect(activeFilterCount(DEFAULT_FILTER)).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTER, formats: ['4k'], watchState: 'watched' })).toBe(
      2,
    );
  });
});

describe('sortMovies', () => {
  const watched = makeMovie({ title: 'Heat', lastWatchedAt: '2026-01-01T00:00:00.000Z' });
  const older = makeMovie({ title: 'Alien', lastWatchedAt: '2020-01-01T00:00:00.000Z' });
  const never = makeMovie({ title: 'Dune', lastWatchedAt: null });

  it('keeps never-played titles at the bottom in both directions', () => {
    const asc = sortMovies([watched, never, older], 'lastWatched', 'asc', 'en');
    const desc = sortMovies([watched, never, older], 'lastWatched', 'desc', 'en');
    expect(asc.at(-1)?.title).toBe('Dune');
    expect(desc.at(-1)?.title).toBe('Dune');
    expect(asc[0]?.title).toBe('Alien');
    expect(desc[0]?.title).toBe('Heat');
  });

  it('sorts titles ignoring leading articles', () => {
    const list = [makeMovie({ title: 'The Thing' }), makeMovie({ title: 'Tenet' })];
    expect(sortMovies(list, 'title', 'asc', 'en').map((m) => m.title)).toEqual([
      'Tenet',
      'The Thing',
    ]);
  });

  it('prefers the German title when sorting in German', () => {
    const list = [
      makeMovie({ title: 'Aliens', titleDe: 'Zurück aus der Zukunft' }),
      makeMovie({ title: 'Zodiac', titleDe: 'Bube, Dame, König' }),
    ];
    expect(sortMovies(list, 'title', 'asc', 'de').map((m) => m.title)).toEqual([
      'Zodiac',
      'Aliens',
    ]);
  });
});

describe('parseFilter', () => {
  it('round-trips a filter through JSON', () => {
    const filter = {
      ...DEFAULT_FILTER,
      query: 'blade',
      formats: ['4k' as const],
      watchState: 'unwatched' as const,
      sort: 'year' as const,
      direction: 'desc' as const,
      genreIds: [28, 878],
    };
    expect(parseFilter(JSON.parse(JSON.stringify(filter)))).toEqual(filter);
  });

  it('falls back to the default for anything unusable', () => {
    expect(parseFilter(null)).toEqual(DEFAULT_FILTER);
    expect(parseFilter('nonsense')).toEqual(DEFAULT_FILTER);
    expect(parseFilter({})).toEqual(DEFAULT_FILTER);
  });

  it('drops only the field it cannot read', () => {
    const parsed = parseFilter({
      query: 'heat',
      sort: 'no-such-sort',
      direction: 'desc',
      watchState: 'watched',
    });
    expect(parsed.sort).toBe(DEFAULT_FILTER.sort);
    expect(parsed.query).toBe('heat');
    expect(parsed.direction).toBe('desc');
    expect(parsed.watchState).toBe('watched');
  });

  it('discards junk inside the array fields', () => {
    const parsed = parseFilter({ formats: ['4k', 'betamax', 7], genreIds: [28, 'x', null, 28] });
    expect(parsed.formats).toEqual(['4k']);
    expect(parsed.genreIds).toEqual([28]);
  });
});
