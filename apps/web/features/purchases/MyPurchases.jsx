'use client';

import { useInterface } from '../../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Shirt, ShoppingBag } from 'lucide-react';
import CardsPerRow, { useCardColumns } from '../../app/CardsPerRow';
import { LiveListing, ProductCard } from '../../app/Results';
import resultsStyles from '../../app/Results.module.scss';
import accountStyles from '../../app/account/AccountWorkspace.module.scss';
import { formatDate, formatPrice } from '../../lib/format';
import { purchaseShoppingSearch } from './purchase-card';
import { usePurchases } from './PurchasesProvider';
import styles from './Purchases.module.scss';

export default function MyPurchases() {
  const { t } = useInterface();
  const { items, error, refresh, removePurchase, clearPurchases } = usePurchases();
  const [busy, setBusy] = useState(null);
  const [failure, setFailure] = useState('');
  const section = useRef(null);
  const heading = useRef(null);
  const clearDialog = useRef(null);
  const cardColumns = useCardColumns(section);
  const { columns } = cardColumns;

  useEffect(() => {
    if (window.location.hash === '#my-purchases') section.current?.scrollIntoView();
  }, []);

  async function remove(id) {
    setFailure('');
    setBusy(id);
    try {
      if (id === 'all') {
        await clearPurchases();
        heading.current?.focus({ preventScroll: true });
      } else {
        await removePurchase(id);
      }
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section ref={section} id="my-purchases" className={`${accountStyles.panel} ${resultsStyles.results}`}
      aria-labelledby="my-purchases-title" data-columns={columns} style={{ '--cards-per-row': columns }}>
      <div className={styles.heading}>
        <h2 id="my-purchases-title" ref={heading} tabIndex={-1}><ShoppingBag size={20} aria-hidden />{t('My Purchases')}</h2>
        {items?.length > 0 && <div className={styles.controls}>
          <CardsPerRow {...cardColumns} />
          <button type="button" className={styles.clearAll} disabled={Boolean(busy)}
            onClick={() => clearDialog.current.showModal()}>{busy === 'all' ? t('Clearing…') : t('Clear all')}</button>
        </div>}
      </div>
      <dialog ref={clearDialog} className={accountStyles.dialog}
        aria-labelledby="clear-purchases-title" aria-describedby="clear-purchases-description">
        <div className={styles.clearDialog}>
          <h3 id="clear-purchases-title">{t('Clear all purchases?')}</h3>
          <p id="clear-purchases-description">{t('This permanently removes your purchase history and updates your monthly spending total.')}</p>
          <div className={styles.formActions}>
            <button type="button" className={accountStyles.secondary} autoFocus onClick={() => clearDialog.current.close()}>{t('Cancel')}</button>
            <button type="button" className={accountStyles.primary} onClick={() => {
              clearDialog.current.close();
              void remove('all');
            }}>{t('Clear all')}</button>
          </div>
        </div>
      </dialog>
      {error && <p role="alert">{t(error)} <button type="button" className={accountStyles.secondary} onClick={refresh}>{t('Retry')}</button></p>}
      {failure && <p role="alert">{t(failure)}</p>}
      {!items ? !error && <p role="status">{t('Loading your purchases…')}</p>
        : items.length ? <ul className={`${resultsStyles.productGrid} ${styles.list}`}>
          {items.map((purchase) => <li key={purchase.id}>
            <PurchasedProduct purchase={purchase} busy={busy} remove={remove} />
          </li>)}
        </ul> : <p>{t('Use') + ' '} <strong>{t('Mark as purchased')}</strong> {' ' + t('on a product card to add it here.')}</p>}
    </section>
  );
}

function PurchasedProduct({ purchase, busy, remove }) {
  const { locale, t } = useInterface();
  const { id, title, currency, amountMinor, purchasedOn, productSnapshot } = purchase;
  const receipt = <div className={styles.receipt}>
    <p><strong>{t('Paid') + ' '} {formatPrice(amountMinor, currency, locale)}</strong>
      <time dateTime={purchasedOn}>{formatDate(purchasedOn, locale)}</time></p>
    <button type="button" className={accountStyles.secondary} disabled={Boolean(busy)}
      aria-label={t('Remove purchase of {title}', { title })} onClick={() => remove(id)}>{busy === id ? t('Removing…') : t('Remove')}</button>
  </div>;

  if (productSnapshot?.mode === 'demo') return <ProductCard result={productSnapshot.listing} purchaseReceipt={receipt} />;
  if (productSnapshot?.mode === 'live') return <LiveListing {...productSnapshot} purchaseReceipt={receipt} />;

  return <article className={styles.legacyCard} aria-label={title}>
    <span className={styles.legacyPhoto}><Shirt size={35} aria-hidden /></span>
    <div className={styles.legacyDetail}>
      <h3>{title}</h3>
      {receipt}
      <a className={accountStyles.secondary} href={purchaseShoppingSearch(title)} target="_blank" rel="noopener noreferrer">
        {t('Search on Google Shopping')}<ArrowUpRight size={16} aria-hidden />
      </a>
    </div>
  </article>;
}
