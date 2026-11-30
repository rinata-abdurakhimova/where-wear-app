'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, ImagePlus, SlidersHorizontal, Store, X } from 'lucide-react';
import { countries, currencies, defaultProfile, nearbyUrl, readBudget, splitList, useAccount } from '../lib/account';
import {
  demoPreferences, demoQuery, demoRequirements, interpretRequest,
  listStores, maxPhotoBytes, photoTypes, searchMatches, unsupportedDestination,
} from '../lib/search-client';
import Results from './Results';
import styles from './SearchWorkspace.module.scss';

function editableFilters(requirements) {
  return {
    size: requirements.size ?? '',
    color: requirements.color ?? '',
    budget: requirements.maxPriceMinor === undefined ? '' : String(requirements.maxPriceMinor / 100),
    fiber: requirements.fabric?.fiber ?? '',
    percent: requirements.fabric === undefined ? '' : String(requirements.fabric.minPercent),
  };
}

function readRequirements(filters) {
  const size = filters.size.trim();
  const color = filters.color.trim().toLowerCase();
  const fiber = filters.fiber.trim().toLowerCase();
  const requirements = {};
  if (size) requirements.size = size;
  if (color) requirements.color = color;
  const budget = readBudget(filters.budget.trim());
  if (budget !== undefined) requirements.maxPriceMinor = budget;
  if (fiber || filters.percent !== '') {
    if (!fiber || filters.percent === '') throw new Error('Enter both a fiber and its minimum percentage.');
    const minPercent = Number(filters.percent);
    if (!Number.isFinite(minPercent) || minPercent < 0 || minPercent > 100) {
      throw new Error('Enter a fabric percentage from 0 to 100.');
    }
    requirements.fabric = { fiber, minPercent };
  }
  return requirements;
}

