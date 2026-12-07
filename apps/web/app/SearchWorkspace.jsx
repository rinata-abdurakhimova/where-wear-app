'use client';

import { useInterface } from '../lib/interface-provider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, ImagePlus, SlidersHorizontal, Store, X } from 'lucide-react';
import { currencyForCountry, isShoppingCurrency, shoppingCurrencies } from '../../../packages/geo/currencies';
import { personalizeResults, wardrobeSearchColor } from '../../../packages/ai/src/wardrobe';
import { useCatalogBudgetCurrency } from '../features/monthly-frog/MonthlyBudget';
import { accountCurrency, countryCode, countryName, defaultProfile, departments, nearbyUrl, profileBudget, readBudget, splitList } from '../lib/account-fields';
import { useAccount } from '../lib/account-provider';
import {
  demoPreferences, demoQuery, demoRequirements, interpretRequest,
  listStores, maxPhotoBytes, photoTypes, refineSearch, searchMatches, unsupportedDestination,
} from '../lib/search-client';
import { editableFilters, mergeSearchFilters } from '../lib/search-filters';
import CountryInput from './CountryInput';
import Results from './Results';
import styles from './SearchWorkspace.module.scss';

const searchTargetCount = 40;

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
  const { t } = useInterface();
  const account = useAccount();
  if (!account) return <p role="status">{t('Loading search…')}</p>;
  return <SearchForm account={account} />;
}

