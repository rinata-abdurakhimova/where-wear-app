'use client';

import { useInterface } from '../../lib/interface-provider';
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import CurrencyOptions from '../../app/CurrencyOptions';
import { accountCurrency } from '../../lib/account-fields';
import { useAccount } from '../../lib/account-provider';
import { loadComparisonRates } from '../../lib/comparison-currency';
import { formatPrice } from '../../lib/format';
import FrogOriginTooltip from '../../app/FrogOriginTooltip';
import { usePurchases } from '../purchases/PurchasesProvider';
import { localPurchaseDay } from '../purchases/purchases';
import { budgetSummary, readAmount } from './budget';
import MonthlyFrogArt from './MonthlyFrogArt';
import styles from './MonthlyBudget.module.scss';

const Context = createContext(null);
const currentMonth = () => localPurchaseDay().slice(0, 7);
const serverMonth = () => '';

function subscribeToMonth(update) {
  const timer = window.setInterval(update, 30_000);
  window.addEventListener('focus', update);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', update);
  };
}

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
  const { browserLocale } = useInterface();
  const { items, error: purchaseError, refresh: refreshPurchases } = usePurchases();
  const pathname = usePathname();
  const [catalogCurrency, setCatalogCurrency] = useState(null);
  const month = useSyncExternalStore(subscribeToMonth, currentMonth, serverMonth);
  const owner = account?.user?.id;
  const defaultCurrency = accountCurrency(account?.profile, browserLocale);
  const [snapshot, setSnapshot] = useState(null);
  const [failure, setFailure] = useState(null);
  const data = owner && snapshot?.owner === owner ? snapshot : null;
  const error = owner && failure?.owner === owner ? failure.message : '';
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

  const settings = data?.settings;
  return (
    <Context.Provider value={{ data, error, refresh, defaultCurrency, saveLimit, setCatalogCurrency }}>
      {children}
      {settings?.limitMinor != null && month &&
        <MonthlyFrogCorner key={`${owner}:${month}:${settings.currency}`}
          settings={settings} purchases={items} purchaseError={purchaseError} refreshPurchases={refreshPurchases}
          month={month} catalogCurrency={pathname === '/search' ? catalogCurrency : null} />}
    </Context.Provider>
  );
}

function useMonthlyBudget() {
  return useContext(Context);
}

export function useCatalogBudgetCurrency(currency) {
  const setCatalogCurrency = useMonthlyBudget()?.setCatalogCurrency;

  useEffect(() => {
    if (!setCatalogCurrency) return;
    setCatalogCurrency(currency);
    return () => setCatalogCurrency(null);
  }, [currency, setCatalogCurrency]);
}

export function MonthlyBudgetSettings() {
  const { t } = useInterface();
  const { data, defaultCurrency, error, refresh } = useMonthlyBudget();
  return (
    <section className={styles.settings} aria-label={t('Monthly shopping budget')}>
      <h2>{t('Monthly shopping budget')}</h2>
      {error && <p role="alert">{t(error)} <button type="button" onClick={refresh}>{t('Retry')}</button></p>}
      {data ? <LimitForm settings={data.settings} defaultCurrency={defaultCurrency} />
        : !error && <p role="status">{t('Loading your budget…')}</p>}
    </section>
  );
}

function LimitForm({ settings, defaultCurrency }) {
  const { t } = useInterface();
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
      <fieldset className={styles.fields} disabled={busy} key={`${currency}:${settings?.limitMinor ?? ''}`}>
        <label>{t('Monthly limit')}<input name="limit" inputMode="decimal" maxLength={13} placeholder={t('No limit')}
          defaultValue={settings?.limitMinor == null ? '' : String(settings.limitMinor / 100)} /></label>
        <label>{t('Currency')}<select name="currency" defaultValue={currency}>
          <CurrencyOptions />
        </select></label>
      </fieldset>
      <button type="submit" className={styles.button} disabled={busy}>{t('Save monthly budget')}</button>
      {status && <p role={status.error ? 'alert' : 'status'}>{t(status.message)}</p>}
    </form>
  );
}

