'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Shirt, ShoppingBag } from 'lucide-react';
import { LiveListing, ProductCard } from '../../app/Results';
import accountStyles from '../../app/account/AccountWorkspace.module.scss';
import { formatDate, formatPrice } from '../../lib/format';
import { purchaseShoppingSearch } from './purchase-card';
import { usePurchases } from './PurchasesProvider';
import styles from './Purchases.module.scss';

export default function MyPurchases() {
  const { items, error, refresh, removePurchase } = usePurchases();
  const [busy, setBusy] = useState(null);
  const [failure, setFailure] = useState('');
  const section = useRef(null);

  useEffect(() => {
    if (window.location.hash === '#my-purchases') section.current?.scrollIntoView();
  }, []);

  async function remove(id) {
    setFailure('');
    setBusy(id);
    try {
      await removePurchase(id);
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section ref={section} id="my-purchases" className={accountStyles.panel} aria-labelledby="my-purchases-title">
      <h2 id="my-purchases-title"><ShoppingBag size={20} aria-hidden />My Purchases</h2>
      {error && <p role="alert">{error} <button type="button" className={accountStyles.secondary} onClick={refresh}>Retry</button></p>}
      {failure && <p role="alert">{failure}</p>}
      {!items ? !error && <p role="status">Loading your purchases…</p>
        : items.length ? <ul className={styles.list}>
          {items.map((purchase) => <li key={purchase.id}>
            <PurchasedProduct purchase={purchase} busy={busy} remove={remove} />
          </li>)}
        </ul> : <p>Use <strong>Mark as purchased</strong> on a product card to add it here.</p>}
    </section>
  );
}

function PurchasedProduct({ purchase, busy, remove }) {
  const { id, title, currency, amountMinor, purchasedOn, productSnapshot } = purchase;
  const receipt = <div className={styles.receipt}>
    <p><strong>Paid {formatPrice(amountMinor, currency)}</strong>
      <time dateTime={purchasedOn}>{formatDate(purchasedOn)}</time></p>
    <button type="button" className={accountStyles.secondary} disabled={Boolean(busy)}
      aria-label={`Remove purchase of ${title}`} onClick={() => remove(id)}>{busy === id ? 'Removing…' : 'Remove'}</button>
  </div>;

  if (productSnapshot?.mode === 'demo') return <ProductCard result={productSnapshot.listing} purchaseReceipt={receipt} />;
  if (productSnapshot?.mode === 'live') return <LiveListing {...productSnapshot} purchaseReceipt={receipt} />;

  return <article className={styles.legacyCard} aria-label={title}>
    <span className={styles.legacyPhoto}><Shirt size={35} aria-hidden /></span>
    <div className={styles.legacyDetail}>
      <h3>{title}</h3>
      {receipt}
      <a className={accountStyles.secondary} href={purchaseShoppingSearch(title)} target="_blank" rel="noopener noreferrer">
        Search on Google Shopping<ArrowUpRight size={16} aria-hidden />
      </a>
    </div>
  </article>;
}
