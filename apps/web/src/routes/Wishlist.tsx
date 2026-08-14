import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { displayTitle, posterUrl, type DiscFormat, type WishlistItem } from '@physical-movies/core';
import { useCollection, useI18n, useToast } from '../app/context';
import { FormatChoice } from '../components/FormatChoice';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Page';
import { FormatBadge } from '../components/Poster';
import { Sheet } from '../components/Sheet';
import { Button, EmptyState, IconButton } from '../components/ui';
import styles from './wishlist.module.css';

export function Wishlist() {
  const { t, locale } = useI18n();
  const collection = useCollection();
  const toast = useToast();
  const navigate = useNavigate();

  const [buying, setBuying] = useState<WishlistItem | null>(null);

  const items = useMemo(
    () => [...collection.wishlist].sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    [collection.wishlist],
  );

  const remove = async (item: WishlistItem) => {
    await collection.deleteWishlistItem(item.id);
    toast.show(t('wishlist.removed'));
  };

  if (items.length === 0) {
    return (
      <div className={styles.page}>
        <PageHeader title={t('wishlist.title')} />
        <EmptyState
          icon="bookmark"
          title={t('wishlist.empty.title')}
          body={t('wishlist.empty.body')}
          action={
            <Button variant="primary" onClick={() => void navigate('/add')}>
              {t('add.title')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('wishlist.title')}
        subtitle={t('wishlist.count', { count: items.length })}
      />

      <ul className={styles.list}>
        {items.map((item) => {
          const poster = posterUrl(item.posterPath, 'w154');
          const title = displayTitle(item, locale);
          return (
            <li key={item.id} className={styles.row}>
              <span className={styles.poster}>
                {poster && <img src={poster} alt="" loading="lazy" decoding="async" />}
              </span>
              <span className={styles.text}>
                <span className={styles.title}>{title}</span>
                <span className={styles.meta}>
                  {item.year ?? '—'}
                  {item.desiredFormat && <FormatBadge format={item.desiredFormat} />}
                </span>
                {item.note && <span className={styles.note}>{item.note}</span>}
              </span>
              <span className={styles.rowActions}>
                <IconButton
                  name="check"
                  label={t('wishlist.bought')}
                  onClick={() => setBuying(item)}
                />
                <IconButton
                  name="trash"
                  label={t('wishlist.remove')}
                  onClick={() => void remove(item)}
                />
              </span>
            </li>
          );
        })}
      </ul>

      <BoughtSheet
        item={buying}
        onClose={() => setBuying(null)}
        onMoved={(movieId, title) => {
          setBuying(null);
          toast.show(t('wishlist.moved', { title }));
          void navigate(`/movie/${movieId}`);
        }}
      />
    </div>
  );
}

/** "I bought it" — the entry leaves the list and lands on the shelf. */
function BoughtSheet({
  item,
  onClose,
  onMoved,
}: {
  item: WishlistItem | null;
  onClose(): void;
  onMoved(movieId: string, title: string): void;
}) {
  const { t, locale } = useI18n();
  const collection = useCollection();
  const [format, setFormat] = useState<DiscFormat>('hd');
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!item) return;
    setBusy(true);
    try {
      const movieId = await collection.moveWishlistItemToCollection(item, format);
      onMoved(movieId, displayTitle(item, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={item !== null}
      onClose={onClose}
      title={item ? displayTitle(item, locale) : ''}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={busy} onClick={() => void confirm()}>
            <Icon name="check" size={16} />
            {busy ? t('common.saving') : t('wishlist.bought')}
          </Button>
        </>
      }
    >
      <div className={styles.boughtBody}>
        <FormatChoice value={format} onChange={setFormat} label={t('add.chooseFormat')} />
      </div>
    </Sheet>
  );
}
