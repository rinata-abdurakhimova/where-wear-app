'use client';

import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '../../lib/format';
import { localDay, readAmount, validAmount } from './budget';
import { findWithinBudget } from './budget-alternatives';
import { useMonthlyBudget } from './MonthlyBudget';
import styles from './MonthlyBudget.module.scss';

export default function BudgetProductActions({ product, mode = 'live', country = 'UA' }) {
  const { budget } = useMonthlyBudget() ?? {};
  if (!budget) return null;
  return <ProductBudget key={budget.currency} product={product} mode={mode} country={country} budget={budget} />;
}

function ProductBudget({ product, mode, country, budget }) {
  const { currency, remaining } = budget;
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState('');
  const listedCurrency = mode === 'demo' ? product.currency : product.price?.currency;
  const priceMinor = mode === 'demo' ? product.priceMinor : Math.round(product.price?.amount * 100);
  const estimate = listedCurrency === currency && validAmount(priceMinor) ? priceMinor : null;
  const after = estimate === null ? null : remaining - estimate;
  const startingAt = mode === 'live' && product.price?.startingAt;
  const otherCurrency = listedCurrency && listedCurrency !== currency;

  return (
    <details className={styles.product}>
      <summary>What if I buy this?</summary>
      <div className={styles.productBody}>
        {after === null ? <p>{otherCurrency ? `The item is priced in ${listedCurrency}. Your monthly budget is in ${currency}.`
          : 'A listed price is needed for a preview.'}</p>
          : <p>{startingAt ? 'At the starting price' : 'At the listed price'}, you’d {after < 0
            ? `be ${formatPrice(-after, currency)} over your monthly budget.`
            : `have ${formatPrice(after, currency)} left this month.`}</p>}
        <AlternativeSearch key={`${currency}:${remaining}`} product={product} mode={mode} country={country}
          currency={currency} remaining={remaining} />
        {recording ? <PurchaseForm title={product.title} initialPrice={startingAt ? null : estimate}
          currency={currency} onCancel={() => setRecording(false)} onSaved={(amount) => {
            setRecording(false);
            setNotice(`Purchase recorded at ${formatPrice(amount, currency)}.`);
          }} /> : <button type="button" className={styles.button} onClick={() => {
            setNotice('');
            setRecording(true);
          }}>Mark as purchased</button>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </details>
  );
}

function AlternativeSearch({ product, mode, country, currency, remaining }) {
  const [result, setResult] = useState(null);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  if (remaining < 0 || (mode === 'demo' && currency !== 'UAH')) return null;

  async function search() {
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setResult({ busy: true });
    try {
      const matches = await findWithinBudget({ product, mode, country, currency, maximum: remaining }, pending.signal);
      if (!pending.signal.aborted) {
        const unique = new Map();
        for (const item of matches.sort((a, b) => a.priceMinor - b.priceMinor)) {
          if (!unique.has(item.url)) unique.set(item.url, item);
          if (unique.size === 5) break;
        }
        setResult({ matches: [...unique.values()] });
      }
    } catch (failure) {
      if (!pending.signal.aborted) setResult({ error: failure.message });
    }
  }

  return (
    <div className={styles.alternatives}>
      <button type="button" className={styles.button} onClick={search} disabled={result?.busy}>
        {result?.busy ? 'Searching…' : 'Find similar items within my remaining budget'}
      </button>
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.matches && (result.matches.length ? <ul>
        {result.matches.map(({ url, title, priceMinor }) => <li key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer">{title}</a> · {formatPrice(priceMinor, currency)}
        </li>)}
      </ul> : <p role="status">No similar items found within your remaining budget.</p>)}
    </div>
  );
}

function PurchaseForm({ title, initialPrice, currency, onCancel, onSaved }) {
  const { recordPurchase } = useMonthlyBudget();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const purchaseId = useRef(null);

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      const amountMinor = readAmount(new FormData(event.currentTarget).get('paid'));
      if (amountMinor === undefined) throw new Error('Enter the amount you paid.');
      purchaseId.current ??= crypto.randomUUID();
      setBusy(true);
      const purchase = await recordPurchase({ id: purchaseId.current, title: title.slice(0, 400),
        amountMinor, currency, purchasedOn: localDay() });
      onSaved(purchase.amountMinor);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.purchaseForm} onSubmit={submit}>
      <label>Amount paid ({currency})<input name="paid" inputMode="decimal" maxLength={13} required
        defaultValue={initialPrice === null ? '' : String(initialPrice / 100)} /></label>
      <div className={styles.actions}>
        <button type="submit" className={styles.button} disabled={busy}>Confirm purchase</button>
        <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