function SearchForm({ account }) {
  const { t, locale, browserLocale } = useInterface();
  const profile = account.profile ?? defaultProfile;
  const [showDemoExample] = useState(() => !account.profile && !account.storeIds.length && !account.websites.length);
  const [destination, setDestination] = useState(null);
  const country = destination === null ? profile.country : countryCode(destination, locale);
  const [sessionCurrency, setCurrency] = useState(null);
  const [query, setQuery] = useState('');
  const [stores, setStores] = useState(null);
  const [mode, setMode] = useState(null);
  const validCurrency = sessionCurrency === null || isShoppingCurrency(sessionCurrency);
  const currency = isShoppingCurrency(sessionCurrency) ? sessionCurrency : (mode === 'demo' ? 'UAH' : accountCurrency(
    account.profile, browserLocale, destination === null ? account.profile?.country : country,
  ));
  const [favoriteStoreIds] = useState(account.storeIds);
  const [onlyFavoriteStores, setOnlyFavoriteStores] = useState(true);
  const [storeIds, setStoreIds] = useState([]);
  const [storeError, setStoreError] = useState('');
  const [storeRequest, setStoreRequest] = useState(0);
  const [filters, setFilters] = useState(() => ({
    ...editableFilters({ size: profile.sizes[0], audience: profile.audience }), budget: profileBudget(profile, currency),
  }));
  const [personalizing, setPersonalizing] = useState(false);
  const [preferences, setPreferences] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [reviewedQuery, setReviewedQuery] = useState(null);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [reviewedRequirements, setReviewedRequirements] = useState({});
  const [photo, setPhoto] = useState(null);
  const [photoReview, setPhotoReview] = useState(null);
  const [preview, setPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [response, setResponse] = useState(null);
  const [previousSearches, setPreviousSearches] = useState([]);
  const [refinementResult, setRefinementResult] = useState(null);
  const [cardLimit, setCardLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [exampleResponse, setExampleResponse] = useState(null);
  const [sample, setSample] = useState(false);
  const [operation, setOperation] = useState('');
  const [error, setError] = useState('');
  const filtersHeading = useRef(null);
  const resultsHeading = useRef(null);
  const lastLiveSearch = useRef(null);
  const originalSearch = useRef(null);
  const refining = useRef(false);
  const manualFilters = useRef({});
  const currentOverrides = useRef(new Set());
  const initialMode = useRef(null);
  const previousCurrency = useRef(currency);
  const lastCountry = useRef(profile.country);
  const live = mode === 'live';
  const exampleQuery = t('Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.');
  const supported = (live && validCurrency) || (mode === 'demo' && country === 'UA' && currency === 'UAH');
  useCatalogBudgetCurrency(supported ? currency : null);
  const canReview = supported && Boolean(country) && stores !== null && Boolean(query.trim() || photo) && !operation;
  const demoDestinationUnavailable = mode === 'demo' && Boolean(country) && country !== 'UA';
  const canPersonalize = Boolean(account.user && (profile.styles.length || profile.colors.length || account.wardrobe.length));
  const orderedResponse = useMemo(() => personalizing && canPersonalize
    ? personalizeResults(response, profile, account.wardrobe) : response,
  [personalizing, canPersonalize, response, profile, account.wardrobe]);

  useEffect(() => setPersonalizing(false), [account.user?.id]);

  useEffect(() => {
    if (operation || previousCurrency.current === currency) return;
    previousCurrency.current = currency;
    if (sample && mode === 'demo' && sessionCurrency === null) return;
    delete manualFilters.current.budget;
    currentOverrides.current.delete('budget');
    if (live) {
      setReviewedQuery(null);
      setCatalogQuery('');
      setReviewedRequirements({});
      setPhotoReview(null);
      setWarnings([]);
      setFilters(filtersForRequest());
    } else {
      setFilters((current) => ({ ...current, budget: profileBudget(profile, currency) }));
    }
    setError('');
    setResponse(null);
    setSample(false);
  }, [currency, live, mode, operation, profile, sample, sessionCurrency]);

  useEffect(() => {
    let active = true;
    listStores(new URLSearchParams({ country: 'UA' })).then(({ stores, mode = 'demo' }) => {
      if (!active) return;
      if (initialMode.current === null && mode === 'demo' && showDemoExample) {
        setQuery(exampleQuery);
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
  }, [exampleQuery, favoriteStoreIds, showDemoExample, storeRequest]);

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
    const value = event.target.value;
    const selected = countryCode(value, locale);
    setDestination(value);
    if (selected && selected !== lastCountry.current) {
      lastCountry.current = selected;
      setCurrency(mode === 'demo' ? 'UAH' : currencyForCountry(selected) ?? '');
    }
    setError('');
    setResponse(null);
    setSample(false);
  }

  function filtersForRequest(interpreted, photoFilters) {
    const defaults = {
      ...editableFilters({ size: profile.sizes[0], audience: profile.audience }),
      budget: profileBudget(profile, currency),
    };
    return mergeSearchFilters(defaults, manualFilters.current, currentOverrides.current, interpreted, photoFilters);
  }

  function changeQuery(value) {
    setQuery(value);
    if (live && value.trim() !== query.trim()) {
      currentOverrides.current.clear();
      if (reviewedQuery !== null) setFilters(filtersForRequest());
      setReviewedQuery(null);
      setCatalogQuery('');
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
    if (text.trim()) form.set('query', !live && text === exampleQuery ? demoQuery : text.trim());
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
    setCatalogQuery(interpreted.catalogQuery ?? '');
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
      let reviewedCatalogQuery = reviewedQuery === searchQuery ? catalogQuery : '';
      const photoSearch = live && !searchQuery && Boolean(photo);
      const reviewText = live && searchQuery && reviewedQuery !== searchQuery;
      const reviewPhoto = live && photo && !photoReview;
      setOperation('search');
      setPreviousSearches([]);
      setRefinementResult(null);
      setPage(1);
      setResponse(null);
      setSample(false);
      if (reviewText || reviewPhoto) {
        try {
          const interpreted = await requestInterpretation(searchQuery, photo);
          reviewedCatalogQuery = interpreted.catalogQuery ?? '';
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
      const preferredColor = live && personalizing && canPersonalize && !requirements.color && !requirements.alternatives?.length
        ? wardrobeSearchColor(searchQuery, requirements.garment, account.wardrobe) : undefined;
      if (live && !searchQuery && !preferred.length && !Object.keys(requirements).length) {
        throw new Error('Describe the garment, add a reference photo, or enter a search filter.');
      }
      const payload = {
        country, currency, requirements,
        preferences: preferred,
        ...(live ? {
          query: reviewedCatalogQuery || searchQuery,
          queryReviewed: true,
          favoriteWebsites: onlyFavoriteStores ? account.websites : [],
          ...(preferredColor && { preferredColor })
        } : { storeIds })
      };
      setResponse(await searchMatches(live ? { ...payload, targetCount: searchTargetCount } : payload));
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
      const next = await searchMatches({ ...refinedSearch, targetCount: searchTargetCount });
      if (!next.discovery.length && !next.unconfirmed.length) {
        throw new Error(next.publicSearchIssue || 'No similar items found. Try changing your description.');
      }
      const previousSearch = { response: orderedResponse, search: lastLiveSearch.current, cardLimit, page };
      setPreviousSearches((previous) => [previousSearch, ...previous]);
      lastLiveSearch.current = refinedSearch;
      setPage(1);
      setResponse(next);
      setRefinementResult(comment);
      return true;
    } finally {
      refining.current = false;
      setOperation('');
    }
  }

  function changeCardLimit(limit) {
    setCardLimit(limit);
    setPage(1);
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
          <h2 id="request-title" tabIndex={-1} ref={filtersHeading}>{t('Your search')}</h2>
        </div>
        <form onSubmit={findMatches}>
          <fieldset className={styles.formFields} disabled={Boolean(operation)} aria-label={t('Search options')}>
            <div className={styles.requestFields}>
              <div className={styles.queryField}>
                <label className={styles.field}>
                  <span>{t('What are you looking for?')}</span>
                  <textarea rows={2} value={query} onChange={(event) => changeQuery(event.target.value)}
                    onKeyDown={reviewOnEnter} enterKeyHint="done" maxLength={live ? 2000 : undefined}
                    placeholder={t('Describe the garment you want')} />
                </label>
                {mode === 'demo' && query !== exampleQuery && (
                  <button className={styles.textButton} type="button" onClick={() => changeQuery(exampleQuery)}>{t('Use example query')}</button>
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
                    <span>{photo ? t('Replace reference photo') : t('Add a reference photo')}</span>
                    <span className={styles.optional}>{t('Optional')}</span>
                  </label>
                  <p id="photo-limit" className={styles.hint}>{t('JPEG, PNG or WebP · up to 5 MiB')}</p>
                  {photo && (
                    <div className={styles.preview}>
                      {preview && <img src={preview} alt={t('Reference photo preview')} onError={() => {
                        changePhoto(null);
                        setPhotoError('This image could not be previewed. Choose a different file.');
                      }} />}
                      <span>{photo.name}</span>
                      <button type="button" className={styles.iconButton} aria-label={t('Remove reference photo')}
                        onClick={() => changePhoto(null)}><X size={18} strokeWidth={1.5} aria-hidden /></button>
                    </div>
                  )}
                  {photoError && <Feedback error>{t(photoError)}</Feedback>}
                </div>

                {live && photo && photoReview && !photoReview.appearance && (
                  <p className={styles.hint} role="status">{t('Fabric appearance is unclear in this photo.')}</p>
                )}

                <button type="button" className={styles.secondaryButton} onClick={reviewRequest}
                  disabled={!canReview}>
                  {operation === 'interpret' ? t('Reviewing request…') : t('Review request')}
                </button>
              </div>
            </div>

            <div className={styles.searchSettings}>
              <label className={styles.field}>
                <span>{t('Deliver to')}</span>
                <CountryInput value={destination ?? countryName(profile.country, locale)} onChange={changeCountry}
                  aria-describedby={demoDestinationUnavailable ? 'destination-message' : undefined} />
              </label>
              <label className={styles.field}>
                <span>{t('Currency')}</span>
                <input name="currency" list="search-currencies" maxLength={3} autoComplete="off"
                  autoCapitalize="characters" spellCheck={false} required value={sessionCurrency ?? currency}
                  aria-invalid={!validCurrency} disabled={Boolean(operation)}
                  onChange={(event) => setCurrency(event.target.value.trim().toUpperCase())} />
                <datalist id="search-currencies">
                  {shoppingCurrencies.map((code) => <option value={code} key={code} />)}
                </datalist>
              </label>
              <div className={styles.storeSettings}>
                {demoDestinationUnavailable && <div id="destination-message"><Feedback>{t(unsupportedDestination)}</Feedback></div>}
                {live && !validCurrency && <Feedback>{t('Enter a valid three-letter currency code, such as EUR.')}</Feedback>}
                {mode === 'demo' && currency !== 'UAH' && <Feedback>{t('Choose UAH to search the demo catalog.')}</Feedback>}
                {profile.city && country === profile.country && (
                  <a href={nearbyUrl(profile.city, country)} target="_blank" rel="noopener noreferrer">
                    {t('Find clothing stores near {city} on Maps', { city: profile.city })}
                  </a>
                )}

                {!stores && !storeError && <p role="status" className={styles.hint}>{t('Loading search…')}</p>}
                {storeError && (
                  <div>
                    <Feedback error>{t(storeError)}</Feedback>
                    <button type="button" className={styles.textButton} onClick={() => {
                      setStoreError('');
                      setStoreRequest((request) => request + 1);
                    }}>{t('Retry loading stores')}</button>
                  </div>
                )}
                {live && stores && account.websites.length > 0 && (
                  <label className={styles.storeOption}>
                    <input type="checkbox" checked={onlyFavoriteStores} onChange={(event) => {
                      setOnlyFavoriteStores(event.target.checked);
                      setResponse(null);
                    }} />
                    {t('Search only favorite stores')}
                  </label>
                )}
                {mode === 'demo' && (
                  <fieldset className={styles.storeField} disabled={!supported}>
                    <legend>{t('Stores to search')}</legend>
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
              <legend>{t('Required filters')}</legend>
              <p className={styles.hint}>{live
                ? t('Find matches applies your description and these filters. Edits made for this request take priority.')
                : t('Review your request to fill these in, or set them directly.')}</p>
              <div className={styles.filterGrid}>
                {live && (
                  <label className={styles.field}>
                    <span>{t('Department')}</span>
                    <select value={filters.audience} onChange={(event) => changeFilter('audience', event.target.value)}>
                      <option value="">{t('Any')}</option>
                      {departments.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                    </select>
                  </label>
                )}
                {filterField('size', t('Size'), { placeholder: t('Any size'), list: profile.sizes.length ? 'usual-sizes' : undefined })}
                {profile.sizes.length > 0 && <datalist id="usual-sizes">
                  {profile.sizes.map((size) => <option key={size} value={size} />)}
                </datalist>}
                {filterField('color', t('Color'), { placeholder: live ? t('Any color, or red or white') : t('Any color') })}
                {filterField('budget', t('Max. price ({currency})', { currency }), { inputMode: 'decimal', placeholder: t('No limit') })}
                {filterField('fiber', t('Fiber'), { placeholder: t('Any fiber') })}
                {filterField('percent', t('Minimum fiber (%)'), { type: 'number', min: 0, max: 100, step: 'any', placeholder: '0–100' })}
              </div>
              {live && (
                <div className={styles.filterDetails}>
                  {filterField('appearance', t('Fabric appearance (search hint)'), { placeholder: t('Any texture'), maxLength: 50 })}
                  {filterField('features', t('Required details'), { placeholder: t('Sparkle, embroidery, or another detail'), maxLength: 250 })}
                </div>
              )}
              {live && filters.fiber.trim().toLowerCase() === 'denim' && (
                <p className={styles.hint}>{t('Denim is a fabric. Use a fiber such as cotton for a percentage requirement.')}</p>
              )}
              {preferences.length > 0 && (!live || !photo) && <p className={styles.hint}>{t('Request preferences · {preferences}', {
                preferences: new Intl.ListFormat(locale).format(preferences.map((preference) => t(preference))),
              })}</p>}
              {warnings.length > 0 && <Feedback>{warnings.map((warning) => {
                const budget = /^Use ([A-Z]{3}) for the budget\. Currency is not converted\.$/u.exec(warning);
                return budget ? t('Use {currency} for the budget. Currency is not converted.', { currency: budget[1] }) : t(warning);
              }).join(' ')}</Feedback>}
            </fieldset>

            {account.user && <label className={styles.personalize}>
              <input type="checkbox" checked={personalizing && canPersonalize} disabled={!canPersonalize}
                onChange={(event) => {
                  setPersonalizing(event.target.checked);
                  setPage(1);
                }} />
              {t('Use my wardrobe and style preferences')}
            </label>}
            {error && <Feedback error>{t(error)}</Feedback>}
            <button type="submit" className={styles.primaryButton} disabled={!supported || !stores || (!live && !stores.length)}>
              {operation === 'search' ? t('Finding matches…') : t('Find matches')}
              <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </fieldset>
        </form>
        <p className={styles.srOnly} role="status">{operation === 'interpret' ? t('Reviewing request.') : ''}</p>
      </section>
      <Results headingRef={resultsHeading} response={sample ? exampleResponse : orderedResponse} sample={sample}
        loading={operation === 'search'} cardLimit={cardLimit} onCardLimitChange={changeCardLimit}
        page={page} onPageChange={setPage} busy={Boolean(operation)}
        live={live} unavailableMessage={demoDestinationUnavailable
          ? t('Choose a supported destination to see matches.')
          : mode === 'demo' && currency !== 'UAH' ? t('Choose UAH to see matches.') : ''}
        currency={currency} filtersHeadingRef={filtersHeading}
        onRefine={findSimilar} refining={operation === 'refine'} search={lastLiveSearch.current}
        previousSearches={previousSearches} refinementResult={refinementResult} />
    </div>
  );
}
