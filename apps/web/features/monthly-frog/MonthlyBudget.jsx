'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { currencies, defaultProfile } from '../../lib/account-fields';
import { useAccount } from '../../lib/account-provider';
import { formatDate, formatPrice } from '../../lib/format';
import FrogOriginTooltip from '../../app/FrogOriginTooltip';
import { budgetSummary, localDay, readAmount } from './budget';
import MonthlyFrogArt from './MonthlyFrogArt';
import styles from './MonthlyBudget.module.scss';

const Context = createContext(null);
const currentMonth = () => localDay().slice(0, 7);

async function request(owner, path = '', method = 'GET', body) {
  const headers = { 'X-Budget-Account': owner };
  if (body) headers['Content-Type'] = 'application/json';
  const fallback = 'The budget frog could not reach your account. Try again.';
  const response = await fetch(`/api/monthly-frog${path}`, { method, headers, cache: 'no-store',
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
  const data = owner && snapshot?.owner === owner ? snapshot : null;
  const error = owner && failure?.owner === owner ? failure.message : '';
  const revision = useRef(0);
  const checkedMonth = useRef(null);
  const activeOwner = useRef(null);

  const refresh = useCallback(async () => {
    if (!owner) return;
    const month = currentMonth();
    const attempt = ++revision.current;
    try {
      const next = await request(owner, `?month=${month}`);
      if (revision.current === attempt) {
        checkedMonth.current = month;
        setSnapshot({ ...next, owner, month });
        setFailure(null);
      }
    } catch (failure) {
      if (revision.current === attempt) setFailure({ owner, message: failure.message });
    }
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    activeOwner.current = owner;
    checkedMonth.current = currentMonth();
    void refresh();
    const timer = setInterval(() => {
      if (checkedMonth.current !== currentMonth()) void refresh();
    }, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      activeOwner.current = null;
      revision.current += 1;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [owner, refresh]);

  function updateSnapshot(update) {
    if (activeOwner.current !== owner) return;
    revision.current += 1;
    setSnapshot((current) => current?.owner === owner ? update(current) : current);
    setFailure(null);
    if (data?.month !== currentMonth()) void refresh();
  }

  async function saveLimit(value) {
    const { settings } = await request(owner, '', 'PUT', value);
    updateSnapshot((current) => ({ ...current, settings }));
  }

  async function recordPurchase(value) {
    const { purchase } = await request(owner, '', 'POST', value);
    updateSnapshot((current) => purchase.purchasedOn.startsWith(current.month) ? {
      ...current, purchases: [purchase, ...current.purchases.filter(({ id }) => id !== purchase.id)]
        .sort((a, b) => b.purchasedOn.localeCompare(a.purchasedOn)),
    } : current);
    return purchase;
  }

  async function removePurchase(id) {
    await request(owner, '', 'DELETE', { id });
    updateSnapshot((current) => ({ ...current, purchases: current.purchases.filter((entry) => entry.id !== id) }));
  }

  const budget = data?.month === currentMonth() ? budgetSummary(data.settings, data.purchases) : null;
  return (
    <Context.Provider value={{ data, budget, error, refresh, defaultCurrency, saveLimit, recordPurchase, removePurchase }}>
      {children}
      {budget && <MonthlyFrogCorner key={owner} month={data.month} budget={budget} />}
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
      <p className={styles.hint}>Leave the limit blank to hide the frog. It counts purchases in the selected currency.</p>
      <button type="submit" className={styles.button} disabled={busy}>Save monthly budget</button>
      {status && <p role={status.error ? 'alert' : 'status'}>{status.message}</p>}
    </form>
  );
}

function MonthlyFrogCorner({ budget, month }) {
  const [motion, setMotion] = useState(0);
  const previous = useRef(null);
  const dialog = useRef(null);
  const { currency, remaining, tone } = budget;
  const label = remaining >= 0 ? `${formatPrice(remaining, currency)} left` : `${formatPrice(-remaining, currency)} over`;

  useEffect(() => {
    const prior = previous.current;
    previous.current = { month, currency, tone };
    if (tone === 'limit' && prior?.month === month && prior.currency === currency && prior.tone !== 'limit') {
      setMotion((value) => value + 1);
    }
  }, [month, currency, tone]);

  return (
    <>
      <span className={styles.cornerPosition}>
        <FrogOriginTooltip>
          {({ describedBy, dismiss }) => (
            <button type="button" className={styles.corner} data-tone={tone} aria-describedby={describedBy}
              aria-label={`Budget frog, ${remaining === 0 ? 'monthly limit reached, ' : ''}${label}`}
              aria-haspopup="dialog" onClick={() => {
                dismiss();
                dialog.current.showModal();
              }}>
              <span className={styles.frogStage} key={motion} data-puff={motion > 0}>
                <MonthlyFrogArt />
                {motion > 0 && <span className={styles.puff} aria-hidden="true" />}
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
        <MonthDetails budget={budget} month={month} />
      </dialog>
    </>
  );
}

function MonthDetails({ budget, month }) {
  const { removePurchase } = useMonthlyBudget();
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState('');
  const { currency, limitMinor, spent, remaining, recorded } = budget;
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01`));

  async function remove(id) {
    setRemoving(id);
    setError('');
    try {
      await removePurchase(id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className={styles.monthDetails}>
      <p>{monthLabel}</p>
      <dl className={styles.totals}>
        <div><dt>Limit</dt><dd>{formatPrice(limitMinor, currency)}</dd></div>
        <div><dt>Spent</dt><dd>{formatPrice(spent, currency)}</dd></div>
        <div><dt>{remaining < 0 ? 'Over limit' : 'Remaining'}</dt><dd>{formatPrice(Math.abs(remaining), currency)}</dd></div>
      </dl>
      <h3>Recorded purchases</h3>
      {error && <p role="alert">{error}</p>}
      {recorded.length ? <ul className={styles.purchases}>
        {recorded.map(({ id, title, purchasedOn, amountMinor }) => (
          <li key={id}>
            <span><strong>{title}</strong><time dateTime={purchasedOn}>{formatDate(purchasedOn)}</time></span>
            <span>{formatPrice(amountMinor, currency)}</span>
            <button type="button" className={styles.button} disabled={Boolean(removing)}
              aria-label={`Remove purchase of ${title}`} onClick={() => remove(id)}>{removing === id ? 'Removing…' : 'Remove'}</button>
          </li>
        ))}
      </ul> : <p>No purchases recorded this month.</p>}
    </div>
  );
}
