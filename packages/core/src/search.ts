import { formatBucket, isFullyLoanedOut, loanedCopies } from './formats';
import { EMPTY_LOCATIONS, movieIsAtLocation, type LocationBook } from './locations';
import { genreNames } from './genres';
import { DISC_FORMATS, type CatalogueMovie, type DiscFormat, type Movie } from './types';
import type { Locale } from './i18n/index';

export const CATALOGUE_SORT_KEYS = ['title', 'releaseDate', 'runtime'] as const;
export type CatalogueSortKey = (typeof CATALOGUE_SORT_KEYS)[number];
export type SortKey = CatalogueSortKey | 'added' | 'lastWatched' | 'watchCount';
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
  /** OR-ed together. Empty means "anywhere". Resolved against the settings. */
  locationIds: string[];
  sort: SortKey;
  direction: SortDirection;
}

export type CatalogueFilter = Pick<
  CollectionFilter,
  'query' | 'formats' | 'genreIds' | 'direction'
> & {
  sort: CatalogueSortKey;
};

export const SORT_KEYS: readonly SortKey[] = [
  'title',
  'added',
  'releaseDate',
  'lastWatched',
  'watchCount',
  'runtime',
] as const;
export const SORT_DIRECTIONS: readonly SortDirection[] = ['asc', 'desc'] as const;
export const WATCH_STATES: readonly WatchState[] = ['all', 'watched', 'unwatched'] as const;
export const LOAN_STATES: readonly LoanState[] = ['all', 'loaned', 'shelf'] as const;

export const DEFAULT_CATALOGUE_FILTER: CatalogueFilter = {
  query: '',
  formats: [],
  genreIds: [],
  sort: 'title',
  direction: 'asc',
};
export const DEFAULT_FILTER: CollectionFilter = {
  ...DEFAULT_CATALOGUE_FILTER,
  watchState: 'all',
  loanState: 'all',
  locationIds: [],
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

function matchesFacets(
  movie: Movie | CatalogueMovie,
  filter: Pick<CatalogueFilter, 'genreIds' | 'formats'>,
) {
  if (filter.formats.length) {
    const bucket = formatBucket(movie);
    if (bucket === null || !filter.formats.includes(bucket)) return false;
  }
  return !filter.genreIds.length || filter.genreIds.some((id) => movie.genreIds.includes(id));
}

export function filterCatalogue(movies: CatalogueMovie[], filter: CatalogueFilter, locale: Locale) {
  const tokens = normalize(filter.query).split(' ').filter(Boolean);
  return movies.filter((movie) => {
    if (!matchesFacets(movie, filter)) return false;
    if (!tokens.length) return true;
    const target = normalize(
      [
        movie.title,
        movie.titleDe,
        movie.originalTitle,
        movie.year,
        ...movie.directors,
        ...genreNames(movie.genreIds, locale),
      ].join(' '),
    );
    return tokens.every((token) => target.includes(token));
  });
}

export function filterMovies(
  movies: Movie[],
  filter: CollectionFilter,
  locations: LocationBook = EMPTY_LOCATIONS,
): Movie[] {
  return movies.filter((movie) => {
    // Where a disc is lives on the copy, and what an unmarked copy counts as
    // lives in the settings, so this one predicate needs both.
    if (!movieIsAtLocation(movie, filter.locationIds, locations)) return false;
    if (!matchesFacets(movie, filter)) return false;
    if (filter.watchState === 'watched' && movie.watchCount === 0) return false;
    if (filter.watchState === 'unwatched' && movie.watchCount > 0) return false;
    if (filter.loanState === 'loaned' && loanedCopies(movie).length === 0) return false;
    if (filter.loanState === 'shelf' && isFullyLoanedOut(movie)) return false;
    if (!matchesQuery(movie, filter.query)) return false;
    return true;
  });
}

// Shared ordering keeps unknown dates and runtimes last in either direction.
// Equal values use the localised shelf title as a stable, public tie-breaker.
function ordered<T extends Pick<Movie, 'title' | 'titleDe'>>(
  movies: T[],
  direction: SortDirection,
  locale: Locale,
  value?: (film: T) => string | number | null,
): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const sign = direction === 'asc' ? 1 : -1;
  const byTitle = (a: T, b: T) =>
    collator.compare(
      sortableTitle(displayTitle(a, locale)),
      sortableTitle(displayTitle(b, locale)),
    );
  return [...movies].sort((a, b) => {
    if (!value) return sign * byTitle(a, b);
    const left = value(a);
    const right = value(b);
    if (left === right) return byTitle(a, b);
    if (left === null) return 1;
    if (right === null) return -1;
    return left < right ? -sign : sign;
  });
}

