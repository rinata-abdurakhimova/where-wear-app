'use client';

import { useInterface } from '../../lib/interface-provider';
import Link from 'next/link';
import { Shirt } from 'lucide-react';
import PurchaseButton from '../../features/purchases/PurchaseButton';
import { useAccount } from '../../lib/account-provider';
import { formatPrice } from '../../lib/format';
import { AccountLoading, AuthForm } from '../AccountAccess';
import FavoriteButton from '../FavoriteButton';
import styles from '../account/AccountWorkspace.module.scss';

export default function FavoritesWorkspace() {
  const { locale, t } = useInterface();
  const account = useAccount();
  if (!account) return <AccountLoading />;
  if (!account.user) return <section className={styles.panel}><AuthForm /></section>;
  if (!account.items.length) return <section className={styles.panel}>
    <p>{t('Save products from your search results to revisit them here.')}</p>
    <Link href="/search">{t('Search catalog')}</Link>
  </section>;
  return (
    <div className={styles.savedGrid}>
      {account.items.map((item) => (
        <article className={styles.panel} key={item.key}>
          <div className={styles.itemPhoto}>
            {item.imageUrl ? <img src={item.imageUrl} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
              : <Shirt aria-hidden size={32} />}
          </div>
          <h2>{item.title}</h2>
          <p>{item.storeName}{item.detail && ' · ' + item.detail}</p>
          {item.priceMinor !== null && <p>{item.startingAt && t('From ')}{formatPrice(item.priceMinor, item.currency, locale)} {' ' + t('when saved')}</p>}
          <PurchaseButton snapshot={item} />
          <div className={styles.actions}>
            <a href={item.url} target="_blank" rel="noopener noreferrer">{t('View product')}</a>
            <FavoriteButton savedItem={item} />
          </div>
        </article>
      ))}
    </div>
  );
}
