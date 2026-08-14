import { describe, expect, it } from 'vitest';
import { recommend, surpriseMe } from './recommendations';
import { makeCopy, makeMovie, makeWatch, seededRandom } from './test-fixtures';

const NOW = new Date('2026-08-14T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

describe('recommend', () => {
  it('puts never-played discs above every rewatch', () => {
    const never = makeMovie({ title: 'Sealed', watchCount: 0, addedAt: daysAgo(30) });
    const ancient = makeMovie({
      title: 'Old favourite',
      watchCount: 1,
      lastWatchedAt: daysAgo(900),
    });

    const result = recommend([ancient, never], [], { now: NOW });
    expect(result.map((r) => r.movie.title)).toEqual(['Sealed', 'Old favourite']);
    expect(result[0]?.reason).toBe('never-watched');
  });

  it('orders unplayed discs by how long they have sat there', () => {
    const recent = makeMovie({ title: 'Bought last week', addedAt: daysAgo(7) });
    const old = makeMovie({ title: 'Bought two years ago', addedAt: daysAgo(730) });

    const result = recommend([recent, old], [], { now: NOW });
    expect(result.map((r) => r.movie.title)).toEqual(['Bought two years ago', 'Bought last week']);
  });

  it('skips anything played recently', () => {
    const fresh = makeMovie({ watchCount: 1, lastWatchedAt: daysAgo(10) });
    expect(recommend([fresh], [], { now: NOW })).toHaveLength(0);
  });

  it('respects a custom staleness threshold', () => {
    const movie = makeMovie({ watchCount: 1, lastWatchedAt: daysAgo(45) });
    expect(recommend([movie], [], { now: NOW })).toHaveLength(0);
    expect(recommend([movie], [], { now: NOW, minDaysSinceWatch: 30 })).toHaveLength(1);
  });

  it('leaves out discs that are at a friend’s place', () => {
    const loan = { to: 'Mira', since: '2026-01-01', note: null };
    const lentOut = makeMovie({ title: 'Gone', copies: [makeCopy({ loan })] });
    const available = makeMovie({ title: 'Here' });

    const result = recommend([lentOut, available], [], { now: NOW });
    expect(result.map((r) => r.movie.title)).toEqual(['Here']);

    const withLoans = recommend([lentOut, available], [], { now: NOW, includeLoanedOut: true });
    expect(withLoans).toHaveLength(2);
  });

  it('still suggests a movie when only some copies are lent out', () => {
    const loan = { to: 'Mira', since: '2026-01-01', note: null };
    const movie = makeMovie({ copies: [makeCopy({ loan }), makeCopy({ format: '4k' })] });
    expect(recommend([movie], [], { now: NOW })).toHaveLength(1);
  });

  it('brings a favourite back sooner than a film you disliked', () => {
    const loved = makeMovie({ title: 'Loved', watchCount: 1, lastWatchedAt: daysAgo(400) });
    const meh = makeMovie({ title: 'Meh', watchCount: 1, lastWatchedAt: daysAgo(400) });

    const result = recommend(
      [meh, loved],
      [
        makeWatch({ movieId: loved.id, rating: 5, watchedAt: daysAgo(400) }),
        makeWatch({ movieId: meh.id, rating: 1, watchedAt: daysAgo(400) }),
      ],
      { now: NOW },
    );

    expect(result.map((r) => r.movie.title)).toEqual(['Loved', 'Meh']);
  });

  it('honours the limit', () => {
    const movies = Array.from({ length: 10 }, () => makeMovie());
    expect(recommend(movies, [], { now: NOW, limit: 3 })).toHaveLength(3);
  });
});

describe('surpriseMe', () => {
  it('returns null when there is nothing to suggest', () => {
    expect(surpriseMe([], seededRandom(1))).toBeNull();
  });

  it('picks from the pool and varies between calls', () => {
    const movies = Array.from({ length: 8 }, (_, index) =>
      makeMovie({ title: `Film ${index}`, addedAt: daysAgo(index * 50) }),
    );
    const recommendations = recommend(movies, [], { now: NOW });
    const random = seededRandom(42);

    const picks = new Set(
      Array.from({ length: 20 }, () => surpriseMe(recommendations, random)?.movie.title),
    );

    expect(picks.size).toBeGreaterThan(1);
    for (const pick of picks) {
      expect(recommendations.some((r) => r.movie.title === pick)).toBe(true);
    }
  });
});