export function sortCatalogue<
  T extends Pick<Movie, 'title' | 'titleDe' | 'year' | 'releaseDate' | 'runtime'>,
>(movies: T[], sort: CatalogueSortKey, direction: SortDirection, locale: Locale): T[] {
  if (sort === 'releaseDate')
    return ordered(
      movies,
      direction,
      locale,
      (m) => m.releaseDate ?? (m.year ? `${m.year}-00-00` : null),
    );
  if (sort === 'runtime') return ordered(movies, direction, locale, (m) => m.runtime);
  return ordered(movies, direction, locale);
}

export function sortMovies(
  movies: Movie[],
  sort: SortKey,
  direction: SortDirection,
  locale: Locale,
): Movie[] {
  if (sort === 'added') return ordered(movies, direction, locale, (m) => m.addedAt);
  if (sort === 'lastWatched') return ordered(movies, direction, locale, (m) => m.lastWatchedAt);
  if (sort === 'watchCount') return ordered(movies, direction, locale, (m) => m.watchCount);
  return sortCatalogue(movies, sort, direction, locale);
}

export function filterAndSortMovies(
  movies: Movie[],
  filter: CollectionFilter,
  locale: Locale,
  locations: LocationBook = EMPTY_LOCATIONS,
): Movie[] {
  return sortMovies(filterMovies(movies, filter, locations), filter.sort, filter.direction, locale);
}

/**
 * Rebuild a filter from something untrusted — a stored value from an older
 * version of the app, or one that has been hand-edited.
 *
 * Every field falls back to its default independently, so one unrecognised
 * value costs that field and not the whole filter.
 */
export function parseFilter(value: unknown): CollectionFilter {
  if (typeof value !== 'object' || value === null) return DEFAULT_FILTER;
  const raw = value as Record<string, unknown>;

  const oneOf = <T extends string>(input: unknown, allowed: readonly T[], fallback: T): T =>
    typeof input === 'string' && (allowed as readonly string[]).includes(input)
      ? (input as T)
      : fallback;

  const formats = Array.isArray(raw.formats)
    ? raw.formats.filter((entry): entry is DiscFormat =>
        (DISC_FORMATS as readonly unknown[]).includes(entry),
      )
    : DEFAULT_FILTER.formats;

  const genreIds = Array.isArray(raw.genreIds)
    ? raw.genreIds.filter(
        (entry): entry is number => typeof entry === 'number' && Number.isFinite(entry),
      )
    : DEFAULT_FILTER.genreIds;

  const locationIds = Array.isArray(raw.locationIds)
    ? raw.locationIds.filter((entry): entry is string => typeof entry === 'string')
    : DEFAULT_FILTER.locationIds;

  return {
    query: typeof raw.query === 'string' ? raw.query : DEFAULT_FILTER.query,
    formats: [...new Set(formats)],
    watchState: oneOf<WatchState>(raw.watchState, WATCH_STATES, DEFAULT_FILTER.watchState),
    loanState: oneOf<LoanState>(raw.loanState, LOAN_STATES, DEFAULT_FILTER.loanState),
    genreIds: [...new Set(genreIds)],
    locationIds: [...new Set(locationIds)],
    // 'year' was the old name for this, and may still be sitting in a tab's
    // session storage.
    sort:
      raw.sort === 'year'
        ? 'releaseDate'
        : oneOf<SortKey>(raw.sort, SORT_KEYS, DEFAULT_FILTER.sort),
    direction: oneOf<SortDirection>(raw.direction, SORT_DIRECTIONS, DEFAULT_FILTER.direction),
  };
}

export function parseCatalogueFilter(value: unknown): CatalogueFilter {
  const { query, formats, genreIds, sort, direction } = parseFilter(value);
  return {
    query,
    formats,
    genreIds,
    direction,
    sort: CATALOGUE_SORT_KEYS.find((k) => k === sort) ?? 'title',
  };
}

export function activeCatalogueFilterCount(filter: Pick<CatalogueFilter, 'formats' | 'genreIds'>) {
  return Number(filter.formats.length > 0) + Number(filter.genreIds.length > 0);
}

/** How many filters are active, for the "Filters (3)" badge. */
export function activeFilterCount(filter: CollectionFilter): number {
  let count = activeCatalogueFilterCount(filter);
  if (filter.watchState !== 'all') count += 1;
  if (filter.loanState !== 'all') count += 1;
  if (filter.locationIds.length > 0) count += 1;
  return count;
}
