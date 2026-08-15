import { useRef, useState } from 'react';
import {
  ImportError,
  buildExport,
  exportFilename,
  parseExport,
  type LocalePreference,
} from '@physical-movies/core';
import {
  useAuth,
  useCollection,
  useI18n,
  useTheme,
  useToast,
  type ThemePreference,
} from '../app/context';
import { Icon } from '../components/Icon';
import { PageHeader, Section } from '../components/Page';
import { Button, Segmented } from '../components/ui';
import { downloadText } from '../lib/download';
import { useScrollToTop } from '../lib/useScrollRestoration';
import styles from './settings.module.css';

export function Settings() {
  useScrollToTop();
  const { t, locale, preference: languagePreference, setPreference: setLanguage } = useI18n();
  const { preference: themePreference, setPreference: setTheme } = useTheme();
  const { user, signOut } = useAuth();
  const collection = useCollection();
  const toast = useToast();

  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ message: string; failed: boolean } | null>(null);

  const exportCollection = () => {
    const payload = buildExport({
      movies: collection.movies,
      watches: collection.watches,
      wishlist: collection.wishlist,
      appVersion: __APP_VERSION__,
    });
    downloadText(exportFilename(), JSON.stringify(payload, null, 2));
    toast.show(t('settings.exported'));
  };

  const importFile = async (file: File) => {
    setImporting(true);
    setResult(null);
    try {
      const parsed = parseExport(await file.text());
      const summary = await collection.importCollection(parsed);
      setResult({
        message: t('settings.imported', {
          movies: summary.movies,
          watches: summary.watches,
          wishlist: summary.wishlist,
        }),
        failed: false,
      });
    } catch (error) {
      const reason = error instanceof ImportError ? error.message : t('error.generic');
      setResult({ message: t('settings.importFailed', { reason }), failed: true });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader title={t('settings.title')} />

      <Section title={t('settings.appearance')}>
        <div className={styles.group}>
          <div className={styles.control}>
            <span className="eyebrow">{t('settings.theme')}</span>
            <Segmented<ThemePreference>
              label={t('settings.theme')}
              value={themePreference}
              onChange={setTheme}
              options={[
                { value: 'system', label: t('settings.theme.system') },
                { value: 'light', label: t('settings.theme.light') },
                { value: 'dark', label: t('settings.theme.dark') },
              ]}
            />
          </div>

          <div className={styles.control}>
            <span className="eyebrow">{t('settings.language')}</span>
            <Segmented<LocalePreference>
              label={t('settings.language')}
              value={languagePreference}
              onChange={setLanguage}
              options={[
                { value: 'system', label: t('settings.language.system') },
                { value: 'en', label: t('settings.language.en') },
                { value: 'de', label: t('settings.language.de') },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title={t('settings.data')}>
        <div className={styles.group}>
          <div className={styles.dataRow}>
            <Button block onClick={exportCollection}>
              <Icon name="download" size={16} />
              {t('settings.export')}
            </Button>
            <p className={styles.hint}>{t('settings.exportHint')}</p>
          </div>

          <div className={styles.dataRow}>
            <Button block disabled={importing} onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} />
              {importing ? t('settings.importing') : t('settings.import')}
            </Button>
            <p className={styles.hint}>{t('settings.importHint')}</p>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className={styles.fileInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
              }}
            />
            {result && (
              <p className={`${styles.result} ${result.failed ? styles.resultError : ''}`}>
                {result.message}
              </p>
            )}
          </div>
        </div>
      </Section>

      <Section title={t('settings.account')}>
        <div className={styles.group}>
          <div className={styles.account}>
            <span className={styles.email}>
              {t('settings.signedInAs', { email: user?.email ?? '—' })}
            </span>
            <Button onClick={() => void signOut()}>{t('common.signOut')}</Button>
          </div>
        </div>
      </Section>

      <Section title={t('settings.about')}>
        <div className={styles.group}>
          <div className={styles.about}>
            <div className={styles.aboutRow}>
              <span>{t('settings.version')}</span>
              <span className={styles.aboutValue}>{__APP_VERSION__}</span>
            </div>
            <div className={styles.aboutRow}>
              <span>{t('settings.language')}</span>
              <span className={styles.aboutValue}>{locale === 'de' ? 'Deutsch' : 'English'}</span>
            </div>
          </div>
          <p className={styles.credit}>{t('settings.tmdbCredit')}</p>
        </div>
      </Section>
    </div>
  );
}
