'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { currencies, defaultProfile } from '../../lib/account-fields';
import { useAccount } from '../../lib/account-provider';
import { formatPrice } from '../../lib/format';
import FrogOriginTooltip from '../../app/FrogOriginTooltip';
import { budgetSummary, formatBudgetDifference, readAmount } from './budget';
import MonthlyFrogArt from './MonthlyFrogArt';
import styles from './MonthlyBudget.module.scss';

const Context = createContext(null);

async function request(owner, method = 'GET', body) {
  const headers = { 'X-Budget-Account': owner };
  if (body) headers['Content-Type'] = 'application/json';
  const fallback = 'The budget frog could not reach your account. Try again.';
  const response = await fetch('/api/monthly-frog', { method, headers, cache: 'no-store',
    body: body && JSON.stringify(body) }).catch(() => { throw new Error(fallback); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.message ?? fallback);
  return data;
}

export function MonthlyBudgetProvider({ children }) {
  const account = useAccount();
  const owner = account?.user?.id;
  const defaultCurrency = account?.profile?.currency ?? defaultProfile.currency;
  const [snapshot, setSnapshot] = useState(null);
  const [failure, setFailure] = useState(null);
  const [selected, setSelected] = useState(null);
  const data = owner && snapshot?.owner === owner ? snapshot : null;
  const error = owner && failure?.owner === owner ? failure.message : '';
  const preview = owner && selected?.owner === owner ? selected.item : null;
  const revision = useRef(0);
  const activeOwner = useRef(null);

  const refresh = useCallback(async () => {
    if (!owner) return;
    const attempt = ++revision.current;
    try {
      const { settings } = await request(owner);
      if (revision.current === attempt) {
        setSnapshot({ settings, owner });
        setFailure(null);
      }
    } catch (failure) {
      if (revision.current === attempt) setFailure({ owner, message: failure.message });
    }
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    activeOwner.current = owner;
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      activeOwner.current = null;
      revision.current += 1;
      window.removeEventListener('focus', refresh);
    };
  }, [owner, refresh]);

  async function saveLimit(value) {
    const { settings } = await request(owner, 'PUT', value);
    if (activeOwner.current !== owner) return;
    revision.current += 1;
    setSnapshot({ settings, owner });
    setFailure(null);
  }

  function checkPrice(item) {
    setSelected({ item, owner });
  }

  const clearPrice = useCallback((id) => {
    setSelected((current) => current?.item.id === id ? null : current);
  }, []);

  const budget = budgetSummary(data?.settings, preview);
  return (
    <Context.Provider value={{ data, budget, error, refresh, defaultCurrency, saveLimit, preview, checkPrice, clearPrice }}>
      {children}
      {budget && <MonthlyFrogCorner key={owner} budget={budget} />}
    </Context.Provider>
  );
}

export function useMonthlyBudget() {
  return useContext(Context);
}

export function MonthlyBudgetSettings() {
  const { data, defaultCurrency, error, refresh } = useMonthlyBudget();
  return (
    <section className={styles.settings} aria-label="Monthly shopping budget">
      <h2>Monthly shopping budget</h2>
      {error && <p role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
      {data ? <LimitForm settings={data.settings} defaultCurrency={defaultCurrency} />
        : !error && <p role="status">Loading your budget…</p>}
    </section>
  );
}

function LimitForm({ settings, defaultCurrency }) {
  const { saveLimit } = useMonthlyBudget();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const currency = settings?.currency ?? defaultCurrency;

  async function save(event) {
    event.preventDefault();
    setStatus(null);
    try {
      const form = new FormData(event.currentTarget);
      const limitMinor = readAmount(form.get('limit')) ?? null;
      setBusy(true);
      await saveLimit({ currency: form.get('currency'), limitMinor });
      setStatus({ message: limitMinor === null ? 'Budget frog turned off.' : 'Monthly budget saved.' });
    } catch (error) {
      setStatus({ message: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className={styles.limitForm}>
      <div className={styles.fields} key={`${currency}:${settings?.limitMinor ?? ''}`}>
        <label>Monthly limit<input name="limit" inputMode="decimal" maxLength={13}
          defaultValue={settings?.limitMinor == null ? '' : String(settings.limitMinor / 100)} /></label>
        <label>Currency<select name="currency" defaultValue={currency}>
          {currencies.map((value) => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <p className={styles.hint}>The frog compares listed prices with this limit. Leave it blank to hide the frog.</p>
      <button type="submit" className={styles.button} disabled={busy}>Save monthly budget</button>
      {status && <p role={status.error ? 'alert' : 'status'}>{status.message}</p>}
    </form>
  );
}

function MonthlyFrogCorner({ budget }) {
  const dialog = useRef(null);
  const { currency, limitMinor, comparison, tone } = budget;
  const label = comparison ? formatBudgetDifference(comparison) : `${formatPrice(limitMinor, currency)} budget`;

  return (
    <>
      <span className={styles.cornerPosition}>
        <FrogOriginTooltip>
          {({ describedBy, dismiss }) => (
            <button type="button" className={styles.corner} data-tone={tone} aria-describedby={describedBy}
              aria-label={`Budget frog, ${label}`}
              aria-haspopup="dialog" onClick={() => {
                dismiss();
                dialog.current.showModal();
              }}>
              <span className={styles.frogStage} key={comparison?.id ?? 'idle'} data-puff={tone === 'limit'}>
                <MonthlyFrogArt />
                {tone === 'limit' && <span className={styles.puff} aria-hidden="true" />}
              </span>
              <span aria-live="polite">{label}</span>
            </button>
          )}
        </FrogOriginTooltip>
      </span>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="monthly-frog-title">
        <div className={styles.dialogHeading}>
          <h2 id="monthly-frog-title">Monthly shopping budget</h2>
          <form method="dialog"><button type="submit" className={styles.button}>Close</button></form>
        </div>
        <div className={styles.budgetDetails}>
          <dl className={styles.totals}>
            <div><dt>Monthly limit</dt><dd>{formatPrice(limitMinor, currency)}</dd></div>
            {comparison && <div><dt>{comparison.startingAt ? 'Starting price' : 'Listed price'}</dt>
              <dd>{formatPrice(comparison.priceMinor, currency)}</dd></div>}
          </dl>
          {comparison ? <p><strong>{comparison.title}</strong> · {label}</p>
            : <p>Choose <strong>Check my budget</strong> on a product card to compare its price.</p>}
        </div>
      </dialog>
    </>
  );
}
