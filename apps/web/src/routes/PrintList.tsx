import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DISC_FORMATS,
  bestFormat,
  discCount,
  displayTitle,
  effectiveLocationId,
  filterAndSortMovies,
  genreName,
  locationName,
  posterUrl,
  type Movie,
} from '@physical-movies/core';
import { useCollection, useI18n } from '../app/context';
import { Button } from '../components/ui';
import { readStoredFilter } from '../lib/filterStorage';
import { useFormatLabels } from '../lib/labels';
import styles from './print.module.css';

/** A cover stuck behind a dead connection must not block the whole page. */
const IMAGE_WAIT_MS = 15_000;

/**
 * The shelf on paper.
 *
 * Made for the half hour before people come over: print it, put it on the
 * table, and everyone can look through what there is at once instead of
 * passing a phone around.
 *
 * It reads the same stored filter as the collection screen and the same sort
 * preference, so what comes out of the printer is what was on the screen —
 * which is the only version of this that is any use.
 */
export function PrintList() {
  const { t, locale } = useI18n();
  const { movies, settings } = useCollection();
  const formatLabels = useFormatLabels();
  const navigate = useNavigate();

  // Read once: this screen is a snapshot, and a filter changing underneath a
  // half-printed page would be worse than a stale one.
  const [filter] = useState(readStoredFilter);

  const visible = useMemo(
    () => filterAndSortMovies(movies, filter, locale, settings),
    [movies, filter, locale, settings],
  );

  /**
   * Covers must be on the page before the print dialogue opens.
   *
   * A browser prints what has been laid out, and an image that has not
   * finished loading prints as a blank box — so the button waits until every
   * one of them has either arrived or given up. This is the whole reason this
   * is a screen and not a one-line `window.print()`.
   *
   * It asks the images themselves rather than counting `onLoad` calls: a
   * cached cover is already complete before React can attach a handler, and
   * counting would then wait forever for an event that has been and gone.
   */
  const [ready, setReady] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const images = [...(gridRef.current?.querySelectorAll('img') ?? [])];
    if (images.length === 0) {
      setReady(true);
      return;
    }

    let live = true;
    const settle = (image: HTMLImageElement) =>
      image.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            image.addEventListener('load', () => resolve(), { once: true });
            image.addEventListener('error', () => resolve(), { once: true });
          });

    // One cover stuck behind a dead connection should not hold the page
    // hostage; print what arrived.
    const cap = new Promise<void>((resolve) => setTimeout(resolve, IMAGE_WAIT_MS));

    void Promise.race([Promise.all(images.map(settle)), cap]).then(() => {
      if (live) setReady(true);
    });

    return () => {
      live = false;
    };
  }, [visible]);

  const totalDiscs = visible.reduce((sum, movie) => sum + discCount(movie), 0);

  const summary = useMemo(() => {
    const parts: string[] = [];
    if (filter.query) parts.push(`“${filter.query}”`);
    for (const format of DISC_FORMATS) {
      if (filter.formats.includes(format)) parts.push(formatLabels.long(format));
    }
    if (filter.watchState !== 'all') {
      parts.push(filter.watchState === 'watched' ? t('filter.watched') : t('filter.unwatched'));
    }
    if (filter.loanState !== 'all') {
      parts.push(filter.loanState === 'loaned' ? t('filter.loaned') : t('filter.onShelf'));
    }
    for (const id of filter.genreIds) {
      const name = genreName(id, locale);
      if (name) parts.push(name);
    }
    for (const id of filter.locationIds) {
      const name = locationName(id, settings);
      if (name) parts.push(name);
    }
    return parts.join(' · ');
  }, [filter, formatLabels, t, locale, settings]);

  return (
    <div className={styles.page}>
      <div className={styles.controls}>
        <Button onClick={() => void navigate('/')}>{t('print.back')}</Button>
        <span className={styles.status}>{ready ? t('print.hint') : t('print.preparing')}</span>
        <Button variant="primary" disabled={!ready} onClick={() => window.print()}>
          {t('print.action')}
        </Button>
      </div>

      <header className={styles.header}>
        <h1 className={styles.title}>{t('print.title')}</h1>
        <p className={styles.meta}>
          {t('print.subtitle', { count: visible.length, discs: totalDiscs })}
        </p>
        {summary && <p className={styles.meta}>{t('print.filtered', { summary })}</p>}
      </header>

      {visible.length === 0 ? (
        <p className={styles.meta}>{t('print.empty')}</p>
      ) : (
        <ul className={styles.grid} ref={gridRef}>
          {visible.map((movie) => (
            <PrintCard
              key={movie.id}
              movie={movie}
              locale={locale}
              where={locationName(
                movie.copies[0] ? effectiveLocationId(movie.copies[0], settings) : null,
                settings,
              )}
              formatLabel={(() => {
                const format = bestFormat(movie);
                return format ? formatLabels.short(format) : null;
              })()}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function PrintCard({
  movie,
  locale,
  where,
  formatLabel,
}: {
  movie: Movie;
  locale: 'en' | 'de';
  where: string | null;
  formatLabel: string | null;
}) {
  const poster = posterUrl(movie.posterPath, 'w342');
  const format = bestFormat(movie);

  return (
    <li className={styles.card}>
      <div className={styles.art}>
        <span className={styles.spine} data-format={format ?? undefined} aria-hidden="true" />
        {poster ? (
          <img
            src={poster}
            alt=""
            /* Never lazy: an image that has not loaded prints as a blank box. */
            loading="eager"
            decoding="sync"
          />
        ) : (
          <span className={styles.noArt}>{displayTitle(movie, locale)}</span>
        )}
      </div>
      <p className={styles.cardTitle}>{displayTitle(movie, locale)}</p>
      <p className={styles.cardMeta}>
        {[movie.year, formatLabel, where].filter(Boolean).join(' · ')}
      </p>
    </li>
  );
}
