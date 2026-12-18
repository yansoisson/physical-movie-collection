import { useEffect, useMemo, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import {
  activeCatalogueFilterCount,
  bestFormat,
  CATALOGUE_SORT_KEYS,
  displayTitle,
  filterCatalogue,
  formatDuration,
  genreNames,
  sortCatalogue,
  type CatalogueFilter,
  type CatalogueMovie,
} from '@physical-movies/core';
import { useAuth, useI18n, useToast } from '../app/context';
import { api, ApiError } from '../data/api';
import { Button, Chip, EmptyState, SearchInput, IconButton } from '../components/ui';
import { Loading, PageHeader } from '../components/Page';
import { FormatBadge, PosterImage } from '../components/Poster';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Locked } from '../screens/Locked';
import { readGuestFilter, writeGuestFilter } from '../lib/filterStorage';
import { CollectionFilters, FormatChips } from './CollectionFilters';
import { GuestPrintList } from './PrintList';
import controls from './collection.module.css';
import wall from '../components/poster.module.css';
import styles from './guest.module.css';

type List = 'watchlist' | 'requests';
type Catalogue = { movies: CatalogueMovie[] } & Record<List, string[]>;
const lists = ['all', 'watchlist', 'requests'] as const;

export function Guest() {
  const { t, locale } = useI18n();
  const { user, signOut } = useAuth();
  const uid = user?.uid ?? '';
  const navigate = useNavigate();
  const printing = useMatch('/print');
  const toast = useToast();
  const [data, setData] = useState<Catalogue | null>(null);
  const [failed, setFailed] = useState<'locked' | 'error' | null>(null);
  const [tab, setTab] = useState<(typeof lists)[number]>('all');
  const [filter, setFilter] = useState(() => readGuestFilter(uid));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const patch = (next: Partial<CatalogueFilter>) =>
    setFilter((current) => ({ ...current, ...next }));
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = () =>
      void api<Catalogue>('guest')
        .then((next) => {
          if (active) {
            setData(next);
            setFailed(null);
          }
        })
        .catch((error) => {
          if (active)
            setFailed(error instanceof ApiError && error.status === 403 ? 'locked' : 'error');
        });
    load();
    window.addEventListener('focus', load, { signal: controller.signal });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);
  useEffect(() => {
    writeGuestFilter(uid, filter);
  }, [uid, filter]);
  const choices = useMemo(() => {
    if (!data) return [];
    const ids = tab === 'all' ? null : new Set(data[tab]);
    const list = ids ? data.movies.filter((movie) => ids.has(movie.id)) : data.movies;
    return sortCatalogue(
      filterCatalogue(list, filter, locale),
      filter.sort,
      filter.direction,
      locale,
    );
  }, [data, tab, filter, locale]);

  if (failed) return <Locked status={failed} />;
  if (!data) return <Loading label={t('common.loading')} />;
  if (printing) return <GuestPrintList movies={data.movies} selection={choices} filter={filter} />;
  const title = (m: CatalogueMovie) => displayTitle(m, locale);
  const meta = (m: CatalogueMovie) =>
    [m.year, m.runtime ? formatDuration(m.runtime, t) : null].filter(Boolean).join(' · ');
  const film = data.movies.find((m) => m.id === selected);
  const activeCount = activeCatalogueFilterCount(filter);
  const filtered = !!filter.query.trim() || activeCount > 0;
  const reset = () => patch({ query: '', formats: [], genreIds: [] });
  const toggle = async (list: List) => {
    if (!film || saving) return;
    const active = data[list].includes(film.id);
    setSaving(true);
    try {
      const updated = await api<Partial<Catalogue>>(
        'guest/' + list + '/' + film.id,
        active ? 'DELETE' : 'PUT',
      );
      setData((current) => current && { ...current, ...updated });
      toast.show(
        t(active ? 'guest.removed' : list === 'watchlist' ? 'guest.saved' : 'guest.requested'),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setFailed('locked');
      else toast.show(t('error.generic'), 'danger');
    } finally {
      setSaving(false);
    }
  };
  return (
    <main className={styles.page}>
      <PageHeader
        title={t('guest.all')}
        actions={
          <>
            <IconButton
              name="print"
              label={t('collection.print')}
              onClick={() => void navigate('/print')}
            />
            <Button variant="ghost" onClick={() => void signOut()}>
              {t('common.signOut')}
            </Button>
          </>
        }
      />
      <nav className={styles.tabs}>
        {lists.map((list) => (
          <Chip
            key={list}
            selected={tab === list}
            onClick={() => {
              setTab(list);
              patch({ query: '' });
            }}
          >
            {t(`guest.${list}`)}
          </Chip>
        ))}
      </nav>
      <div className={controls.toolbar + ' ' + styles.tools}>
        <div className={styles.searchRow}>
          <SearchInput
            value={filter.query}
            onValueChange={(query) => patch({ query })}
            label={t('collection.searchLabel')}
            placeholder={t('guest.search')}
            clearLabel={t('common.clear')}
          />
          <Button
            variant={activeCount ? 'primary' : 'secondary'}
            onClick={() => setFiltersOpen(true)}
            title={t('guest.filters')}
            aria-haspopup="dialog"
          >
            <Icon name="sliders" size={17} />
            {activeCount
              ? t('collection.filtersActive', { count: activeCount })
              : t('collection.filters')}
          </Button>
        </div>
        <div className={controls.chips}>
          <FormatChips formats={filter.formats} onChange={patch} />
        </div>
      </div>
      <div className={styles.results}>
        <span aria-live="polite">
          {t(filtered ? 'collection.results' : 'guest.films', { count: choices.length })}
        </span>
        <button
          type="button"
          className={styles.sort}
          onClick={() => setFiltersOpen(true)}
          aria-haspopup="dialog"
        >
          <Icon name="sort" size={16} />
          {t(`sort.${filter.sort}`)} ·{' '}
          {t(filter.direction === 'asc' ? 'sort.ascending' : 'sort.descending')}
        </button>
      </div>
      <CollectionFilters
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        onReset={() => patch({ formats: [], genreIds: [] })}
        movies={data.movies}
        count={choices.length}
        filter={filter}
        sortKeys={CATALOGUE_SORT_KEYS}
        onChange={patch}
        onSort={(sort) => patch({ sort })}
        onDirection={(direction) => patch({ direction })}
      />
      {tab !== 'all' && (
        <p className={styles.hint}>
          {t(tab === 'requests' ? 'guest.requestHint' : 'guest.watchHint')}
        </p>
      )}
      {!choices.length ? (
        <EmptyState
          icon={filtered ? 'search' : tab === 'requests' ? 'handoff' : 'bookmark'}
          title={t(filtered ? 'collection.noResults.title' : 'guest.empty')}
          body={filtered ? t('collection.noResults.body') : undefined}
          action={
            filtered ? (
              <Button onClick={reset}>{t('collection.clearFilters')}</Button>
            ) : (
              <Button onClick={() => setTab('all')}>{t('guest.browse')}</Button>
            )
          }
        />
      ) : (
        <ul className={wall.grid}>
          {choices.map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                className={wall.card + ' ' + styles.film}
                onClick={() => setSelected(m.id)}
              >
                <span className={wall.frame}>
                  {m.formats.length > 0 && (
                    <span
                      className={wall.spine}
                      data-format={bestFormat(m) ?? undefined}
                      aria-hidden="true"
                    />
                  )}
                  <PosterImage
                    posterPath={m.posterPath}
                    title={title(m)}
                    size={i < 6 ? 'w342' : 'w185'}
                    eager={i < 6}
                  />
                  {(data.watchlist.includes(m.id) || data.requests.includes(m.id)) && (
                    <span className={styles.flags}>
                      {data.watchlist.includes(m.id) && <Icon name="bookmark" size={16} />}
                      {data.requests.includes(m.id) && <Icon name="handoff" size={16} />}
                    </span>
                  )}
                </span>
                <span className={wall.caption}>
                  <span className={wall.title}>{title(m)}</span>
                  <span className={wall.meta}>{meta(m)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={!!film}
        title={film ? title(film) : ''}
        closeLabel={t('common.close')}
        onClose={() => setSelected(null)}
      >
        {film && (
          <div className={styles.details}>
            <div className={styles.intro}>
              <div className={wall.frame}>
                <PosterImage title={title(film)} posterPath={film.posterPath} eager />
              </div>
              <div className={styles.info}>
                <strong>{meta(film)}</strong>
                <p>{genreNames(film.genreIds, locale).join(' · ')}</p>
                <p>{film.directors.join(', ')}</p>
                <div className={styles.tabs}>
                  {film.formats.map((f) => (
                    <FormatBadge key={f} format={f} />
                  ))}
                </div>
              </div>
            </div>
            <p>
              {locale === 'de'
                ? film.overviewDe || film.overviewEn
                : film.overviewEn || film.overviewDe}
            </p>
            <Button
              block
              disabled={saving}
              aria-pressed={data.watchlist.includes(film.id)}
              onClick={() => void toggle('watchlist')}
            >
              <Icon name="bookmark" size={17} />
              {t(data.watchlist.includes(film.id) ? 'guest.unwatch' : 'guest.watch')}
            </Button>
            <Button
              block
              variant={data.requests.includes(film.id) ? 'secondary' : 'primary'}
              disabled={saving}
              aria-pressed={data.requests.includes(film.id)}
              onClick={() => void toggle('requests')}
            >
              <Icon name="handoff" size={17} />
              {t(data.requests.includes(film.id) ? 'guest.cancel' : 'guest.request')}
            </Button>
            <p className={styles.hint}>{t('guest.requestHint')}</p>
          </div>
        )}
      </Sheet>
    </main>
  );
}
