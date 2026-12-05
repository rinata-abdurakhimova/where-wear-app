'use client';

import { useInterface } from '../../lib/interface-provider';
import { useEffect, useId, useRef, useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { AuthForm } from '../../app/AccountAccess';
import accountStyles from '../../app/account/AccountWorkspace.module.scss';
import CurrencyOptions from '../../app/CurrencyOptions';
import { accountCurrency, currencies } from '../../lib/account-fields';
import { useAccount } from '../../lib/account-provider';
import { validatedFavorite } from '../../lib/favorites';
import { normalizePurchaseCard, purchaseCardFromFavorite } from './purchase-card';
import { localPurchaseDay, purchaseId, purchaseIdentity, purchaseProduct, readPurchaseAmount, validPurchaseAmount } from './purchases';
import { usePurchases } from './PurchasesProvider';
import styles from './Purchases.module.scss';

export default function PurchaseButton({ snapshot, card }) {
  let listing;
  try {
    listing = snapshot?.key ? snapshot : validatedFavorite(snapshot);
  } catch {
    return null;
  }
  const product = purchaseProduct(listing);
  return product && <PurchaseAction key={product.key} product={product} listing={listing} card={card} />;
}

function PurchaseAction({ product, listing, card }) {
  const { t, browserLocale } = useInterface();
  const account = useAccount();
  const { items, error: loadError, markPurchased, saveProductCard, removePurchase, refresh } = usePurchases();
  const [id, setId] = useState(null);
  const [idError, setIdError] = useState(false);
  const [formOwner, setFormOwner] = useState(null);
  const [signIn, setSignIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formId = useId();
  const dialog = useRef(null);
  const owner = account?.user?.id;
  const purchase = id && items?.find((item) => item.id === id);
  const saved = Boolean(purchase);

  useEffect(() => {
    let active = true;
    const identity = new TextEncoder().encode(purchaseIdentity(product.key));
    async function identify() {
      try {
        const digest = await crypto.subtle.digest('SHA-256', identity);
        if (active) setId(purchaseId(new Uint8Array(digest)));
      } catch {
        if (active) setIdError(true);
      }
    }
    void identify();
    return () => { active = false; };
  }, [product.key]);

  useEffect(() => {
    if (signIn) dialog.current?.showModal();
  }, [signIn]);

  async function toggle() {
    setError('');
    if (!owner) {
      setSignIn(true);
      return;
    }
    if (!items) {
      setError(loadError);
      void refresh();
      return;
    }
    if (!saved) {
      setFormOwner(formOwner === owner ? null : owner);
      return;
    }
    setBusy(true);
    try {
      await removePurchase(id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    try {
      const amountMinor = readPurchaseAmount(form.get('paid'));
      setBusy(true);
      const productSnapshot = normalizePurchaseCard(card) ?? purchaseCardFromFavorite(listing);
      await markPurchased(product, { amountMinor, currency: form.get('currency'), purchasedOn: localPurchaseDay(), productSnapshot });
      setFormOwner(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCard() {
    setError('');
    setBusy(true);
    try {
      const productSnapshot = normalizePurchaseCard(card) ?? purchaseCardFromFavorite(listing);
      if (!productSnapshot) throw new Error('The product card is unavailable.');
      await saveProductCard(product, productSnapshot);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const currency = currencies.includes(listing.currency) ? listing.currency : accountCurrency(account?.profile, browserLocale);
  const initialAmount = listing.startingAt || listing.currency !== currency || !validPurchaseAmount(listing.priceMinor)
    ? '' : String(listing.priceMinor / 100);
  const expanded = Boolean(owner && formOwner === owner && !saved);
  const label = saved ? t('Purchased · Undo') : t('Mark as purchased');

  return (
    <div className={styles.action}>
      <button type="button" className={styles.mark} data-saved={saved}
        disabled={busy || !account || !id || Boolean(owner && !items && !loadError)}
        aria-label={t(saved ? 'Remove purchase of {title}' : 'Mark {title} as purchased', { title: product.title })}
        aria-expanded={saved ? undefined : expanded} aria-controls={expanded ? formId : undefined} onClick={toggle}>
        {saved ? <Check size={18} aria-hidden /> : <ShoppingBag size={18} aria-hidden />}
        {label}
      </button>
      {saved && !purchase.productSnapshot && <button type="button" className={accountStyles.secondary} disabled={busy}
        onClick={saveCard}>{t('Save product card')}</button>}
      {expanded && <form id={formId} className={styles.form} onSubmit={save}>
        <div className={styles.fields}>
          <label>{t('Amount paid')}<input name="paid" inputMode="decimal" maxLength={13} required autoFocus defaultValue={initialAmount} /></label>
          <label>{t('Currency')}<select name="currency" defaultValue={currency} onChange={(event) => {
            const amount = event.currentTarget.form.elements.paid;
            if (amount.value === initialAmount) amount.value = '';
          }}>
            <CurrencyOptions />
          </select></label>
        </div>
        <div className={styles.formActions}>
          <button className={accountStyles.primary} type="submit" disabled={busy || !items}>{t('Save purchase')}</button>
          <button className={accountStyles.secondary} type="button" disabled={busy} onClick={() => {
            setFormOwner(null);
            setError('');
          }}>{t('Cancel')}</button>
        </div>
      </form>}
      {error && <p role="alert">{t(error)}</p>}
      {idError && <p role="status">{t('Use a secure connection to mark purchases.')}</p>}
      {signIn && <dialog ref={dialog} className={accountStyles.dialog} aria-label={t('Sign in to mark this purchase')}
        onClose={() => setSignIn(false)}>
        <form method="dialog"><button className={accountStyles.secondary}>{t('Close')}</button></form>
        <AuthForm onSignedIn={(user) => {
          dialog.current?.close();
          setFormOwner(user.id);
        }} />
      </dialog>}
    </div>
  );
}
