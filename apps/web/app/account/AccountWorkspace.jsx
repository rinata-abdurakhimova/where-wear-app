'use client';

import { useEffect, useState } from 'react';
import { Heart, MapPin, SlidersHorizontal, Store } from 'lucide-react';
import Link from 'next/link';
import {
  countries, currencies, defaultProfile, nearbyUrl, readBudget, readStoreUrl, splitList,
  storeDomain, updateAccount, useAccount,
} from '../../lib/account';
import { listStores } from '../../lib/search-client';
import { ProductCard } from '../Results';
import styles from './AccountWorkspace.module.scss';

function Profile({ profile }) {
  const [currency, setCurrency] = useState(profile.currency);
  const [feedback, setFeedback] = useState(null);

  function saveProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const budget = form.get('budget').trim();
    try {
      readBudget(budget);
      updateAccount((account) => ({
        ...account,
        profile: {
          country: form.get('country'),
          currency,
          city: form.get('city').trim(),
          sizes: splitList(form.get('sizes')),
          budget,
          styles: splitList(form.get('styles')),
          colors: splitList(form.get('colors')),
        },
      }));
      setFeedback({ message: 'Profile saved.' });
    } catch (error) {
      setFeedback({ message: error.message, error: true });
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="profile-title">
      <h2 id="profile-title"><SlidersHorizontal aria-hidden size={20} /> Profile</h2>
      <form onSubmit={saveProfile} onChange={() => setFeedback(null)}>
        <div className={styles.fields}>
          <label>Delivery country
            <select name="country" defaultValue={profile.country}>
              {countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label>Preferred currency
            <select name="currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {currencies.map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
          <label>Usual sizes
            <input name="sizes" defaultValue={profile.sizes.join(', ')} placeholder="M, L" maxLength={150} />
          </label>
          <label>Typical budget ({currency})
            <input name="budget" inputMode="decimal" defaultValue={profile.budget} placeholder="No limit" />
          </label>
          <label>Favorite styles
            <input name="styles" defaultValue={profile.styles.join(', ')} placeholder="Relaxed fit, ribbed" maxLength={300} />
          </label>
          <label>Favorite colors
            <input name="colors" defaultValue={profile.colors.join(', ')} placeholder="Red, cream" maxLength={300} />
          </label>
          <label>City (optional)
            <input name="city" defaultValue={profile.city} placeholder="Kyiv" maxLength={100} />
          </label>
        </div>
        <p className={styles.hint}>Separate sizes, styles, and colors with commas. Search starts with your first size. The demo catalog supports delivery to Ukraine and prices in UAH.</p>
        <button className={styles.primary} type="submit">Save profile</button>
        {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
      </form>
      {profile.city && (
        <a className={styles.nearby} href={nearbyUrl(profile.city, profile.country)} target="_blank" rel="noopener noreferrer">
          <MapPin size={16} aria-hidden /> Find clothing stores near {profile.city} on Maps
        </a>
      )}
    </section>
  );
}

function FavoriteStores({ account }) {
  const [stores, setStores] = useState(null);
  const [mode, setMode] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [attempt, setAttempt] = useState(0);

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

  function save(update) {
    setFeedback('');
    try {
      updateAccount(update);
      return true;
    } catch (error) {
      setFeedback(error.message);
      return false;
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

  function addWebsite(event) {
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
    if (save((current) => ({
      ...current,
      websites: [...current.websites, url.href],
      storeIds: match ? [...new Set([...current.storeIds, match.id])] : current.storeIds,
    }))) form.reset();
  }

  return (
    <section className={styles.panel} aria-labelledby="stores-title">
      <h2 id="stores-title"><Store aria-hidden size={20} /> Favorite stores</h2>
      <p className={styles.hint}>{mode === 'live'
        ? 'Live search uses your saved websites. With no favorites, Gemini suggests stores for your delivery country.'
        : 'Favorite stores are preselected when you search the catalog.'}</p>
      {!stores && !loadError && <p role="status">Loading stores…</p>}
      {loadError && <>
        <p role="alert">{loadError}</p>
        <button type="button" className={styles.secondary} onClick={() => {
          setLoadError('');
          setAttempt((value) => value + 1);
        }}>Retry loading stores</button>
      </>}
      {stores?.map(({ id, name }) => (
        <label className={styles.store} key={id}>
          <input type="checkbox" checked={account.storeIds.includes(id)} onChange={() => toggleStore(id)} />
          {name}
        </label>
      ))}
      <form onSubmit={addWebsite} className={styles.websiteForm}>
        <label>Store website
          <input name="website" type="text" inputMode="url" required placeholder="example.com" maxLength={2048} />
        </label>
        <button className={styles.secondary} type="submit">Add website</button>
      </form>
      {feedback && <p role="alert">{feedback}</p>}
      {account.websites.length > 0 && (
        <ul className={styles.websites} aria-label="Saved store websites">
          {account.websites.map((website) => {
            const domain = storeDomain(website);
            const match = stores?.find(({ homepageUrl }) => storeDomain(homepageUrl) === domain);
            return (
              <li key={website}>
                <div>
                  <a href={website} target="_blank" rel="noopener noreferrer">{domain}</a>
                  {mode === 'demo' && <p className={styles.hint}>{match ? 'Supported by the demo catalog' : 'Available in live search'}</p>}
                </div>
                <button className={styles.secondary} type="button" aria-label={`Remove website ${domain}`} onClick={() => save((current) => ({
                  ...current, websites: current.websites.filter((entry) => entry !== website),
                }))}>Remove</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function AccountWorkspace() {
  const account = useAccount();
  if (!account) return <p className={styles.hint} role="status">Loading your account…</p>;

  return (
    <div className={styles.workspace}>
      {!account.storageAvailable && <p role="alert">Browser storage is unavailable. Changes cannot be saved.</p>}
      <div className={styles.settings}>
        <Profile profile={account.profile ?? defaultProfile} />
        <FavoriteStores account={account} />
      </div>
      <section className={styles.favorites} aria-labelledby="saved-title">
        <h2 id="saved-title"><Heart aria-hidden size={20} /> Saved items <span>({account.items.length})</span></h2>
        {account.items.length === 0 ? (
          <div className={styles.panel}>
            <p>Save items from your search results to revisit them here.</p>
            <Link href="/search">Search catalog</Link>
          </div>
        ) : (
          <div className={styles.savedGrid}>
            {account.items.map((result) => <ProductCard result={result} saved key={result.variantId} />)}
          </div>
        )}
      </section>
    </div>
  );
}
