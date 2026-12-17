import { useEffect, useState } from 'react';
import { useI18n, useToast } from '../app/context';
import { Section } from '../components/Page';
import { Sheet } from '../components/Sheet';
import { Button, Field, IconButton, Select, TextInput } from '../components/ui';
import { api, ApiError } from '../data/api';
import styles from './settings.module.css';

type Journal = {
  hasMore: boolean;
  initial: boolean;
  min: string;
  head: number;
  recent: { seq: number; at: string; count: number; source: 'owner' | 'mcp' | 'api' | 'restore' }[];
};
type Preview = {
  target: number;
  changed: number;
  examples: string[];
  counts: { movies: number; watches: number; wishlist: number; settings: number };
};

function localTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export function HistorySettings() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [journal, setJournal] = useState<Journal | null>(null);
  const [failed, setFailed] = useState(false);
  const [seq, setSeq] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Preview | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    void api<Journal>('admin/history')
      .then((d) => {
        if (active) {
          setJournal(d);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  const refresh = () => {
    setPlan(null);
    setSeq('');
    setDate('');
    setReload((i) => i + 1);
  };
  const run = async (restore: boolean) => {
    if (!journal || busy) return;
    setBusy(true);
    try {
      const payload = {
        head: journal.head,
        ...(seq === '' ? { at: new Date(date).toISOString() } : { seq: Number(seq) }),
      };
      if (restore) {
        await api('admin/restore', 'POST', payload);
        toast.show(t('history.done'));
        refresh();
      } else setPlan(await api<Preview>('admin/preview', 'POST', payload));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        refresh();
        toast.show(t('history.changed'), 'danger');
      } else
        toast.show(
          t(error instanceof ApiError && error.status === 400 ? 'history.range' : 'error.generic'),
          'danger',
        );
    } finally {
      setBusy(false);
    }
  };
  const stamp = (s: string) => new Date(s).toLocaleString(locale);
  const older = async () => {
    if (!journal || busy) return;
    setBusy(true);
    try {
      const page = await api<Journal>('admin/history/' + journal.recent.at(-1)?.seq);
      if (page.head !== journal.head) {
        refresh();
        toast.show(t('history.changed'), 'danger');
      } else setJournal({ ...page, recent: [...journal.recent, ...page.recent] });
    } catch {
      toast.show(t('error.generic'), 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section
      title={t('history.title')}
      aside={
        <IconButton name="refresh" label={t('access.refresh')} disabled={busy} onClick={refresh} />
      }
    >
      <div className={styles.group}>
        {failed ? (
          <p role="alert">{t('error.generic')}</p>
        ) : !journal ? (
          <p>{t('common.loading')}</p>
        ) : (
          <>
            <p className={styles.hint}>{t('history.hint', { date: stamp(journal.min) })}</p>
            <Field label={t('history.version')} htmlFor="version">
              <Select
                id="version"
                value={seq}
                disabled={busy}
                onChange={(e) => {
                  setSeq(e.target.value);
                  setDate('');
                }}
              >
                <option value="">{t('history.instant')}</option>
                {journal.recent.map((v) => (
                  <option key={v.seq} value={v.seq}>
                    #{v.seq} · {stamp(v.at)} · {t(`history.${v.source}`)} ({v.count})
                  </option>
                ))}
                {journal.initial && <option value="0">#0 · {t('history.start')}</option>}
              </Select>
            </Field>
            {journal.hasMore && (
              <Button disabled={busy} onClick={() => void older()}>
                {t('history.more')}
              </Button>
            )}
            {seq === '' && (
              <Field label={t('history.local')} htmlFor="instant">
                <TextInput
                  type="datetime-local"
                  step="1"
                  min={localTime(new Date(journal.min))}
                  id="instant"
                  value={date}
                  disabled={busy}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
            )}
            <Button disabled={busy || (!date && !seq)} onClick={() => void run(false)}>
              {t('history.preview')}
            </Button>
            <Sheet
              open={!!plan}
              title={t('history.preview')}
              closeLabel={t('common.close')}
              onClose={() => {
                if (!busy) setPlan(null);
              }}
              footer={
                <>
                  <Button disabled={busy} onClick={() => setPlan(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy || !plan?.changed}
                    onClick={() => void run(true)}
                  >
                    {t('history.restore')}
                  </Button>
                </>
              }
            >
              {plan && (
                <div className={styles.dataRow}>
                  <strong>
                    #{plan.target} {date ? ' · ' + stamp(date) : ''}
                  </strong>
                  <p>{t('history.counts', plan.counts)}</p>
                  <p>{plan.examples.join(' · ')}</p>
                  <p className={styles.hint}>
                    {t(plan.changed ? 'history.confirm' : 'history.identical')}
                  </p>
                </div>
              )}
            </Sheet>
          </>
        )}
      </div>
    </Section>
  );
}
