import type { Copy, Movie, Watch } from './types';

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${(counter += 1)}`;

export function makeCopy(overrides: Partial<Copy> = {}): Copy {
  return {
    id: nextId('copy'),
    format: 'hd',
    edition: null,
    notes: null,
    purchasedAt: null,
    loan: null,
    ...overrides,
  };
}

export function makeMovie(overrides: Partial<Movie> = {}): Movie {
  return {
    id: nextId('movie'),
    tmdbId: null,
    title: 'Untitled',
    titleDe: null,
    originalTitle: null,
    year: 2000,
    releaseDate: null,
    runtime: 100,
    posterPath: null,
    backdropPath: null,
    overviewEn: null,
    overviewDe: null,
    genreIds: [],
    directors: [],
    copies: [makeCopy({ format: 'hd' })],
    personalNote: null,
    addedAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    watchCount: 0,
    lastWatchedAt: null,
    ...overrides,
  };
}

export function makeWatch(overrides: Partial<Watch> & { movieId: string }): Watch {
  return {
    id: nextId('watch'),
    watchedAt: '2026-01-15T20:00:00.000Z',
    rating: null,
    note: null,
    runtimeMinutes: 100,
    createdAt: '2026-01-15T20:00:00.000Z',
    ...overrides,
  };
}

/** Deterministic RNG so "surprise me" is testable. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}
