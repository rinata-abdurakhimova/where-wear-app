'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, ImagePlus, SlidersHorizontal, Store, X } from 'lucide-react';
import { personalizeResults } from '../../../packages/ai/src/wardrobe';
import SearchBudgetFrog from '../features/search-frog/SearchBudgetFrog';
import { countryCode, countryName, currencies, defaultProfile, departments, nearbyUrl, readBudget, splitList } from '../lib/account-fields';
import { useAccount } from '../lib/account-provider';
import {
  demoPreferences, demoQuery, demoRequirements, interpretRequest,
  listStores, maxPhotoBytes, photoTypes, refineSearch, searchMatches, unsupportedDestination,
} from '../lib/search-client';
import { editableFilters, mergeSearchFilters } from '../lib/search-filters';
import CountryInput from './CountryInput';
import Results from './Results';
import styles from './SearchWorkspace.module.scss';

function readRequirements(filters, interpreted = {}, overrides = new Set()) {
  const size = filters.size.trim();
  const color = filters.color.trim().toLowerCase();
  const fiber = filters.fiber.trim().toLowerCase();
  const requirements = {};
  if (filters.audience) requirements.audience = filters.audience;
  if (filters.appearance.trim()) requirements.appearance = filters.appearance.trim().toLowerCase();
  let alternatives = (interpreted.alternatives ?? []).map((option) => ({ ...option }));
  for (const [field, value] of [['size', size], ['color', color]]) {
    if (!overrides.has(field) && alternatives.some((option) => option[field])) continue;
    const values = [...new Set(value.split(/,|\s+(?:or|або|чи)\s+/iu).map((part) => part.trim()).filter(Boolean))];
    if (values.length > 4) throw new Error(`Choose up to four ${field} alternatives.`);
    for (const option of alternatives) delete option[field];
    if (values.length > 1) alternatives = (alternatives.length ? alternatives : [{}]).flatMap((option) =>
      values.map((choice) => ({ ...option, [field]: choice })));
    else if (values.length) requirements[field] = values[0];
  }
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
  const features = splitList(filters.features.toLowerCase());
  if (features.length) requirements.features = features;
  const overriddenFields = { audience: 'audience', budget: 'maxPriceMinor', fiber: 'fabric', percent: 'fabric',
    appearance: 'appearance', features: 'features' };
  for (const [control, field] of Object.entries(overriddenFields)) {
    if (overrides.has(control)) for (const option of alternatives) {
      delete option[field];
      if (control === 'features') delete option.sleeve;
    }
  }
  const unique = [...new Map(alternatives.filter((option) => Object.keys(option).length)
    .map((option) => [JSON.stringify(option), option])).values()];
  if (unique.length > 4) throw new Error('Choose up to four combinations of search filters.');
  if (unique.length) {
    requirements.alternatives = unique;
    for (const field of ['size', 'color', 'audience', 'maxPriceMinor', 'fabric', 'appearance']) {
      if (unique.some((option) => Object.hasOwn(option, field))) delete requirements[field];
    }
  }
  if (interpreted.garment) requirements.garment = interpreted.garment;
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
  const [showDemoExample] = useState(() => !account.profile && !account.storeIds.length && !account.websites.length);
  const [destination, setDestination] = useState(() => countryName(profile.country));
  const country = countryCode(destination);
  const [currency, setCurrency] = useState(profile.currency);
  const [query, setQuery] = useState('');
  const [stores, setStores] = useState(null);
  const [mode, setMode] = useState(null);
  const [favoriteStoreIds] = useState(account.storeIds);
  const [onlyFavoriteStores, setOnlyFavoriteStores] = useState(true);
  const [storeIds, setStoreIds] = useState([]);
  const [storeError, setStoreError] = useState('');
  const [storeRequest, setStoreRequest] = useState(0);
  const [filters, setFilters] = useState(() => ({
    ...editableFilters({ size: profile.sizes[0], audience: profile.audience }), budget: profile.budget,
  }));
  const [personalizing, setPersonalizing] = useState(false);
  const [preferences, setPreferences] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [reviewedQuery, setReviewedQuery] = useState(null);
  const [reviewedRequirements, setReviewedRequirements] = useState({});
  const [photo, setPhoto] = useState(null);
  const [photoReview, setPhotoReview] = useState(null);
  const [preview, setPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [response, setResponse] = useState(null);
  const [previousSearches, setPreviousSearches] = useState([]);
  const [refinementResult, setRefinementResult] = useState(null);
  const [cardLimit, setCardLimit] = useState(20);
  const [exampleResponse, setExampleResponse] = useState(null);
  const [sample, setSample] = useState(false);
  const [operation, setOperation] = useState('');
  const [error, setError] = useState('');
  const filtersHeading = useRef(null);
  const resultsHeading = useRef(null);
  const lastLiveSearch = useRef(null);
  const lastFrogSearch = useRef(null);
  const originalSearch = useRef(null);
  const refining = useRef(false);
  const manualFilters = useRef({});
  const currentOverrides = useRef(new Set());
  const initialMode = useRef(null);
  const live = mode === 'live';
  const supported = live || (mode === 'demo' && country === 'UA' && currency === 'UAH');
  const canReview = supported && Boolean(country) && stores !== null && Boolean(query.trim() || photo) && !operation;
  const demoDestinationUnavailable = mode === 'demo' && Boolean(country) && country !== 'UA';
  const canPersonalize = Boolean(account.user && (profile.styles.length || profile.colors.length || account.wardrobe.length));
  const orderedResponse = useMemo(() => personalizing && canPersonalize
    ? personalizeResults(response, profile, account.wardrobe) : response,
  [personalizing, canPersonalize, response, profile, account.wardrobe]);
  const frogSearch = sample && exampleResponse && stores?.length ? {
    request: { country, currency, storeIds: stores.map(({ id }) => id), requirements: demoRequirements, preferences: demoPreferences },
    response: exampleResponse,
  } : response && lastFrogSearch.current?.response === response ? lastFrogSearch.current : null;

  useEffect(() => setPersonalizing(false), [account.user?.id]);

  useEffect(() => {
    let active = true;
    listStores(new URLSearchParams({ country: 'UA' })).then(({ stores, mode = 'demo' }) => {
      if (!active) return;
      if (initialMode.current === null && mode === 'demo' && showDemoExample) {
        setQuery(demoQuery);
        setFilters(editableFilters(demoRequirements));
        setPreferences(demoPreferences);
        setSample(true);
      }
      initialMode.current = mode;
      setMode(mode);
      setStores(stores);
      const availableIds = stores.map(({ id }) => id);
      const favorites = availableIds.filter((id) => favoriteStoreIds.includes(id));
      setStoreIds(favorites.length ? favorites : availableIds);
    }).catch((failure) => {
      if (active) setStoreError(failure.message);
    });
    return () => { active = false; };
  }, [favoriteStoreIds, showDemoExample, storeRequest]);

  useEffect(() => {
    if (live || !sample || !stores?.length || !supported) return;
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
  }, [country, live, sample, stores, supported]);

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
    setDestination(event.target.value);
    setError('');
    setResponse(null);
    setSample(false);
  }

  function filtersForRequest(interpreted, photoFilters, selectedCurrency = currency) {
    const defaults = {
      ...editableFilters({ size: profile.sizes[0], audience: profile.audience }),
      budget: selectedCurrency === profile.currency ? profile.budget : ''
    };
    return mergeSearchFilters(defaults, manualFilters.current, currentOverrides.current, interpreted, photoFilters);
  }

  function changeQuery(value) {
    setQuery(value);
    if (live && value.trim() !== query.trim()) {
      currentOverrides.current.clear();
      if (reviewedQuery !== null) setFilters(filtersForRequest());
      setReviewedQuery(null);
      setReviewedRequirements({});
      setPhotoReview(null);
      setResponse(null);
    }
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
    setPhotoReview(null);
    if (live) {
      setFilters(filtersForRequest(reviewedRequirements));
      setResponse(null);
    }
  }

  function requestInterpretation(text, reference) {
    const form = new FormData();
    if (text.trim()) form.set('query', text.trim());
    if (live && currency !== 'UAH') form.set('currency', currency);
    if (reference) form.set('reference', reference);
    return interpretRequest(form);
  }

  function applyInterpretation(interpreted, reference) {
    const nextFilters = filtersForRequest(interpreted.requirements, interpreted.photoFilters);
    const nextPreferences = interpreted.preferences;
    const nextPhotoReview = reference ? {
      garment: interpreted.photoFilters?.garment,
      appearance: interpreted.photoFabric ?? null
    } : null;
    setReviewedQuery(query.trim());
    setReviewedRequirements(interpreted.requirements);
    setPhotoReview(nextPhotoReview);
    setFilters(nextFilters);
    setPreferences(nextPreferences);
    setWarnings(interpreted.warnings);
    return { nextFilters, nextPreferences, nextPhotoReview };
  }

  async function reviewRequest() {
    if (!canReview) return;
    setOperation('interpret');
    setError('');
    setWarnings([]);
    try {
      const interpreted = await requestInterpretation(query, photo);
      applyInterpretation(interpreted, photo);
      if (live) setResponse(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation('');
    }
  }

  function reviewOnEnter(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey ||
        event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) reviewRequest();
  }

  async function findMatches(event) {
    event.preventDefault();
    if (!supported || !country || !stores || operation) return;
    setError('');
    try {
      if (!live && !storeIds.length) throw new Error('Choose at least one store to search.');
      let searchFilters = filters;
      let interpretedRequirements = reviewedRequirements;
      let searchPreferences = preferences;
      let searchPhotoReview = photoReview;
      const searchQuery = query.trim();
      const photoSearch = live && !searchQuery && Boolean(photo);
      const reviewText = live && searchQuery && reviewedQuery !== searchQuery;
      const reviewPhoto = live && photo && !photoReview;
      setOperation('search');
      setPreviousSearches([]);
      setRefinementResult(null);
      setResponse(null);
      setSample(false);
      if (reviewText || reviewPhoto) {
        try {
          const interpreted = await requestInterpretation(searchQuery, photo);
          const { nextFilters, nextPreferences, nextPhotoReview } = applyInterpretation(interpreted, photo);
          searchFilters = nextFilters;
          interpretedRequirements = interpreted.requirements;
          searchPreferences = nextPreferences;
          searchPhotoReview = nextPhotoReview;
        } catch (failure) {
          if (photoSearch) throw failure;
          setWarnings([reviewText ? 'Could not review the description. Search uses the filters shown below.'
            : 'Could not review the photo. Results use your written description.']);
        }
      }
      const photoGarment = photoSearch ? searchPhotoReview?.garment : undefined;
      if (photoSearch && !photoGarment && !searchPreferences.length) {
        throw new Error('Could not identify the garment in the photo. Describe what you want to find.');
      }
      const requirements = readRequirements(searchFilters, interpretedRequirements, currentOverrides.current);
      if (!live) delete requirements.alternatives;
      if (!live) delete requirements.audience;
      if (photoGarment) requirements.garment = photoGarment;
      const preferred = [...new Set(searchPreferences.map((value) => value.toLowerCase()))];
      if (live && !searchQuery && !preferred.length && !Object.keys(requirements).length) {
        throw new Error('Describe the garment, add a reference photo, or enter a search filter.');
      }
      const payload = {
        country, currency, requirements,
        preferences: preferred,
        ...(live ? {
          query: searchQuery,
          queryReviewed: true,
          favoriteWebsites: onlyFavoriteStores ? account.websites : []
        } : { storeIds })
      };
      const request = live ? { ...payload, targetCount: cardLimit } : payload;
      const next = await searchMatches(request);
      lastFrogSearch.current = { request, response: next };
      setResponse(next);
      if (live) {
        lastLiveSearch.current = payload;
        originalSearch.current = payload;
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation('');
    }
  }

  async function findSimilar(listing, comment, search) {
    if (operation || refining.current || !response || !search) return false;
    refining.current = true;
    setOperation('refine');
    setRefinementResult(null);
    try {
      const refinedSearch = await refineSearch({
        search, originalSearch: originalSearch.current, listing, comment,
      });
      const request = { ...refinedSearch, targetCount: cardLimit };
      const next = await searchMatches(request);
      if (!next.discovery.length && !next.unconfirmed.length) {
        throw new Error(next.publicSearchIssue || 'No similar items found. Try changing your description.');
      }
      const previousSearch = { response: orderedResponse, search: lastLiveSearch.current, cardLimit };
      setPreviousSearches((previous) => [previousSearch, ...previous]);
      lastLiveSearch.current = refinedSearch;
      lastFrogSearch.current = { request, response: next };
      setResponse(next);
      setRefinementResult(comment);
      return true;
    } finally {
      refining.current = false;
      setOperation('');
    }
  }

  async function changeCardLimit(limit) {
    setCardLimit(limit);
    if (operation || !response?.canSearchMore || !lastLiveSearch.current ||
        limit <= response.discovery.length + response.unconfirmed.length + (response.similar?.length ?? 0)) return;
    setOperation('more');
    setError('');
    try {
      const request = { ...lastLiveSearch.current, targetCount: limit };
      const next = await searchMatches(request);
      lastFrogSearch.current = { request, response: next };
      setResponse(next);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation('');
    }
  }

  function changeFilter(key, value) {
    manualFilters.current[key] = value;
    currentOverrides.current.add(key);
    setFilters((current) => ({ ...current, [key]: value }));
    if (live) setResponse(null);
  }

  function filterField(key, label, options = {}) {
    return (
      <label className={styles.field}>
        <span>{label}</span>
        <input
          {...options}
          value={filters[key]}
          onChange={(event) => changeFilter(key, event.target.value)}
        />
      </label>
    );
  }

  return (
    <div className={styles.workspace} id="search">
      <section className={styles.panel} aria-labelledby="request-title">
        <div className={styles.heading}>
          <span className={styles.sectionIcon}><SlidersHorizontal size={20} strokeWidth={1.5} aria-hidden /></span>
          <h2 id="request-title" tabIndex={-1} ref={filtersHeading}>Your search</h2>
        </div>
        <form onSubmit={findMatches}>
          <fieldset className={styles.formFields} disabled={Boolean(operation)} aria-label="Search options">
            <div className={styles.requestFields}>
              <div className={styles.queryField}>
                <label className={styles.field}>
                  <span>What are you looking for?</span>
                  <textarea rows={2} value={query} onChange={(event) => changeQuery(event.target.value)}
                    onKeyDown={reviewOnEnter} enterKeyHint="done" maxLength={live ? 2000 : undefined}
                    placeholder="Describe the garment you want" />
                </label>
                {mode === 'demo' && query !== demoQuery && (
                  <button className={styles.textButton} type="button" onClick={() => changeQuery(demoQuery)}>Use example query</button>
                )}
              </div>
              <div className={styles.requestActions}>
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

                {live && photo && photoReview && !photoReview.appearance && (
                  <p className={styles.hint} role="status">Fabric appearance is unclear in this photo.</p>
                )}

                <button type="button" className={styles.secondaryButton} onClick={reviewRequest}
                  disabled={!canReview}>
                  {operation === 'interpret' ? 'Reviewing request…' : 'Review request'}
                </button>
              </div>
            </div>

            <div className={styles.searchSettings}>
              <label className={styles.field}>
                <span>Deliver to</span>
                <CountryInput value={destination} onChange={changeCountry}
                  aria-describedby={demoDestinationUnavailable ? 'destination-message' : undefined} />
              </label>
              <label className={styles.field}>
                <span>Currency</span>
                <select value={currency} onChange={(event) => {
                  const next = event.target.value;
                  setCurrency(next);
                  delete manualFilters.current.budget;
                  currentOverrides.current.delete('budget');
                  if (live) {
                    setReviewedQuery(null);
                    setReviewedRequirements({});
                    setPhotoReview(null);
                    setFilters(filtersForRequest(undefined, undefined, next));
                  } else {
                    setFilters((current) => ({ ...current, budget: next === profile.currency ? profile.budget : '' }));
                  }
                  setError('');
                  setResponse(null);
                  setSample(false);
                }}>
                  {currencies.map((code) => <option key={code}>{code}</option>)}
                </select>
              </label>
              <div className={styles.storeSettings}>
                {demoDestinationUnavailable && <div id="destination-message"><Feedback>{unsupportedDestination}</Feedback></div>}
                {mode === 'demo' && currency !== 'UAH' && <Feedback>Choose UAH to search the demo catalog.</Feedback>}
                {profile.city && country === profile.country && (
                  <a href={nearbyUrl(profile.city, country)} target="_blank" rel="noopener noreferrer">
                    Find clothing stores near {profile.city} on Maps
                  </a>
                )}

                {!stores && !storeError && <p role="status" className={styles.hint}>Loading search…</p>}
                {storeError && (
                  <div>
                    <Feedback error>{storeError}</Feedback>
                    <button type="button" className={styles.textButton} onClick={() => {
                      setStoreError('');
                      setStoreRequest((request) => request + 1);
                    }}>Retry loading stores</button>
                  </div>
                )}
                {live && stores && account.websites.length > 0 && (
                  <label className={styles.storeOption}>
                    <input type="checkbox" checked={onlyFavoriteStores} onChange={(event) => {
                      setOnlyFavoriteStores(event.target.checked);
                      setResponse(null);
                    }} />
                    Search only favorite stores
                  </label>
                )}
                {mode === 'demo' && (
                  <fieldset className={styles.storeField} disabled={!supported}>
                    <legend>Stores to search</legend>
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
                )}
              </div>
            </div>

            <fieldset className={styles.filterField}>
              <legend>Required filters</legend>
              <p className={styles.hint}>{live
                ? 'Find matches applies your description and these filters. Edits made for this request take priority.'
                : 'Review your request to fill these in, or set them directly.'}</p>
              <div className={styles.filterGrid}>
                {live && (
                  <label className={styles.field}>
                    <span>Department</span>
                    <select value={filters.audience} onChange={(event) => changeFilter('audience', event.target.value)}>
                      <option value="">Any</option>
                      {departments.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                )}
                {filterField('size', 'Size', { placeholder: 'Any size', list: profile.sizes.length ? 'usual-sizes' : undefined })}
                {profile.sizes.length > 0 && <datalist id="usual-sizes">
                  {profile.sizes.map((size) => <option key={size} value={size} />)}
                </datalist>}
                {filterField('color', 'Color', { placeholder: live ? 'Any color, or red or white' : 'Any color' })}
                <SearchBudgetFrog request={frogSearch?.request} response={frogSearch?.response} budget={filters.budget} currency={currency}>
                  {filterField('budget', `Max. price (${currency})`, { inputMode: 'decimal', placeholder: 'No limit' })}
                </SearchBudgetFrog>
                {filterField('fiber', 'Fiber', { placeholder: 'Any fiber' })}
                {filterField('percent', 'Minimum fiber (%)', { type: 'number', min: 0, max: 100, step: 'any', placeholder: '0–100' })}
              </div>
              {live && (
                <div className={styles.filterDetails}>
                  {filterField('appearance', 'Fabric appearance (search hint)', { placeholder: 'Any texture', maxLength: 50 })}
                  {filterField('features', 'Required details', { placeholder: 'Sparkle, embroidery, or another detail', maxLength: 250 })}
                </div>
              )}
              {live && filters.fiber.trim().toLowerCase() === 'denim' && (
                <p className={styles.hint}>Denim is a fabric. Use a fiber such as cotton for a percentage requirement.</p>
              )}
              {preferences.length > 0 && (!live || !photo) && <p className={styles.hint}>Request preferences · {preferences.join(', ')}</p>}
              {warnings.length > 0 && <Feedback>{warnings.join(' ')}</Feedback>}
            </fieldset>

            {account.user && <label className={styles.personalize}>
              <input type="checkbox" checked={personalizing && canPersonalize} disabled={!canPersonalize}
                onChange={(event) => setPersonalizing(event.target.checked)} />
              Use my wardrobe and style preferences
            </label>}
            {error && <Feedback error>{error}</Feedback>}
            <button type="submit" className={styles.primaryButton} disabled={!supported || !stores || (!live && !stores.length)}>
              {operation === 'search' ? 'Finding matches…' : 'Find matches'}
              <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </fieldset>
        </form>
        <p className={styles.srOnly} role="status">{operation === 'interpret' ? 'Reviewing request.' : ''}</p>
      </section>
      <Results headingRef={resultsHeading} response={sample ? exampleResponse : orderedResponse} sample={sample}
        loading={operation === 'search' || operation === 'more'} loadingMore={operation === 'more'}
        cardLimit={cardLimit} onCardLimitChange={changeCardLimit} busy={Boolean(operation)}
        live={live} unavailableMessage={demoDestinationUnavailable
          ? 'Choose a supported destination to see matches.'
          : mode === 'demo' && currency !== 'UAH' ? 'Choose UAH to see matches.' : ''}
        currency={currency} filtersHeadingRef={filtersHeading}
        onRefine={findSimilar} refining={operation === 'refine'} search={lastLiveSearch.current}
        previousSearches={previousSearches} refinementResult={refinementResult} />
    </div>
  );
}
