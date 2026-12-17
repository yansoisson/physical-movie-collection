import type {
  AppSettings,
  Copy,
  DiscFormat,
  Movie,
  ParsedImport,
  Watch,
  WishlistItem,
} from '@physical-movies/core';
import type { ImportSummary, NewMovieInput, NewWishlistInput, WatchInput } from '../app/context';
import { api } from './api';

// Owner snapshots remain live through Firestore. Writes share one server-side
// transaction path with external clients, including imports and automatic cleanup.
export const saveSettings = (settings: AppSettings) => api('v1/settings', 'PUT', settings);
export async function createMovie(input: NewMovieInput) {
  return (await api<Movie>('v1/movies', 'POST', input)).id;
}
export const updateMovie = (id: string, patch: Partial<Movie>) =>
  api('v1/movies/' + id, 'PATCH', patch);
export const setCopies = (id: string, copies: Copy[]) => updateMovie(id, { copies });
export const deleteMovie = (id: string) => api('v1/movies/' + id, 'DELETE');

export const logWatch = (movie: Movie, input: WatchInput) =>
  api('v1/watches', 'POST', { movieId: movie.id, ...input });
export const updateWatch = (watch: Watch, patch: Partial<Watch>) =>
  api('v1/watches/' + watch.id, 'PATCH', patch);
export const deleteWatch = (watch: Watch) => api('v1/watches/' + watch.id, 'DELETE');

export const addWishlistItem = (input: NewWishlistInput) => api('v1/wishlist', 'POST', input);
export const updateWishlistItem = (id: string, patch: Partial<WishlistItem>) =>
  api('v1/wishlist/' + id, 'PATCH', patch);
export const trashWishlistItem = (id: string) =>
  updateWishlistItem(id, { deletedAt: new Date().toISOString() });
export const restoreWishlistItem = (id: string) => updateWishlistItem(id, { deletedAt: null });
export const deleteWishlistItem = (id: string) => api('v1/wishlist/' + id, 'DELETE');

export async function purgeExpiredWishlistItems(ids: string[]) {
  try {
    await api('v1/purge', 'POST', { ids: ids.slice(0, 400) });
  } catch {
    console.warn('Wishlist cleanup deferred');
  }
}

export async function moveWishlistItemToCollection(item: WishlistItem, format: DiscFormat) {
  return (await api<Movie>('v1/wishlist/' + item.id + '/buy', 'POST', { format })).id;
}

export const importCollection = (parsed: ParsedImport) =>
  api<ImportSummary>('v1/import', 'POST', parsed);
