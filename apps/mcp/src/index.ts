#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  DISC_FORMATS,
  discCount,
  normalize,
  type DiscFormat,
  type Movie,
} from '@physical-movies/core';
import {
  addWishlistItem,
  allMovies,
  allWishlist,
  appendCopy,
  buildCopy,
  config,
  createMovie,
  tmdb,
} from './store';

/**
 * An MCP server for putting discs on the shelf from outside the app.
 *
 * The workflow it exists for: a photo of a receipt is read, each line is
 * matched against TMDB, and the matches are written to the collection in one
 * go — without re-typing anything into a phone.
 */

const text = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
});

const failure = (message: string) => ({
  content: [{ type: 'text' as const, text: message }],
  isError: true,
});

const FORMAT = z.enum(DISC_FORMATS as unknown as [DiscFormat, ...DiscFormat[]]);
const ISO_DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-mm-dd')
  .optional();

const server = new McpServer({ name: 'physical-movies', version: '1.0.0' });

// --- What is already on the shelf --------------------------------------------

server.registerTool(
  'list_collection',
  {
    title: 'List the collection',
    description:
      'Every movie already on the shelf, with the formats owned and how many cases. ' +
      'Call this before adding anything from a receipt so an existing title gets ' +
      'another copy rather than a duplicate entry.',
    inputSchema: {
      includeWishlist: z
        .boolean()
        .optional()
        .describe('Also return the wishlist, so a purchase can be matched against it.'),
    },
  },
  async ({ includeWishlist }) => {
    const movies = await allMovies();

    const shelf = movies
      .map((movie) => ({
        id: movie.id,
        tmdbId: movie.tmdbId,
        title: movie.title,
        titleDe: movie.titleDe,
        year: movie.year,
        formats: movie.copies.map((copy) => copy.format),
        cases: movie.copies.length,
        discs: discCount(movie),
        watchCount: movie.watchCount,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));

    const payload: Record<string, unknown> = { movieCount: shelf.length, movies: shelf };

    if (includeWishlist) {
      const wishlist = await allWishlist();
      payload.wishlist = wishlist.map((item) => ({
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        year: item.year,
        desiredFormat: item.desiredFormat,
      }));
    }

    return text(payload);
  },
);

// --- Resolving a line on a receipt to a real film ----------------------------

server.registerTool(
  'search_movies',
  {
    title: 'Search TMDB',
    description:
      'Look a title up on TMDB and get candidates with their tmdbId. Receipt lines are ' +
      'abbreviated and often localised ("STAR WARS EP4 BD"), so search the recognisable ' +
      'part and pick the match by year. Pass the tmdbId to add_purchases so the disc ' +
      'arrives with artwork, runtime and a German title.',
    inputSchema: {
      query: z.string().min(1).describe('Title to search for.'),
      year: z.number().int().optional().describe('Release year, to disambiguate.'),
      locale: z
        .enum(['en', 'de'])
        .optional()
        .describe(
          'Language for the returned titles. Defaults to German, which matches German receipts.',
        ),
    },
  },
  async ({ query, year, locale }) => {
    if (!tmdb().enabled) {
      return failure('TMDB is not configured. Set VITE_TMDB_READ_TOKEN in .env.local.');
    }

    const results = await tmdb().searchMovies(query, { locale: locale ?? 'de' });
    const filtered = year ? results.filter((r) => r.year === year || r.year === year - 1) : results;

    return text(
      (filtered.length > 0 ? filtered : results).slice(0, 8).map((result) => ({
        tmdbId: result.tmdbId,
        title: result.title,
        originalTitle: result.originalTitle,
        year: result.year,
      })),
    );
  },
);

// --- Putting the discs on the shelf ------------------------------------------

const purchaseItem = z.object({
  tmdbId: z
    .number()
    .int()
    .optional()
    .describe('From search_movies. Strongly preferred — brings artwork, runtime and genres.'),
  title: z.string().optional().describe('Only when TMDB has no entry. Ignored if tmdbId is set.'),
  year: z.number().int().optional(),
  runtime: z
    .number()
    .int()
    .optional()
    .describe('Minutes. Without it the film adds nothing to watch time.'),
  format: FORMAT.describe(
    "What is physically in the case: '4k' for a lone UHD disc, 'hd' for a lone Blu-ray, " +
      "'combo' for one case holding both. Receipts usually say 4K/UHD or BD/Blu-ray; " +
      "a combo is often printed as '4K+BD' or '2 Discs'.",
  ),
  edition: z.string().optional().describe('Steelbook, Mediabook, Director’s Cut…'),
  purchasedAt: ISO_DATE.describe('The date on the receipt.'),
  notes: z.string().optional().describe('Anything else worth keeping, e.g. the shop or the price.'),
});

server.registerTool(
  'add_purchases',
  {
    title: 'Add purchases to the collection',
    description:
      'Add one or more bought discs. A title already on the shelf gets another copy ' +
      'instead of a duplicate entry. Run with dryRun first and show the user what would ' +
      'happen before writing — receipts are read from photographs and mistakes are easy. ' +
      'A copy in the same format bought on the same date is treated as an already-imported ' +
      'receipt line and skipped.',
    inputSchema: {
      items: z.array(purchaseItem).min(1).max(50),
      dryRun: z
        .boolean()
        .optional()
        .describe('Report what would happen and write nothing. Use this first.'),
      allowDuplicatePurchase: z
        .boolean()
        .optional()
        .describe('Add the copy even if an identical purchase is already recorded.'),
    },
  },
  async ({ items, dryRun, allowDuplicatePurchase }) => {
    const existing = await allMovies();

    const byTmdbId = new Map<number, Movie>();
    for (const movie of existing) {
      if (movie.tmdbId !== null) byTmdbId.set(movie.tmdbId, movie);
    }
    const byTitleYear = new Map<string, Movie>();
    for (const movie of existing) {
      byTitleYear.set(`${normalize(movie.title)}|${movie.year ?? ''}`, movie);
      if (movie.titleDe) byTitleYear.set(`${normalize(movie.titleDe)}|${movie.year ?? ''}`, movie);
    }

    const outcomes: unknown[] = [];
    // Tracks movies created during this call so two receipt lines for the same
    // film become two copies rather than two entries.
    const createdThisRun = new Map<string, Movie>();

    for (const item of items) {
      if (item.tmdbId === undefined && !item.title?.trim()) {
        outcomes.push({ input: item, outcome: 'failed', reason: 'needs a tmdbId or a title' });
        continue;
      }

      let details = null;
      if (item.tmdbId !== undefined && tmdb().enabled) {
        try {
          details = await tmdb().getMovie(item.tmdbId);
        } catch (error) {
          outcomes.push({
            input: item,
            outcome: 'failed',
            reason: `TMDB lookup failed: ${error instanceof Error ? error.message : 'unknown'}`,
          });
          continue;
        }
      }

      const title = details?.title ?? item.title?.trim() ?? 'Untitled';
      const year = details?.year ?? item.year ?? null;

      const key = `${normalize(title)}|${year ?? ''}`;
      const match =
        (item.tmdbId !== undefined ? byTmdbId.get(item.tmdbId) : undefined) ??
        byTitleYear.get(key) ??
        createdThisRun.get(item.tmdbId !== undefined ? `t${item.tmdbId}` : key);

      const copy = buildCopy({
        format: item.format,
        edition: item.edition ?? null,
        purchasedAt: item.purchasedAt ?? null,
        notes: item.notes ?? null,
      });

      if (match) {
        const alreadyRecorded = match.copies.some(
          (existingCopy) =>
            existingCopy.format === item.format &&
            item.purchasedAt !== undefined &&
            existingCopy.purchasedAt === item.purchasedAt,
        );

        if (alreadyRecorded && !allowDuplicatePurchase) {
          outcomes.push({
            title,
            movieId: match.id,
            outcome: 'skipped',
            reason: `a ${item.format} copy bought on ${item.purchasedAt} is already recorded`,
          });
          continue;
        }

        if (!dryRun) {
          await appendCopy(match, copy);
          match.copies = [...match.copies, copy];
        }
        outcomes.push({
          title,
          movieId: match.id,
          outcome: 'copy-added',
          format: item.format,
          casesNow: match.copies.length + (dryRun ? 1 : 0),
        });
        continue;
      }

      if (dryRun) {
        outcomes.push({ title, year, outcome: 'would-create', format: item.format });
        continue;
      }

      const created = await createMovie({
        tmdbId: details?.tmdbId ?? item.tmdbId ?? null,
        title,
        titleDe: details?.titleDe ?? null,
        originalTitle: details?.originalTitle ?? null,
        year,
        releaseDate: details?.releaseDate ?? null,
        runtime: details?.runtime ?? item.runtime ?? null,
        posterPath: details?.posterPath ?? null,
        backdropPath: details?.backdropPath ?? null,
        overviewEn: details?.overviewEn ?? null,
        overviewDe: details?.overviewDe ?? null,
        genreIds: details?.genreIds ?? [],
        directors: details?.directors ?? [],
        copies: [copy],
      });

      createdThisRun.set(item.tmdbId !== undefined ? `t${item.tmdbId}` : key, created);
      if (created.tmdbId !== null) byTmdbId.set(created.tmdbId, created);
      byTitleYear.set(key, created);

      outcomes.push({
        title,
        movieId: created.id,
        outcome: 'created',
        format: item.format,
        runtime: created.runtime,
      });
    }

    return text({ dryRun: Boolean(dryRun), results: outcomes });
  },
);

// --- Wishlist ----------------------------------------------------------------

server.registerTool(
  'add_wishlist_items',
  {
    title: 'Add to the wishlist',
    description:
      'Put titles on the wishlist — for discs seen but not bought. Use add_purchases for ' +
      'anything that was actually paid for.',
    inputSchema: {
      items: z
        .array(
          z.object({
            tmdbId: z.number().int().optional(),
            title: z.string().optional(),
            year: z.number().int().optional(),
            desiredFormat: FORMAT.optional(),
            buyable: z
              .boolean()
              .optional()
              .describe('False for a film still in cinemas or not released yet. Defaults to true.'),
            note: z.string().optional(),
          }),
        )
        .min(1)
        .max(50),
    },
  },
  async ({ items }) => {
    const outcomes: unknown[] = [];

    for (const item of items) {
      let details = null;
      if (item.tmdbId !== undefined && tmdb().enabled) {
        try {
          details = await tmdb().getMovie(item.tmdbId);
        } catch {
          details = null;
        }
      }

      const title = details?.title ?? item.title?.trim();
      if (!title) {
        outcomes.push({ input: item, outcome: 'failed', reason: 'needs a tmdbId or a title' });
        continue;
      }

      const entry = await addWishlistItem({
        tmdbId: details?.tmdbId ?? item.tmdbId ?? null,
        title,
        titleDe: details?.titleDe ?? null,
        year: details?.year ?? item.year ?? null,
        releaseDate: details?.releaseDate ?? null,
        posterPath: details?.posterPath ?? null,
        runtime: details?.runtime ?? null,
        desiredFormat: item.desiredFormat ?? null,
        genreIds: details?.genreIds ?? [],
        buyable: item.buyable ?? true,
        note: item.note ?? null,
      });

      outcomes.push({ title: entry.title, id: entry.id, outcome: 'added' });
    }

    return text({ results: outcomes });
  },
);

// --- Start -------------------------------------------------------------------

async function main() {
  // Fail loudly on stderr rather than emitting anything on stdout, which
  // carries the protocol.
  const settings = config();
  console.error(
    `[physical-movies] project ${settings.projectId}, ` +
      `credentials ${settings.serviceAccountPath ?? 'application-default'}, ` +
      `TMDB ${settings.tmdbToken ? 'configured' : 'off'}`,
  );

  await server.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  console.error('[physical-movies] failed to start:', error);
  process.exit(1);
});
