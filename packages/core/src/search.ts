import { movieHasFormat, isFullyLoanedOut, loanedCopies } from './formats';
import type { DiscFormat, Movie } from './types';
import type { Locale } from './i18n/index';

export type SortKey = 'title' | 'added' | 'year' | 'lastWatched' | 'watchCount' | 'runtime';
export type SortDirection = 'asc' | 'desc';
export type WatchState = 'all' | 'watched' | 'unwatched';
export type LoanState = 'all' | 'loaned' | 'shelf';

export interface CollectionFilter {
  query: string;
  /** OR-ed together. Empty means "any format". */
  formats: DiscFormat[];
  watchState: WatchState;
  loanState: LoanState;
  /** OR-ed together. Empty means "any genre". */
  genreIds: number[];
  sort: SortKey;
  direction: SortDirection;
}

export const DEFAULT_FILTER: CollectionFilter = {
  query: '',
  formats: [],
  watchState: 'all',
  loanState: 'all',
  genreIds: [],
  sort: 'title',
  direction: 'asc',
};

/** Leading articles a shelf owner would file under the *next* word. */
const LEADING_ARTICLES = /^(the|a|an|der|die|das|ein|eine|einen|einem|eines|l[ae]s?|el|il)\s+/i;

/**
 * Fold a string down to something comparable: lowercase, no diacritics, no
 * punctuation. "Amélie" matches "amelie", "Straße" matches "strasse".
 */
export function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Title as it would be filed on a shelf: "The Thing" sorts under T-h-i-n-g. */
export function sortableTitle(title: string): string {
  return normalize(title).replace(LEADING_ARTICLES, '');
}

/** Everything about a movie that a search query can hit. */
function haystack(movie: Movie): string {
  const parts: string[] = [movie.title];
  if (movie.titleDe) parts.push(movie.titleDe);
  if (movie.originalTitle) parts.push(movie.originalTitle);
  if (movie.year) parts.push(String(movie.year));
  parts.push(...movie.directors);
  for (const copy of movie.copies) {
    if (copy.edition) parts.push(copy.edition);
    if (copy.loan?.to) parts.push(copy.loan.to);
  }
  if (movie.personalNote) parts.push(movie.personalNote);
  return normalize(parts.join(' '));
}

/** Every whitespace-separated token in the query must appear somewhere. */
export function matchesQuery(movie: Movie, query: string): boolean {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  const target = haystack(movie);
  return tokens.every((token) => target.includes(token));
}

export function displayTitle(movie: Pick<Movie, 'title' | 'titleDe'>, locale: Locale): string {
  if (locale === 'de' && movie.titleDe) return movie.titleDe;
  return movie.title;
}

export function filterMovies(movies: Movie[], filter: CollectionFilter): Movie[] {
  return movies.filter((movie) => {
    if (filter.formats.length > 0) {
      if (!filter.formats.some((format) => movieHasFormat(movie, format))) return false;
    }
    if (filter.watchState === 'watched' && movie.watchCount === 0) return false;
    if (filter.watchState === 'unwatched' && movie.watchCount > 0) return false;
    if (filter.loanState === 'loaned' && loanedCopies(movie).length === 0) return false;
    if (filter.loanState === 'shelf' && isFullyLoanedOut(movie)) return false;
    if (filter.genreIds.length > 0) {
      if (!filter.genreIds.some((id) => movie.genreIds.includes(id))) return false;
    }
    if (!matchesQuery(movie, filter.query)) return false;
    return true;
  });
}

/**
 * Sort in place on a copy of the array.
 *
 * Nulls always sink to the bottom regardless of direction — an unwatched
 * movie is not "the oldest watch", it simply has no answer.
 */
export function sortMovies(
  movies: Movie[],
  sort: SortKey,
  direction: SortDirection,
  locale: Locale,
): Movie[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const sign = direction === 'asc' ? 1 : -1;

  const compareTitle = (a: Movie, b: Movie) =>
    collator.compare(
      sortableTitle(displayTitle(a, locale)),
      sortableTitle(displayTitle(b, locale)),
    );

  const byNullableNumber = (a: number | null, b: number | null): number | null => {
    if (a === null && b === null) return null;
    if (a === null) return 1;
    if (b === null) return -1;
    return null;
  };

  return [...movies].sort((a, b) => {
    let result = 0;
    switch (sort) {
      case 'title':
        return sign * compareTitle(a, b);
      case 'added':
        result = a.addedAt.localeCompare(b.addedAt);
        break;
      case 'year': {
        const nulls = byNullableNumber(a.year, b.year);
        if (nulls !== null) return nulls;
        result = (a.year ?? 0) - (b.year ?? 0);
        break;
      }
      case 'runtime': {
        const nulls = byNullableNumber(a.runtime, b.runtime);
        if (nulls !== null) return nulls;
        result = (a.runtime ?? 0) - (b.runtime ?? 0);
        break;
      }
      case 'watchCount':
        result = a.watchCount - b.watchCount;
        break;
      case 'lastWatched': {
        if (a.lastWatchedAt === null && b.lastWatchedAt === null) result = 0;
        else if (a.lastWatchedAt === null) return 1;
        else if (b.lastWatchedAt === null) return -1;
        else result = a.lastWatchedAt.localeCompare(b.lastWatchedAt);
        break;
      }
    }
    if (result === 0) return compareTitle(a, b);
    return sign * result;
  });
}

export function filterAndSortMovies(
  movies: Movie[],
  filter: CollectionFilter,
  locale: Locale,
): Movie[] {
  return sortMovies(filterMovies(movies, filter), filter.sort, filter.direction, locale);
}

/** How many filters are active, for the "Filters (3)" badge. */
export function activeFilterCount(filter: CollectionFilter): number {
  let count = 0;
  if (filter.formats.length > 0) count += 1;
  if (filter.watchState !== 'all') count += 1;
  if (filter.loanState !== 'all') count += 1;
  if (filter.genreIds.length > 0) count += 1;
  return count;
}
