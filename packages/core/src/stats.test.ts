import { describe, expect, it } from 'vitest';
import { computeStats, watchSummary } from './stats';
import { makeCopy, makeMovie, makeWatch } from './test-fixtures';

const NOW = new Date('2026-08-14T12:00:00.000Z');

describe('computeStats', () => {
  it('counts cases and discs separately', () => {
    const movies = [
      makeMovie({ copies: [makeCopy({ format: 'combo' })] }),
      makeMovie({ copies: [makeCopy({ format: '4k' }), makeCopy({ format: 'hd' })] }),
    ];
    const stats = computeStats(movies, [], { now: NOW });

    expect(stats.movieCount).toBe(2);
    expect(stats.copyCount).toBe(3);
    // combo = 2 discs, plus one 4K and one Blu-ray
    expect(stats.discCount).toBe(4);
    expect(stats.formatCounts).toEqual({ '4k': 1, hd: 1, combo: 1 });
  });

  it('counts a combo movie as available in both formats', () => {
    const stats = computeStats([makeMovie({ copies: [makeCopy({ format: 'combo' })] })], [], {
      now: NOW,
    });
    expect(stats.formatAvailability).toEqual({ '4k': 1, hd: 1, combo: 1 });
  });

  it('credits the runtime snapshot, not the current runtime', () => {
    const movie = makeMovie({ runtime: 90, watchCount: 1 });
    const stats = computeStats(
      [movie],
      [
        makeWatch({
          movieId: movie.id,
          runtimeMinutes: 150,
          watchedAt: '2026-08-01T20:00:00.000Z',
        }),
      ],
      { now: NOW },
    );
    expect(stats.totalMinutes).toBe(150);
  });

  it('falls back to the movie runtime when a watch has no snapshot', () => {
    const movie = makeMovie({ runtime: 90, watchCount: 1 });
    const stats = computeStats(
      [movie],
      [
        makeWatch({
          movieId: movie.id,
          runtimeMinutes: null,
          watchedAt: '2026-08-01T20:00:00.000Z',
        }),
      ],
      { now: NOW },
    );
    expect(stats.totalMinutes).toBe(90);
  });

  it('reports one bucket per month including empty ones', () => {
    const movie = makeMovie({ watchCount: 1 });
    const stats = computeStats(
      [movie],
      [makeWatch({ movieId: movie.id, watchedAt: '2026-08-02T20:00:00.000Z' })],
      { now: NOW, months: 12 },
    );

    expect(stats.perMonth).toHaveLength(12);
    expect(stats.perMonth.at(-1)?.month).toBe('2026-08');
    expect(stats.perMonth.at(0)?.month).toBe('2025-09');
    expect(stats.perMonth.at(-1)?.watches).toBe(1);
    expect(stats.busiestMonth?.month).toBe('2026-08');
  });

  it('ignores watches older than the requested window in the chart but not in totals', () => {
    const movie = makeMovie({ watchCount: 2, runtime: 100 });
    const stats = computeStats(
      [movie],
      [
        makeWatch({ movieId: movie.id, watchedAt: '2019-01-02T20:00:00.000Z' }),
        makeWatch({ movieId: movie.id, watchedAt: '2026-08-02T20:00:00.000Z' }),
      ],
      { now: NOW },
    );

    expect(stats.watchCount).toBe(2);
    expect(stats.totalMinutes).toBe(200);
    expect(stats.perMonth.reduce((sum, bucket) => sum + bucket.watches, 0)).toBe(1);
  });

  it('summarises ratings', () => {
    const movie = makeMovie({ watchCount: 3 });
    const stats = computeStats(
      [movie],
      [
        makeWatch({ movieId: movie.id, rating: 5 }),
        makeWatch({ movieId: movie.id, rating: 4 }),
        makeWatch({ movieId: movie.id, rating: null }),
      ],
      { now: NOW },
    );

    expect(stats.ratedCount).toBe(2);
    expect(stats.averageRating).toBe(4.5);
    expect(stats.ratingCounts).toEqual([0, 0, 0, 1, 1]);
  });

  it('measures how much of the shelf has been played', () => {
    const stats = computeStats(
      [makeMovie({ watchCount: 1 }), makeMovie({ watchCount: 0 }), makeMovie({ watchCount: 0 })],
      [],
      { now: NOW },
    );
    expect(stats.watchedMovieCount).toBe(1);
    expect(stats.unwatchedMovieCount).toBe(2);
    expect(stats.watchedShare).toBeCloseTo(1 / 3);
  });

  it('handles an empty shelf without dividing by zero', () => {
    const stats = computeStats([], [], { now: NOW });
    expect(stats.watchedShare).toBe(0);
    expect(stats.averageRating).toBeNull();
    expect(stats.busiestMonth).toBeNull();
  });
});

describe('watchSummary', () => {
  it('takes the latest watch regardless of order', () => {
    const summary = watchSummary([
      makeWatch({ movieId: 'm', watchedAt: '2026-01-01T20:00:00.000Z' }),
      makeWatch({ movieId: 'm', watchedAt: '2026-06-01T20:00:00.000Z' }),
      makeWatch({ movieId: 'm', watchedAt: '2026-03-01T20:00:00.000Z' }),
    ]);
    expect(summary).toEqual({ watchCount: 3, lastWatchedAt: '2026-06-01T20:00:00.000Z' });
  });

  it('reports nothing for an empty log', () => {
    expect(watchSummary([])).toEqual({ watchCount: 0, lastWatchedAt: null });
  });
});
