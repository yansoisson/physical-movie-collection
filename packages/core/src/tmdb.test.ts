import { describe, expect, it } from 'vitest';
import { createTmdbClient, hasTheatricalRelease } from './tmdb';

describe('hasTheatricalRelease', () => {
  const withTypes = (...types: number[]) => ({
    results: [{ iso_3166_1: 'US', release_dates: types.map((type) => ({ type })) }],
  });

  it('accepts a wide cinema release', () => {
    expect(hasTheatricalRelease(withTypes(3, 4, 5))).toBe(true);
  });

  it('accepts a limited cinema release', () => {
    // How most arthouse films go out, and they get discs like anything else.
    expect(hasTheatricalRelease(withTypes(2, 4))).toBe(true);
  });

  it('rejects a film that only ever went to a streaming service', () => {
    // Digital, and nothing before it.
    expect(hasTheatricalRelease(withTypes(4))).toBe(false);
    expect(hasTheatricalRelease(withTypes(1, 4, 6))).toBe(false);
  });

  it('counts a cinema release in any country', () => {
    expect(
      hasTheatricalRelease({
        results: [
          { iso_3166_1: 'US', release_dates: [{ type: 4 }] },
          { iso_3166_1: 'DE', release_dates: [{ type: 3 }] },
        ],
      }),
    ).toBe(true);
  });

  it('says no when there is nothing to go on', () => {
    expect(hasTheatricalRelease({})).toBe(false);
    expect(hasTheatricalRelease({ results: [] })).toBe(false);
    expect(hasTheatricalRelease({ results: [{ iso_3166_1: 'US', release_dates: [] }] })).toBe(
      false,
    );
  });
});

describe('trendingCinemaMovies', () => {
  const trending = {
    results: [
      { id: 1, title: 'Cinema Film', release_date: '2026-03-01', poster_path: '/a.jpg' },
      { id: 2, title: 'Streaming Only', release_date: '2026-04-01', poster_path: '/b.jpg' },
      { id: 3, title: 'Limited Run', release_date: '2026-05-01', poster_path: '/c.jpg' },
      { id: 4, title: 'Unreadable', release_date: '2026-06-01', poster_path: '/d.jpg' },
    ],
  };

  const releases: Record<string, unknown> = {
    '1': { results: [{ iso_3166_1: 'US', release_dates: [{ type: 3 }] }] },
    '2': { results: [{ iso_3166_1: 'US', release_dates: [{ type: 4 }] }] },
    '3': { results: [{ iso_3166_1: 'DE', release_dates: [{ type: 2 }] }] },
  };

  const fetchImpl = (async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/trending/movie/week')) {
      return new Response(JSON.stringify(trending), { status: 200 });
    }
    const id = /\/movie\/(\d+)\/release_dates/.exec(url.pathname)?.[1] ?? '';
    const body = releases[id];
    // Film 4 has no record: TMDB answers 404.
    return body
      ? new Response(JSON.stringify(body), { status: 200 })
      : new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;

  const client = createTmdbClient({ readToken: 'test-token', fetchImpl });

  it('keeps what played in a cinema and drops the rest', async () => {
    const found = await client.trendingCinemaMovies();
    expect(found.map((entry) => entry.title)).toEqual(['Cinema Film', 'Limited Run']);
  });

  it('leaves out a film whose release record cannot be read', async () => {
    const found = await client.trendingCinemaMovies();
    // Better a suggestion missing than one that turns out to be a series or a
    // streaming exclusive.
    expect(found.map((entry) => entry.tmdbId)).not.toContain(4);
  });

  it('honours the limit', async () => {
    expect(await client.trendingCinemaMovies({ limit: 1 })).toHaveLength(1);
  });
});
