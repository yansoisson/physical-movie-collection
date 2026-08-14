import { DISCS_PER_FORMAT, type Copy, type DiscFormat, type Movie } from './types';

/**
 * Does this movie exist on the shelf in the given format?
 *
 * A combo pack contains both discs, so it satisfies a `4k` filter *and* an
 * `hd` filter. Filtering for `combo` means "I own a combo case".
 */
export function movieHasFormat(movie: Movie, format: DiscFormat): boolean {
  return movie.copies.some((copy) => copyHasFormat(copy, format));
}

export function copyHasFormat(copy: Copy, format: DiscFormat): boolean {
  if (copy.format === format) return true;
  return copy.format === 'combo' && (format === '4k' || format === 'hd');
}

/** The best format on the shelf, used for the spine colour of a poster tile. */
export function bestFormat(movie: Movie): DiscFormat | null {
  if (movie.copies.some((c) => c.format === 'combo')) return 'combo';
  if (movie.copies.some((c) => c.format === '4k')) return '4k';
  if (movie.copies.some((c) => c.format === 'hd')) return 'hd';
  return null;
}

/** Physical disc count, counting a combo case as two. */
export function discCount(movie: Movie): number {
  return movie.copies.reduce((total, copy) => total + DISCS_PER_FORMAT[copy.format], 0);
}

export function isLoanedOut(copy: Copy): boolean {
  return Boolean(copy.loan);
}

/** True when every copy is currently lent out — nothing to put in the player. */
export function isFullyLoanedOut(movie: Movie): boolean {
  return movie.copies.length > 0 && movie.copies.every(isLoanedOut);
}

export function loanedCopies(movie: Movie): Copy[] {
  return movie.copies.filter(isLoanedOut);
}
