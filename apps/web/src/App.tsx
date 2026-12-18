import { useState, useEffect } from 'react';
import { api } from './data/api';
import { Guest } from './routes/Guest';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './app/AuthProvider';
import { CollectionProvider } from './app/CollectionProvider';
import { I18nProvider } from './app/I18nProvider';
import { ThemeProvider } from './app/ThemeProvider';
import { TmdbProvider } from './app/TmdbProvider';
import { ToastProvider } from './app/ToastProvider';
import { useAuth, useCollection, useI18n } from './app/context';
import { AppShell } from './components/AppShell';
import { Loading } from './components/Page';
import { isFirebaseConfigured } from './firebase';
import { ConfigError } from './screens/ConfigError';
import { Locked } from './screens/Locked';
import { SignIn } from './screens/SignIn';
import { AddMovie } from './routes/AddMovie';
import { Collection } from './routes/Collection';
import { Insights } from './routes/Insights';
import { MovieDetail } from './routes/MovieDetail';
import { PrintList } from './routes/PrintList';
import { Settings } from './routes/Settings';
import { Wishlist } from './routes/Wishlist';

function Gate() {
  const { t } = useI18n();
  const { status, user } = useAuth();
  const { hash } = useLocation();
  const invite = new URLSearchParams(hash.slice(1)).get('invite') ?? '';
  if (status === 'loading') return <Loading label={t('common.loading')} />;
  if (!user) return <SignIn invited={!!invite} />;
  // Don't carry an owner's notifications into a different signed-in account.
  return (
    <ToastProvider key={user.uid}>
      <Access key={invite} invite={invite} />
    </ToastProvider>
  );
}

type Session = { role: 'guest' | 'locked' | 'expired' | 'error' } | { role: 'owner'; tmdb: string };

function Access({ invite }: { invite: string }) {
  const { t } = useI18n();

  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void api<Session>('session', 'POST', {})
      .then((s) => {
        if (active) setSession(s);
      })
      .catch(() => {
        if (active) setSession({ role: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);
  const accept = async () => {
    setBusy(true);
    try {
      const answer = await api<Session>('session', 'POST', { invite });
      setSession(answer);
    } catch {
      setSession({ role: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (!session) return <Loading label={t('auth.loading')} />;
  if (invite && (session.role === 'guest' || session.role === 'owner'))
    return <Navigate to="/" replace />;
  if (session.role === 'guest') return <Guest />;
  if (session.role !== 'owner')
    return <Locked status={session.role} invite={!!invite} busy={busy} accept={accept} />;
  return (
    <TmdbProvider token={session.tmdb}>
      <CollectionProvider>
        <AllowlistGate />
      </CollectionProvider>
    </TmdbProvider>
  );
}

function AllowlistGate() {
  const { t } = useI18n();
  const { status } = useCollection();

  if (status === 'denied' || status === 'error') return <Locked status="error" />;
  if (status === 'loading') return <Loading label={t('auth.loading')} />;

  return (
    <Routes>
      {/* Outside the shell: a printed page should carry no navigation. */}
      <Route path="print" element={<PrintList />} />
      <Route element={<AppShell />}>
        <Route index element={<Collection />} />
        <Route path="movie/:movieId" element={<MovieDetail />} />
        <Route path="add" element={<AddMovie />} />
        <Route path="insights" element={<Insights />} />
        <Route path="wishlist" element={<Wishlist />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        {isFirebaseConfigured ? (
          <BrowserRouter>
            <AuthProvider>
              <Gate />
            </AuthProvider>
          </BrowserRouter>
        ) : (
          <ConfigError />
        )}
      </I18nProvider>
    </ThemeProvider>
  );
}
