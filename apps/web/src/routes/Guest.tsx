import { useEffect, useState } from 'react';
import { formatDuration, genreNames, type DiscFormat, type Movie } from '@physical-movies/core';
import { useAuth, useI18n, useToast } from '../app/context';
import { api, ApiError } from '../data/api';
import { Button, Chip, EmptyState, SearchInput } from '../components/ui';
import { Loading, PageHeader } from '../components/Page';
import { FormatBadge, PosterImage } from '../components/Poster';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Locked } from '../screens/Locked';
import wall from '../components/poster.module.css';
import styles from './guest.module.css';

type Film = Pick<
  Movie,
  | 'id'
  | 'title'
  | 'titleDe'
  | 'originalTitle'
  | 'year'
  | 'runtime'
  | 'posterPath'
  | 'directors'
  | 'genreIds'
  | 'overviewDe'
  | 'overviewEn'
> & { formats: DiscFormat[] };
type List = 'watchlist' | 'requests';
type Catalogue = { movies: Film[] } & Record<List, string[]>;
const lists = ['all', 'watchlist', 'requests'] as const;

export function Guest() {
  const { t, locale } = useI18n();
  const { signOut } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<Catalogue | null>(null);
  const [failed, setFailed] = useState<'locked' | 'error' | null>(null);
  const [tab, setTab] = useState<(typeof lists)[number]>('all');
  const [query, setQuery] = useState('');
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
  if (failed) return <Locked status={failed} />;
  if (!data) return <Loading label={t('common.loading')} />;
  const title = (m: Film) => (locale === 'de' ? m.titleDe || m.title : m.title);
  const meta = (m: Film) =>
    [m.year, m.runtime ? formatDuration(m.runtime, t) : null].filter(Boolean).join(' · ');
  const film = data.movies.find((m) => m.id === selected);
  const search = query.trim().toLowerCase();
  const choices = data.movies
    .filter(
      (m) =>
        (tab === 'all' || data[tab].includes(m.id)) &&
        [
          m.title,
          m.titleDe,
          m.originalTitle,
          m.year,
          ...m.directors,
          ...genreNames(m.genreIds, locale),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search),
    )
    .sort((a, b) => title(a).localeCompare(title(b), locale));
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
          <Button variant="ghost" onClick={() => void signOut()}>
            {t('common.signOut')}
          </Button>
        }
      />
      <div className={styles.toolbar}>
        <nav className={styles.tabs}>
          {lists.map((list) => (
            <Chip
              key={list}
              selected={tab === list}
              onClick={() => {
                setTab(list);
                setQuery('');
              }}
            >
              {t(`guest.${list}`)}
            </Chip>
          ))}
        </nav>
        <SearchInput
          value={query}
          onValueChange={setQuery}
          label={t('collection.searchLabel')}
          placeholder={t('guest.search')}
          clearLabel={t('common.clear')}
        />
      </div>
      {tab !== 'all' && (
        <p className={styles.hint}>
          {t(tab === 'requests' ? 'guest.requestHint' : 'guest.watchHint')}
        </p>
      )}
      {!choices.length ? (
        <EmptyState
          icon={search ? 'search' : tab === 'requests' ? 'handoff' : 'bookmark'}
          title={t(search ? 'collection.noResults.title' : 'guest.empty')}
          action={
            <Button
              onClick={() => {
                setTab('all');
                setQuery('');
              }}
            >
              {t('guest.browse')}
            </Button>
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
                  {m.formats[0] && (
                    <span
                      className={wall.spine}
                      data-format={m.formats.includes('combo') ? 'combo' : m.formats[0]}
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