function Feedback({ children, error = false }) {
  return (
    <p className={styles.feedback} role={error ? 'alert' : 'status'}>
      <AlertCircle size={16} strokeWidth={1.5} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export default function SearchWorkspace() {
  const account = useAccount();
  if (!account) return <p role="status">Loading search…</p>;
  return <SearchForm account={account} />;
}

function SearchForm({ account }) {
  const profile = account.profile ?? defaultProfile;
  const isDemo = !account.profile && account.storeIds.length === 0;
  const [country, setCountry] = useState(profile.country);
  const [currency, setCurrency] = useState(profile.currency);
  const [query, setQuery] = useState(isDemo ? demoQuery : '');
  const [stores, setStores] = useState(null);
  const [favoriteStoreIds] = useState(account.storeIds);
  const [storeIds, setStoreIds] = useState([]);
  const [storeError, setStoreError] = useState('');
  const [storeRequest, setStoreRequest] = useState(0);
  const [filters, setFilters] = useState(() => isDemo ? editableFilters(demoRequirements) : {
    ...editableFilters({ size: profile.sizes[0] }), budget: profile.budget,
  });
  const [profilePreferences, setProfilePreferences] = useState(() => [...profile.styles, ...profile.colors].join(', '));
  const [preferences, setPreferences] = useState(isDemo ? demoPreferences : []);
  const [warnings, setWarnings] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [response, setResponse] = useState(null);
  const [exampleResponse, setExampleResponse] = useState(null);
  const [sample, setSample] = useState(isDemo);
  const [operation, setOperation] = useState('');
  const [error, setError] = useState('');
  const resultsHeading = useRef(null);
  const supported = country === 'UA' && currency === 'UAH';

  useEffect(() => {
    if (country !== 'UA') return;
    let active = true;
    listStores(new URLSearchParams({ country })).then(({ stores }) => {
      if (!active) return;
      setStores(stores);
      const availableIds = stores.map(({ id }) => id);
      const favorites = availableIds.filter((id) => favoriteStoreIds.includes(id));
      setStoreIds(favorites.length ? favorites : availableIds);
    }).catch((failure) => {
      if (active) setStoreError(failure.message);
    });
    return () => { active = false; };
  }, [favoriteStoreIds, country, storeRequest]);

  useEffect(() => {
    if (!sample || !stores?.length || !supported) return;
    const controller = new AbortController();
    searchMatches({
      country, currency: 'UAH', storeIds: stores.map(({ id }) => id),
      requirements: demoRequirements, preferences: demoPreferences,
    }, { signal: controller.signal }).then((example) => {
      if (!controller.signal.aborted) setExampleResponse(example);
    }).catch(() => {
      if (!controller.signal.aborted) setSample(false);
    });
    return () => controller.abort();
  }, [country, sample, stores, supported]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (response && !sample) resultsHeading.current?.focus();
  }, [response, sample]);

  function changeCountry(event) {
    setCountry(event.target.value);
    setStores(null);
    setStoreIds([]);
    setStoreError('');
    setError('');
    setResponse(null);
    setSample(false);
  }

  function changeQuery(value) {
    setQuery(value);
    setWarnings([]);
    setPreferences([]);
    setError('');
  }

  function changePhoto(nextPhoto) {
    if (nextPhoto && (!photoTypes.includes(nextPhoto.type) || nextPhoto.size > maxPhotoBytes || !nextPhoto.size)) {
      setPhotoError('Choose a JPEG, PNG or WebP image up to 5 MiB.');
      return;
    }
    setPhotoError('');
    setWarnings([]);
    setPreferences([]);
    setError('');
    setPreview('');
    setPhoto(nextPhoto);
  }

  async function reviewRequest() {
    setOperation('interpret');
    setError('');
    setWarnings([]);
    try {
      const form = new FormData();
      if (query.trim()) form.set('query', query.trim());
      if (photo) form.set('reference', photo);
      const interpreted = await interpretRequest(form);
      const nextFilters = editableFilters(interpreted.requirements);
      setFilters((current) => account.profile ? {
        ...nextFilters,
        size: interpreted.requirements.size === undefined ? current.size : nextFilters.size,
        budget: interpreted.requirements.maxPriceMinor === undefined ? current.budget : nextFilters.budget,
      } : nextFilters);
      setPreferences(interpreted.preferences);
      setWarnings(interpreted.warnings);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation('');
    }
  }

  async function findMatches(event) {
    event.preventDefault();
    if (!supported || !stores || operation) return;
    setError('');
    try {
      if (!storeIds.length) throw new Error('Choose at least one store to search.');
      const requirements = readRequirements(filters);
      setOperation('search');
      setResponse(null);
      setSample(false);
      setResponse(await searchMatches({
        country, currency, storeIds, requirements,
        preferences: [...new Set([...splitList(profilePreferences), ...preferences].map((value) => value.toLowerCase()))],
      }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation('');
    }
  }

  function filterField(key, label, options = {}) {
    return (
      <label className={styles.field}>
        <span>{label}</span>
        <input
          {...options}
          value={filters[key]}
          onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
        />
      </label>
    );
  }

  return (
    <div className={styles.workspace} id="search">
      <section className={styles.panel} aria-labelledby="request-title">
        <div className={styles.heading}>
          <span className={styles.sectionIcon}><SlidersHorizontal size={20} strokeWidth={1.5} aria-hidden /></span>
          <h2 id="request-title">Your search</h2>
        </div>
        <form onSubmit={findMatches}>
          <fieldset className={styles.formFields} disabled={Boolean(operation)} aria-label="Search options">
            <label className={styles.field}>
              <span>Deliver to</span>
              <select value={country} onChange={changeCountry} aria-describedby={country === 'UA' ? undefined : 'destination-message'}>
                {countries.map(([code, name]) => <option value={code} key={code}>{name}</option>)}
              </select>
            </label>
            {country !== 'UA' && <div id="destination-message"><Feedback>{unsupportedDestination}</Feedback></div>}
            <label className={styles.field}>
              <span>Currency</span>
              <select value={currency} onChange={(event) => {
                const next = event.target.value;
                setCurrency(next);
                setFilters((current) => ({ ...current, budget: next === profile.currency && account.profile ? profile.budget : '' }));
                setError('');
                setResponse(null);
                setSample(false);
              }}>
                {currencies.map((code) => <option key={code}>{code}</option>)}
              </select>
            </label>
            {currency !== 'UAH' && <Feedback>Choose UAH to search this catalog.</Feedback>}
            {profile.city && country === profile.country && (
              <a href={nearbyUrl(profile.city, country)} target="_blank" rel="noopener noreferrer">
                Find clothing stores near {profile.city} on Maps
              </a>
            )}

            <fieldset className={styles.storeField} disabled={country !== 'UA'}>
              <legend>Stores to search</legend>
              {country === 'UA' && !stores && !storeError && <p role="status" className={styles.hint}>Loading stores…</p>}
              {storeError && (
                <>
                  <Feedback error>{storeError}</Feedback>
                  <button type="button" className={styles.textButton} onClick={() => {
                    setStoreError('');
                    setStoreRequest((request) => request + 1);
                  }}>Retry loading stores</button>
                </>
              )}
              <div className={styles.storeOptions}>
                {stores?.map(({ id, name }) => (
                  <label className={styles.storeOption} key={id}>
                    <input type="checkbox" checked={storeIds.includes(id)} onChange={(event) => {
                      setStoreIds(event.target.checked ? [...storeIds, id] : storeIds.filter((storeId) => storeId !== id));
                    }} />
                    <Store size={15} strokeWidth={1.5} aria-hidden />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label className={styles.field}>
                <span>What are you looking for?</span>
                <textarea rows={3} value={query} onChange={(event) => changeQuery(event.target.value)}
                  placeholder="Describe the garment in English" />
              </label>
              {query !== demoQuery && (
                <button className={styles.textButton} type="button" onClick={() => changeQuery(demoQuery)}>Use example query</button>
              )}
            </div>

            <div className={styles.reference}>
              <label className={styles.upload}>
                <input type="file" accept={photoTypes.join(',')} aria-describedby="photo-limit" onChange={(event) => {
                  const file = event.target.files[0];
                  if (file) changePhoto(file);
                  event.target.value = '';
                }} />
                <ImagePlus size={19} strokeWidth={1.5} aria-hidden />
                <span>{photo ? 'Replace reference photo' : 'Add a reference photo'}</span>
                <span className={styles.optional}>Optional</span>
              </label>
              <p id="photo-limit" className={styles.hint}>JPEG, PNG or WebP · up to 5 MiB</p>
              {photo && (
                <div className={styles.preview}>
                  {preview && <img src={preview} alt="Reference photo preview" onError={() => {
                    changePhoto(null);
                    setPhotoError('This image could not be previewed. Choose a different file.');
                  }} />}
                  <span>{photo.name}</span>
                  <button type="button" className={styles.iconButton} aria-label="Remove reference photo"
                    onClick={() => changePhoto(null)}><X size={18} strokeWidth={1.5} aria-hidden /></button>
                </div>
              )}
              {photoError && <Feedback error>{photoError}</Feedback>}
            </div>

            <button type="button" className={styles.secondaryButton} onClick={reviewRequest}
              disabled={!supported || (!query.trim() && !photo)}>
              {operation === 'interpret' ? 'Reviewing request…' : 'Review request'}
            </button>

            <fieldset className={styles.filterField}>
              <legend>Required filters</legend>
              <p className={styles.hint}>Review your request to fill these in, or set them directly.</p>
              <div className={styles.filterGrid}>
                {filterField('size', 'Size', { placeholder: 'Any size', list: profile.sizes.length ? 'usual-sizes' : undefined })}
                {profile.sizes.length > 0 && <datalist id="usual-sizes">
                  {profile.sizes.map((size) => <option key={size} value={size} />)}
                </datalist>}
                {filterField('color', 'Color', { placeholder: 'Any color' })}
                {filterField('budget', `Max. price (${currency})`, { inputMode: 'decimal', placeholder: 'No limit' })}
                {filterField('fiber', 'Fiber', { placeholder: 'Any fiber' })}
                {filterField('percent', 'Minimum fiber (%)', { type: 'number', min: 0, max: 100, step: 'any', placeholder: '0–100' })}
              </div>
              {account.profile && <label className={styles.field}>
                <span>Style and color preferences for this search</span>
                <input value={profilePreferences} onChange={(event) => setProfilePreferences(event.target.value)}
                  placeholder="Separate preferences with commas" />
              </label>}
              {preferences.length > 0 && <p className={styles.hint}>Request preferences · {preferences.join(', ')}</p>}
              {warnings.length > 0 && <Feedback>{warnings.join(' ')}</Feedback>}
            </fieldset>

            {error && <Feedback error>{error}</Feedback>}
            <button type="submit" className={styles.primaryButton} disabled={!supported || !stores?.length}>
              {operation === 'search' ? 'Finding matches…' : 'Find matches'}
              <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </fieldset>
        </form>
        <p className={styles.srOnly} role="status">{operation === 'interpret' ? 'Reviewing request.' : ''}</p>
      </section>
      <Results headingRef={resultsHeading} response={sample ? exampleResponse : response} sample={sample}
        loading={operation === 'search'} unavailableMessage={country !== 'UA'
          ? 'Choose a supported destination to see matches.'
          : currency !== 'UAH' ? 'Choose UAH to see matches.' : ''}
        savedItems={account.items} />
    </div>
  );
}
