'use client';

import { useInterface } from '../../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { MapPin, SlidersHorizontal, Store } from 'lucide-react';
import Link from 'next/link';
import { MonthlyBudgetSettings } from '../../features/monthly-frog/MonthlyBudget';
import MyPurchases from '../../features/purchases/MyPurchases';
import {
  countryCode, countryInputMessage, countryName, currencies, defaultProfile, departments, nearbyUrl, readBudget, readStoreUrl, splitList,
  storeDomain,
} from '../../lib/account-fields';
import { useAccountActions } from '../../lib/account-provider';
import { listStores } from '../../lib/search-client';
import { AccountLoading, AuthForm } from '../AccountAccess';
import CountryInput from '../CountryInput';
import styles from './AccountWorkspace.module.scss';

function Profile({ profile }) {
  const { locale, t } = useInterface();
  const { saveSettings } = useAccountActions();
  const [currency, setCurrency] = useState(profile.currency);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const profileValue = JSON.stringify(profile);

  useEffect(() => {
    setCurrency(JSON.parse(profileValue).currency);
    formRef.current?.reset();
    formRef.current?.elements.country.setCustomValidity('');
  }, [profileValue]);

  async function saveProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const budget = form.get('budget').trim();
    setBusy(true);
    try {
      readBudget(budget);
      const country = countryCode(form.get('country'), locale);
      if (!country) throw new Error(countryInputMessage);
      await saveSettings({
        profile: {
          country,
          currency,
          city: form.get('city').trim(),
          sizes: splitList(form.get('sizes')),
          budget,
          audience: form.get('audience'),
          styles: splitList(form.get('styles')),
          colors: splitList(form.get('colors')),
        },
      });
      setFeedback({ message: 'Profile saved.' });
    } catch (error) {
      setFeedback({ message: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="profile-title">
      <h2 id="profile-title"><SlidersHorizontal aria-hidden size={20} /> {' ' + t('Profile')}</h2>
      <form ref={formRef} onSubmit={saveProfile} onChange={() => setFeedback(null)}>
        <div className={styles.fields}>
          <label>{t('Delivery country')}
            <CountryInput defaultValue={countryName(profile.country, locale)} />
          </label>
          <label>{t('Preferred currency')}
            <select name="currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {currencies.map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
          <label>{t('Usual sizes')}
            <input name="sizes" defaultValue={profile.sizes.join(', ')} placeholder={t('M, L')} maxLength={150} />
          </label>
          <label>{t('Department')}
            <select name="audience" defaultValue={profile.audience ?? ''}>
              <option value="">{t('Any')}</option>
              {departments.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </label>
          <label>{t('Typical budget ({currency})', { currency })}
            <input name="budget" inputMode="decimal" defaultValue={profile.budget} placeholder={t('No limit')} />
          </label>
          <label>{t('Favorite styles')}
            <input name="styles" defaultValue={profile.styles.join(', ')} placeholder={t('Relaxed fit, ribbed')} maxLength={300} />
          </label>
          <label>{t('Favorite colors')}
            <input name="colors" defaultValue={profile.colors.join(', ')} placeholder={t('Red, cream')} maxLength={300} />
          </label>
          <label>{t('City (optional)')}
            <input name="city" defaultValue={profile.city} placeholder={t('Kyiv')} maxLength={100} />
          </label>
        </div>
        <p className={styles.hint}>{t('Separate sizes, styles, and colors with commas. Search starts with your first size. The demo catalog supports delivery to Ukraine and prices in UAH.')}</p>
        <button className={styles.primary} type="submit" disabled={busy}>{t('Save profile')}</button>
        {feedback && <p role={feedback.error ? 'alert' : 'status'}>{t(feedback.message)}</p>}
      </form>
      {profile.city && (
        <a className={styles.nearby} href={nearbyUrl(profile.city, profile.country)} target="_blank" rel="noopener noreferrer">
          <MapPin size={16} aria-hidden /> {t('Find clothing stores near {city} on Maps', { city: profile.city })}
        </a>
      )}
    </section>
  );
}

function FavoriteStores({ account }) {
  const { t } = useInterface();
  const { saveSettings } = useAccountActions();
  const [stores, setStores] = useState(null);
  const [mode, setMode] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listStores(new URLSearchParams({ country: 'UA' })).then(({ stores, mode = 'demo' }) => {
      if (!active) return;
      setMode(mode);
      setStores(stores);
    }).catch((error) => {
      if (active) setLoadError(error.message);
    });
    return () => { active = false; };
  }, [attempt]);

  async function save(update) {
    setFeedback('');
    setBusy(true);
    try {
      const { storeIds, websites } = update(account);
      await saveSettings({ storeIds, websites });
      return true;
    } catch (error) {
      setFeedback(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function toggleStore(id) {
    save((current) => ({
      ...current,
      storeIds: current.storeIds.includes(id)
        ? current.storeIds.filter((storeId) => storeId !== id)
        : [...current.storeIds, id],
    }));
  }

  async function addWebsite(event) {
    event.preventDefault();
    const form = event.currentTarget;
    let url;
    try {
      if (account.websites.length >= 20) throw new Error('You can save up to 20 favorite websites.');
      url = readStoreUrl(new FormData(form).get('website'));
    } catch (error) {
      setFeedback(error.message);
      return;
    }
    const domain = storeDomain(url);
    if (account.websites.some((website) => storeDomain(website) === domain)) {
      setFeedback('This website is already saved.');
      return;
    }
    const match = stores?.find(({ homepageUrl }) => storeDomain(homepageUrl) === domain);
    if (await save((current) => ({
      ...current,
      websites: [...current.websites, url.href],
      storeIds: match ? [...new Set([...current.storeIds, match.id])] : current.storeIds,
    }))) form.reset();
  }

  return (
    <section className={styles.panel} aria-labelledby="stores-title">
      <h2 id="stores-title"><Store aria-hidden size={20} /> {' ' + t('Favorite stores')}</h2>
      <p className={styles.hint}>{mode === 'live'
        ? t('Live search uses your saved websites. With no favorites, it checks stores for your delivery country.')
        : t('Favorite stores are preselected when you search the catalog.')}</p>
      {!stores && !loadError && <p role="status">{t('Loading stores…')}</p>}
      {loadError && <>
        <p role="alert">{t(loadError)}</p>
        <button type="button" className={styles.secondary} onClick={() => {
          setLoadError('');
          setAttempt((value) => value + 1);
        }}>{t('Retry loading stores')}</button>
      </>}
      {stores?.map(({ id, name }) => (
        <label className={styles.store} key={id}>
          <input type="checkbox" checked={account.storeIds.includes(id)} disabled={busy} onChange={() => toggleStore(id)} />
          {name}
        </label>
      ))}
      <form onSubmit={addWebsite} className={styles.websiteForm}>
        <label>{t('Store website')}
          <input name="website" type="text" inputMode="url" required placeholder={t('example.com')} maxLength={2048} />
        </label>
        <button className={styles.secondary} type="submit" disabled={busy}>{t('Add website')}</button>
      </form>
      {feedback && <p role="alert">{t(feedback)}</p>}
      {account.websites.length > 0 && (
        <ul className={styles.websites} aria-label={t('Saved store websites')}>
          {account.websites.map((website) => {
            const domain = storeDomain(website);
            const match = stores?.find(({ homepageUrl }) => storeDomain(homepageUrl) === domain);
            return (
              <li key={website}>
                <div>
                  <a href={website} target="_blank" rel="noopener noreferrer">{domain}</a>
                  {mode === 'demo' && <p className={styles.hint}>{match ? t('Supported by the demo catalog') : t('Available in live search')}</p>}
                </div>
                <button className={styles.secondary} type="button" disabled={busy} aria-label={t('Remove website {domain}', { domain })} onClick={() => save((current) => ({
                  ...current, websites: current.websites.filter((entry) => entry !== website),
                }))}>{t('Remove')}</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function AccountWorkspace({ initialAuthMode }) {
  const { t } = useInterface();
  const { account, signOut } = useAccountActions();
  const [state, setState] = useState({});
  if (!account) return <AccountLoading />;
  if (!account.user) return <section className={styles.panel}><AuthForm key={initialAuthMode} initialMode={initialAuthMode} /></section>;

  async function leave() {
    setState({ busy: true });
    try {
      await signOut();
      setState({});
    } catch (error) {
      setState({ error: error.message });
    }
  }

  return (
    <div className={styles.workspace}>
      <section className={styles.panel}>
        <p>{t('Signed in as') + ' '} {account.user.email}</p>
        <div className={styles.actions}>
          <Link href="/account/wardrobe" className={styles.primary}>{t('Wardrobe')}</Link>
          <button className={styles.secondary} type="button" onClick={leave} disabled={state.busy}>{t('Sign out')}</button>
        </div>
        {state.error && <p role="alert">{t(state.error)}</p>}
      </section>
      <MyPurchases />
      <div className={styles.settings}>
        <Profile key={account.user.id} profile={account.profile ?? defaultProfile} />
        <FavoriteStores account={account} />
      </div>
      <MonthlyBudgetSettings />
    </div>
  );
}
