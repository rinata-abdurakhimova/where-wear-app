'use client';

import { useEffect, useRef, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import accountStyles from '../../app/account/AccountWorkspace.module.scss';
import { formatDate, formatPrice } from '../../lib/format';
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
          {items.map(({ id, title, currency, amountMinor, purchasedOn }) => <li key={id}>
            <div className={styles.listItem}>
              <strong>{title}</strong>
              <div>{formatPrice(amountMinor, currency)} · <time dateTime={purchasedOn}>{formatDate(purchasedOn)}</time></div>
            </div>
            <button type="button" className={accountStyles.secondary} disabled={Boolean(busy)}
              aria-label={`Remove purchase of ${title}`} onClick={() => remove(id)}>{busy === id ? 'Removing…' : 'Remove'}</button>
          </li>)}
        </ul> : <p>Use <strong>Mark as purchased</strong> on a product card to add it here.</p>}
    </section>
  );
}
