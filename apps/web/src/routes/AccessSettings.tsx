import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { displayTitle } from '@physical-movies/core';
import { useCollection, useI18n, useToast } from '../app/context';
import { Section } from '../components/Page';
import { Button, Field, IconButton, TextInput } from '../components/ui';
import { api } from '../data/api';
import { useCopy } from '../lib/useCopy';
import styles from './settings.module.css';

type Dashboard = {
  invitations: { id: string; expires: string }[];
  apiKeys: { id: string; label: string; created: string }[];
  guests: { id: string; email: string }[];
  requests: { guestId: string; email: string; movieId: string; requestedAt: string | null }[];
};
type Resource = 'invitations' | 'apiKeys' | 'guests';

function Secret({ value }: { value: string }) {
  const { copy, copied } = useCopy();
  const { t } = useI18n();
  return (
    <div className={styles.dataRow}>
      <code className={styles.secret}>{value}</code>
      <Button onClick={() => void copy(value)}>
        {t(copied ? 'common.copied' : 'common.copy')}
      </Button>
    </div>
  );
}

export function AccessSettings() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { movieById } = useCollection();
  const [data, setData] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState<{ id: string; token: string; kind: Resource } | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    const load = () =>
      void api<Dashboard>('admin')
        .then((d) => {
          if (active) {
            setData(d);
            setFailed(false);
          }
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    load();
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener('focus', load);
    };
  }, []);
  const update = async (kind?: Resource, id?: string) => {
    if (id && !window.confirm(t(kind === 'guests' ? 'access.revokeGuest' : 'access.revokeConfirm')))
      return;
    setBusy(true);
    try {
      if (kind) {
        if (id) {
          await api('admin/' + kind + '/' + id, 'DELETE');
          if (id === created?.id) setCreated(null);
        } else {
          const answer = await api<{ id: string; token: string }>(
            'admin/' + kind,
            'POST',
            kind === 'apiKeys' ? { label } : {},
          );
          setCreated({ ...answer, kind });
          if (kind === 'apiKeys') setLabel('');
        }
      }
      setData(await api<Dashboard>('admin'));
      setFailed(false);
    } catch {
      toast.show(t('error.generic'), 'danger');
    } finally {
      setBusy(false);
    }
  };
  const remove = (kind: Resource, id: string, name: string) => (
    <IconButton
      disabled={busy}
      name="trash"
      label={t('access.revoke', { name })}
      onClick={() => void update(kind, id)}
    />
  );
  const refresh = (
    <IconButton
      name="refresh"
      label={t('access.refresh')}
      disabled={busy}
      onClick={() => void update()}
    />
  );
  const requests = data?.requests.map((r) => ({ ...r, movie: movieById.get(r.movieId) })) ?? [];
  return (
    <>
      <Section title={t('access.requests')} aside={refresh}>
        <div className={styles.group}>
          {failed ? (
            <p role="alert">{t('error.generic')}</p>
          ) : !data ? (
            <p>{t('common.loading')}</p>
          ) : requests.length === 0 ? (
            <p className={styles.hint}>{t('access.empty')}</p>
          ) : (
            requests.map(
              ({ email, movie, requestedAt }) =>
                movie && (
                  <div className={styles.dataRow} key={email + movie.id}>
                    <Link to={'/movie/' + movie.id}>
                      {displayTitle(movie, locale)} {movie.year}
                    </Link>
                    <span className={styles.hint}>
                      {email}
                      {requestedAt ? ' · ' + new Date(requestedAt).toLocaleString(locale) : ''}
                    </span>
                  </div>
                ),
            )
          )}
        </div>
      </Section>
      <Section title={t('access.guests')}>
        <div className={styles.group}>
          <p className={styles.hint}>{t('access.hint')}</p>
          <Button block disabled={busy} onClick={() => void update('invitations')}>
            {t('access.invite')}
          </Button>
          {created?.kind === 'invitations' && (
            <Secret key={created.id} value={location.origin + '/#invite=' + created.token} />
          )}
          {data?.invitations.map((link) => {
            const name = t('access.expires', {
              date: new Date(link.expires).toLocaleString(locale),
            });
            return (
              <div className={styles.account} key={link.id}>
                <span className={styles.hint}>{name}</span>
                {remove('invitations', link.id, name)}
              </div>
            );
          })}
          {data?.guests.map((g) => (
            <div className={styles.account} key={g.id}>
              <span className={styles.email}>{g.email}</span>
              {remove('guests', g.id, g.email)}
            </div>
          ))}
        </div>
      </Section>
      <Section title={t('access.api')}>
        <div className={styles.group}>
          <p className={styles.hint}>{t('access.keyHint')}</p>
          <code className={styles.secret}>{location.origin}/api/v1</code>
          <Field label={t('access.label')} htmlFor="key-label">
            <TextInput
              id="key-label"
              maxLength={64}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Button disabled={busy || !label.trim()} onClick={() => void update('apiKeys')}>
            {t('access.create')}
          </Button>
          {created?.kind === 'apiKeys' && <Secret key={created.id} value={created.token} />}
          {data?.apiKeys.map((k) => (
            <div className={styles.account} key={k.id}>
              <div className={styles.email}>
                {k.label}
                <p className={styles.hint}>{new Date(k.created).toLocaleString(locale)}</p>
              </div>
              {remove('apiKeys', k.id, k.label)}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
