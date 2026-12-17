import { readFileSync } from 'node:fs';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  createId,
  createTmdbClient,
  pruneUndefined,
  type Copy,
  type DiscFormat,
  type Movie,
  type TmdbClient,
  type Watch,
  type WishlistItem,
} from '@physical-movies/core';
import { versioned } from '../../../functions/history.mjs';
import { readConfig, type Config } from './config';

/**
 * Firestore access for the MCP server.
 *
 * This runs with admin credentials, which bypass firestore.rules entirely —
 * the allowlist does not apply here. That is the point (there is no browser to
 * sign in with) and also the reason the key is treated like a password.
 */

let firestore: Firestore | null = null;
let tmdbClient: TmdbClient | null = null;
let cached: Config | null = null;

export function config(): Config {
  cached ??= readConfig();
  return cached;
}

export function db(): Firestore {
  if (firestore) return firestore;

  const { projectId, serviceAccountPath } = config();

  if (getApps().length === 0) {
    if (process.env.FIRESTORE_EMULATOR_HOST) {
      // The emulator ignores credentials entirely. Requiring a service account
      // just to try the server out against it would be a pointless hurdle.
      initializeApp({ projectId });
    } else if (serviceAccountPath) {
      const raw = readFileSync(serviceAccountPath, 'utf8');
      initializeApp({ credential: cert(JSON.parse(raw) as object), projectId });
    } else {
      // Falls back to gcloud application-default credentials.
      initializeApp({ credential: applicationDefault(), projectId });
    }
  }

  firestore = getFirestore();
  return firestore;
}

export function tmdb(): TmdbClient {
  tmdbClient ??= createTmdbClient({ readToken: config().tmdbToken });
  return tmdbClient;
}

// --- Reads -------------------------------------------------------------------

export async function allMovies(): Promise<Movie[]> {
  const snapshot = await db().collection('movies').get();
  return snapshot.docs.map((doc) => doc.data() as Movie);
}

export async function allWishlist(): Promise<WishlistItem[]> {
  const snapshot = await db().collection('wishlist').get();
  return snapshot.docs.map((doc) => doc.data() as WishlistItem);
}

export async function allWatches(): Promise<Watch[]> {
  const snapshot = await db().collection('watches').get();
  return snapshot.docs.map((doc) => doc.data() as Watch);
}

// --- Writes ------------------------------------------------------------------

export interface NewCopy {
  format: DiscFormat;
  edition?: string | null;
  purchasedAt?: string | null;
  notes?: string | null;
}

export function buildCopy(input: NewCopy): Copy {
  return {
    id: createId(),
    format: input.format,
    edition: input.edition?.trim() || null,
    notes: input.notes?.trim() || null,
    purchasedAt: input.purchasedAt || null,
    loan: null,
  };
}

export interface NewMovie {
  tmdbId: number | null;
  title: string;
  titleDe?: string | null;
  originalTitle?: string | null;
  year: number | null;
  releaseDate?: string | null;
  runtime: number | null;
  posterPath?: string | null;
  backdropPath?: string | null;
  overviewEn?: string | null;
  overviewDe?: string | null;
  genreIds?: number[];
  directors?: string[];
  copies: Copy[];
}

export async function createMovie(input: NewMovie): Promise<Movie> {
  const ref = db().collection('movies').doc();
  const stamp = new Date().toISOString();

  const movie: Movie = {
    id: ref.id,
    tmdbId: input.tmdbId,
    title: input.title,
    titleDe: input.titleDe ?? null,
    originalTitle: input.originalTitle ?? null,
    year: input.year,
    releaseDate: input.releaseDate ?? null,
    runtime: input.runtime,
    posterPath: input.posterPath ?? null,
    backdropPath: input.backdropPath ?? null,
    overviewEn: input.overviewEn ?? null,
    overviewDe: input.overviewDe ?? null,
    genreIds: input.genreIds ?? [],
    directors: input.directors ?? [],
    copies: input.copies,
    personalNote: null,
    addedAt: stamp,
    updatedAt: stamp,
    watchCount: 0,
    lastWatchedAt: null,
  };

  await versioned(db(), FieldValue.serverTimestamp, 'mcp', async (_tx, changes) => {
    changes.set(ref.path, pruneUndefined(movie));
  });
  return movie;
}

export async function appendCopy(movie: Movie, copy: Copy): Promise<void> {
  const ref = db().collection('movies').doc(movie.id);
  await versioned(db(), FieldValue.serverTimestamp, 'mcp', async (tx, changes) => {
    const current = (await tx.get(ref)).data() as Movie | undefined;
    if (!current) throw new Error('Movie no longer exists.');
    changes.set(ref.path, {
      ...current,
      copies: pruneUndefined([...current.copies, copy]),
      updatedAt: new Date().toISOString(),
    });
  });
}

export type NewWishlistItem = Omit<
  WishlistItem,
  'id' | 'addedAt' | 'genreIds' | 'buyable' | 'deletedAt'
> &
  Partial<Pick<WishlistItem, 'genreIds' | 'buyable'>>;

export async function addWishlistItem(item: NewWishlistItem): Promise<WishlistItem> {
  const ref = db().collection('wishlist').doc();
  const entry: WishlistItem = {
    ...item,
    genreIds: item.genreIds ?? [],
    buyable: item.buyable ?? true,
    deletedAt: null,
    id: ref.id,
    addedAt: new Date().toISOString(),
  };
  await versioned(db(), FieldValue.serverTimestamp, 'mcp', async (_tx, changes) => {
    changes.set(ref.path, pruneUndefined(entry));
  });
  return entry;
}