function MonthlyFrogCorner({ settings, purchases, purchaseError, refreshPurchases, month, catalogCurrency }) {
  const { locale, t } = useInterface();
  const dialog = useRef(null);
  const rateRevision = useRef(0);
  const [{ rates, loadingRates }, setRateState] = useState({ rates: undefined, loadingRates: true });
  const targetCurrency = catalogCurrency !== settings.currency ? catalogCurrency : null;
  const purchasesReady = Boolean(purchases) && !purchaseError;
  const budget = purchasesReady ? budgetSummary(settings, purchases, month, rates, targetCurrency) : null;
  const needsRates = purchasesReady && Boolean(targetCurrency || !budget || budget.approximate);
  const showRateStatus = !budget || (targetCurrency && budget.currency !== targetCurrency);
  const status = !purchasesReady ? t(purchaseError || 'Loading your purchases…')
    : showRateStatus && t(loadingRates ? 'Getting exchange rates…' : 'Could not load exchange rates.');
  const tone = budget?.tone ?? 'pending';
  const formatAmount = (amount) =>
    `${budget.approximate ? '≈ ' : ''}${formatPrice(amount, budget.currency, locale)}`;
  const previousTone = useRef(budget?.tone);
  const [showPuff, setShowPuff] = useState(false);
  const playing = tone === 'limit' && showPuff;
  const overBudget = budget?.balanceSign < 0;
  const balanceAmount = budget && (budget.remaining === 0 && budget.balanceSign !== 0
    ? `< ${formatPrice(1, budget.currency, locale)}`
    : formatAmount(Math.abs(budget.remaining)));
  const label = budget
    ? t(overBudget ? '{amount} over budget' : '{amount} left', { amount: balanceAmount })
    : status;

  const refreshRates = useCallback(async (refresh = false) => {
    const attempt = ++rateRevision.current;
    setRateState((current) => ({ ...current, loadingRates: true }));
    try {
      const result = await loadComparisonRates(settings.currency, { refresh });
      if (rateRevision.current === attempt) setRateState({ rates: result, loadingRates: false });
    } catch {
      if (rateRevision.current === attempt) setRateState((current) => ({ ...current, loadingRates: false }));
    }
  }, [settings.currency]);

  useEffect(() => {
    if (!needsRates) return;
    const reload = () => { void refreshRates(); };
    reload();
    window.addEventListener('focus', reload);
    window.addEventListener('online', reload);
    return () => {
      rateRevision.current += 1;
      window.removeEventListener('focus', reload);
      window.removeEventListener('online', reload);
    };
  }, [needsRates, refreshRates]);

  useEffect(() => {
    if (tone !== 'limit') setShowPuff(false);
    if (tone === 'pending') return;
    if (tone === 'limit' && previousTone.current && previousTone.current !== 'limit') setShowPuff(true);
    previousTone.current = tone;
  }, [tone]);

  return (
    <>
      <span className={styles.cornerPosition}>
        <FrogOriginTooltip>
          {({ describedBy, dismiss }) => (
            <button type="button" className={styles.corner} data-tone={tone} aria-describedby={describedBy}
              aria-label={t('Budget frog, {label}', { label })}
              aria-haspopup="dialog" onClick={() => {
                dismiss();
                dialog.current.showModal();
              }}>
              <span className={styles.frogStage} data-puff={playing}>
                <MonthlyFrogArt />
                {playing && <span className={styles.puff} aria-hidden="true" onAnimationEnd={() => setShowPuff(false)} />}
              </span>
              <span aria-live="polite">{label}</span>
            </button>
          )}
        </FrogOriginTooltip>
      </span>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="monthly-frog-title">
        <div className={styles.dialogHeading}>
          <h2 id="monthly-frog-title">{t('Monthly shopping budget')}</h2>
          <form method="dialog"><button type="submit" className={styles.button}>{t('Close')}</button></form>
        </div>
        <div className={styles.budgetDetails}>
          {budget && <dl className={styles.totals} data-tone={tone}>
            <div><dt>{t('Monthly limit')}</dt><dd>{formatAmount(budget.limitMinor)}</dd></div>
            <div><dt>{t('Spent')}</dt><dd>{formatAmount(budget.spent)}</dd></div>
            <div><dt>{t(overBudget ? 'Over budget' : 'Remaining')}</dt><dd>{balanceAmount}</dd></div>
          </dl>}
          {status && <div className={styles.rateStatus}>
            <p role="status">{status}</p>
            {purchaseError && <button className={styles.button} type="button" onClick={refreshPurchases}>{t('Retry')}</button>}
            {purchasesReady && !loadingRates && <button className={styles.button} type="button"
              onClick={() => void refreshRates(true)}>{t('Retry exchange rates')}</button>}
          </div>}
          <Link href="/account#my-purchases" onClick={() => dialog.current.close()}>{t('My Purchases')}</Link>
        </div>
      </dialog>
    </>
  );
}
