import { useMemo, type ReactNode } from 'react';
import {
  DISC_FORMATS,
  GENRES,
  genreName,
  type CollectionFilter,
  type SortKey,
  type SortDirection,
  type DiscFormat,
} from '@physical-movies/core';
import { useI18n } from '../app/context';
import { Sheet } from '../components/Sheet';
import { Button, Chip, Segmented } from '../components/ui';
import { useFormatLabels } from '../lib/labels';
import styles from './collection.module.css';

type Facets = Pick<CollectionFilter, 'formats' | 'genreIds'>;
type UpdateFacets = (filter: Partial<Facets>) => void;

function toggle<T>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function FormatChips({
  formats,
  onChange,
}: {
  formats: DiscFormat[];
  onChange: UpdateFacets;
}) {
  const labels = useFormatLabels();
  return (
    <>
      {DISC_FORMATS.map((format) => (
        <Chip
          key={format}
          selected={formats.includes(format)}
          onClick={() => onChange({ formats: toggle(formats, format) })}
        >
          {labels.long(format)}
        </Chip>
      ))}
    </>
  );
}

// Each caller supplies its own allowed sort keys. Owner-only fields stay
// in Collection and are inserted between formats and genres.
export function CollectionFilters<K extends SortKey>({
  open,
  onClose,
  onReset,
  movies,
  count,
  filter,
  sortKeys,
  onChange,
  onSort,
  onDirection,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onReset: () => void;
  movies: readonly { genreIds: number[] }[];
  count: number;
  filter: Facets & { sort: K; direction: SortDirection };
  sortKeys: readonly K[];
  onChange: UpdateFacets;
  onSort: (key: K) => void;
  onDirection: (direction: SortDirection) => void;
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const availableGenres = useMemo(() => {
    const ids = new Set(movies.flatMap((movie) => movie.genreIds));
    return [...ids]
      .filter((id) => id in GENRES)
      .sort((a, b) =>
        (genreName(a, locale) ?? '').localeCompare(genreName(b, locale) ?? '', locale),
      );
  }, [movies, locale]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('filter.title')}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onReset}>{t('common.reset')}</Button>
          <Button variant="primary" onClick={onClose}>
            {t('collection.results', { count })}
          </Button>
        </>
      }
    >
      <div className={styles.filterGroup}>
        <span className={`eyebrow ${styles.filterGroupTitle}`}>{t('filter.format')}</span>
        <div className={styles.filterOptions}>
          <FormatChips formats={filter.formats} onChange={onChange} />
        </div>
      </div>
      {children}
      {availableGenres.length > 0 && (
        <div className={styles.filterGroup}>
          <span className={`eyebrow ${styles.filterGroupTitle}`}>{t('filter.genres')}</span>
          <div className={styles.filterOptions}>
            {availableGenres.map((id) => (
              <Chip
                key={id}
                selected={filter.genreIds.includes(id)}
                onClick={() => onChange({ genreIds: toggle(filter.genreIds, id) })}
              >
                {genreName(id, locale)}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className={styles.filterGroup}>
        <span className={`eyebrow ${styles.filterGroupTitle}`}>{t('collection.sort')}</span>
        <div className={styles.sortRow}>
          <div className={styles.filterOptions}>
            {sortKeys.map((key) => (
              <Chip key={key} selected={filter.sort === key} onClick={() => onSort(key)}>
                {t(`sort.${key}`)}
              </Chip>
            ))}
          </div>
          <Segmented<SortDirection>
            label={t('collection.sort')}
            value={filter.direction}
            onChange={onDirection}
            options={[
              { value: 'asc', label: t('sort.ascending') },
              { value: 'desc', label: t('sort.descending') },
            ]}
          />
        </div>
      </div>
    </Sheet>
  );
}
