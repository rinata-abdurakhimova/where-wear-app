'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { formatPrice } from '../../lib/format';
import { formatBudgetDifference } from './budget';
import { findWithinBudget } from './budget-alternatives';
import { useMonthlyBudget } from './MonthlyBudget';
import styles from './MonthlyBudget.module.scss';

export default function BudgetProductActions({ product, mode = 'live', country = 'UA' }) {
  const { budget } = useMonthlyBudget() ?? {};
  if (!budget) return null;
  return <ProductBudget key={budget.currency} product={product} mode={mode} country={country} budget={budget} />;
}

function ProductBudget({ product, mode, country, budget }) {
  const id = useId();
  const { preview, checkPrice, clearPrice } = useMonthlyBudget();
  const { currency, limitMinor, comparison } = budget;
  const { title } = product;
  const listedCurrency = mode === 'demo' ? product.currency : product.price?.currency;
  const priceMinor = mode === 'demo' ? product.priceMinor : Math.round(product.price?.amount * 100);
  const startingAt = mode === 'live' && Boolean(product.price?.startingAt);
  const active = preview?.id === id;
  const otherCurrency = listedCurrency && listedCurrency !== currency;

  useEffect(() => () => clearPrice(id), [clearPrice, id, listedCurrency, priceMinor, startingAt, title]);

  return (
    <div className={styles.product}>
      <button type="button" className={styles.button} aria-label={`Check my budget for ${title}`}
        aria-expanded={active} aria-controls={active ? id : undefined} onClick={() => {
          if (active) clearPrice(id);
          else checkPrice({ id, title, currency: listedCurrency, priceMinor, startingAt });
        }}>Check my budget</button>
      {active && <div id={id} className={styles.productBody}>
        {comparison ? <p>{formatBudgetDifference(comparison)}.</p>
          : <p>{otherCurrency ? `The item is priced in ${listedCurrency}. Your monthly budget is in ${currency}.`
            : 'A listed price is needed for a budget check.'}</p>}
        {comparison && comparison.difference <= 0 && <AlternativeSearch key={`${currency}:${limitMinor}`}
          product={product} mode={mode} country={country} currency={currency} maximum={limitMinor} />}
      </div>}
    </div>
  );
}

function AlternativeSearch({ product, mode, country, currency, maximum }) {
  const [result, setResult] = useState(null);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function search() {
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setResult({ busy: true });
    try {
      const matches = await findWithinBudget({ product, mode, country, currency, maximum }, pending.signal);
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
        {result?.busy ? 'Searching…' : 'Find similar items within my budget'}
      </button>
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.matches && (result.matches.length ? <ul>
        {result.matches.map(({ url, title, priceMinor }) => <li key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer">{title}</a> · {formatPrice(priceMinor, currency)}
        </li>)}
      </ul> : <p role="status">No similar items found within your budget.</p>)}
    </div>
  );
}
