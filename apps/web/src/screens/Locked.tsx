import { useAuth, useI18n } from '../app/context';
import { Button } from '../components/ui';
import { Icon } from '../components/Icon';
import styles from './auth.module.css';

export function Locked({
  status,
  invite,
  busy,
  accept,
}: {
  status: 'locked' | 'expired' | 'error';
  invite?: boolean;
  busy?: boolean;
  accept?: () => void;
}) {
  const { t } = useI18n();
  const { user, signOut } = useAuth();
  const canJoin = status === 'locked' && invite;
  return (
    <main className={styles.screen}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <span className={styles.lockIcon}>
            <Icon name={canJoin ? 'grid' : 'lock'} size={22} />
          </span>
          <h1 className={styles.heading}>{t(canJoin ? 'guest.accept' : 'auth.locked.title')}</h1>
          <p className={styles.body}>{user?.email}</p>
          <p className={styles.body}>
            {t(
              status === 'error'
                ? 'error.generic'
                : status === 'expired'
                  ? 'guest.invalid'
                  : canJoin
                    ? 'guest.privacy'
                    : 'guest.locked',
            )}
          </p>
        </div>
        {canJoin && (
          <Button variant="primary" disabled={busy} onClick={accept}>
            {t('guest.accept')}
          </Button>
        )}
        {status === 'error' && (
          <Button onClick={() => location.reload()}>{t('common.retry')}</Button>
        )}
        <Button variant="ghost" onClick={() => void signOut()}>
          {t('common.signOut')}
        </Button>
      </div>
    </main>
  );
}
