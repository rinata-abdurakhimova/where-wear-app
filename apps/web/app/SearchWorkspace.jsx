'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, ImagePlus, SlidersHorizontal, Store, X } from 'lucide-react';
import {
  demoPreferences, demoQuery, demoRequirements, interpretRequest,
  listStores, maxPhotoBytes, photoTypes, searchMatches, unsupportedDestination,
} from '../lib/search-client';
import Results from './Results';
import styles from './SearchWorkspace.module.scss';

const countries = [
  ['UA', 'Ukraine'], ['DE', 'Germany'], ['PL', 'Poland'], ['GB', 'United Kingdom'], ['US', 'United States'],
];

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
  if (filters.budget !== '') {
    if (!/^\d+(?:\.\d{1,2})?$/.test(filters.budget)) {
      throw new Error('Use a nonnegative budget with up to two decimal places.');
    }
    const [whole, fraction = ''] = filters.budget.split('.');
    const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(minor)) throw new Error('Enter a smaller maximum price.');
    requirements.maxPriceMinor = minor;
  }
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
  const [country, setCountry] = useState('UA');
  const [query, setQuery] = useState(demoQuery);
  const [stores, setStores] = useState(null);
  const [storeIds, setStoreIds] = useState([]);
  const [storeError, setStoreError] = useState('');
  const [storeRequest, setStoreRequest] = useState(0);
  const [filters, setFilters] = useState(() => editableFilters(demoRequirements));
  const [preferences, setPreferences] = useState(demoPreferences);
  const [warnings, setWarnings] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [response, setResponse] = useState(null);
  const [exampleResponse, setExampleResponse] = useState(null);
  const [sample, setSample] = useState(true);
  const [operation, setOperation] = useState('');
  const [error, setError] = useState('');
  const resultsHeading = useRef(null);
  const supported = country === 'UA';

  useEffect(() => {
    if (country !== 'UA') return;
    let active = true;
    listStores(new URLSearchParams({ country })).then(({ stores }) => {
      if (!active) return;
      setStores(stores);
      setStoreIds(stores.map(({ id }) => id));
    }).catch((failure) => {
      if (active) setStoreError(failure.message);
    });
    return () => { active = false; };
  }, [country, storeRequest]);

  useEffect(() => {
    if (!sample || !stores?.length) return;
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
  }, [country, sample, stores]);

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
      setFilters(editableFilters(interpreted.requirements));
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
      setResponse(await searchMatches({ country, currency: 'UAH', storeIds, requirements, preferences }));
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
              <select value={country} onChange={changeCountry} aria-describedby={supported ? undefined : 'destination-message'}>
                {countries.map(([code, name]) => <option value={code} key={code}>{name}</option>)}
              </select>
            </label>
            {!supported && <div id="destination-message"><Feedback>{unsupportedDestination}</Feedback></div>}

            <fieldset className={styles.storeField} disabled={!supported}>
              <legend>Stores to search</legend>
              {supported && !stores && !storeError && <p role="status" className={styles.hint}>Loading stores…</p>}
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
                {filterField('size', 'Size', { placeholder: 'Any size' })}
                {filterField('color', 'Color', { placeholder: 'Any color' })}
                {filterField('budget', 'Max. price (UAH)', { inputMode: 'decimal', placeholder: 'No limit' })}
                {filterField('fiber', 'Fiber', { placeholder: 'Any fiber' })}
                {filterField('percent', 'Minimum fiber (%)', { type: 'number', min: 0, max: 100, step: 'any', placeholder: '0–100' })}
              </div>
              {preferences.length > 0 && <p className={styles.hint}>Style preferences · {preferences.join(', ')}</p>}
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
        loading={operation === 'search'} supported={supported} />
    </div>
  );
}
