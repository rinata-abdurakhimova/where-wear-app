import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, BadgeCheck, CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, LoaderCircle, Search, Shirt } from 'lucide-react';
import PurchaseButton from '../features/purchases/PurchaseButton';
import catalog from '../fixtures/catalog.json';
import { favoriteSnapshot } from '../lib/favorites';
import { describeAlternatives } from '../lib/search-filters';
import { formatDate, formatPrice } from '../lib/format';
import CardsPerRow, { useCardColumns } from './CardsPerRow';
import FavoriteButton from './FavoriteButton';
import PriceComparison from './PriceComparison';
import styles from './Results.module.scss';

const exclusionLabels = {
  stock: 'Unavailable stock',
  size: 'Size outside your filters',
  color: 'Color outside your filters',
  budget: 'Over budget',
  fabric: 'Fabric outside your filters',
  delivery_unavailable: 'Delivery unavailable',
  delivery_unknown: 'Delivery unverified',
};

const demoListings = new Map(catalog.variants.map(({ result }) => [result.variantId, result]));
const demoSource = /^https:\/\/demo-store-[ab]\.example\.com\//;

function demoEvidenceLink(evidence, localEvidence) {
  if (!localEvidence || !demoSource.test(evidence?.sourceUrl)) return evidence;
  return { ...evidence, sourceUrl: localEvidence.sourceUrl };
}

function displayListing(result) {
  const local = demoListings.get(result.variantId);
  if (!local || !demoSource.test(result.productUrl)) return result;
  return {
    ...result,
    productUrl: local.productUrl,
    imageUrl: result.imageUrl ?? local.imageUrl,
    sizeEvidence: demoEvidenceLink(result.sizeEvidence, local.sizeEvidence),
    compositionEvidence: demoEvidenceLink(result.compositionEvidence, local.compositionEvidence),
    deliveryEvidence: demoEvidenceLink(result.deliveryEvidence, local.deliveryEvidence),
  };
}

function Evidence({ label, evidence }) {
  if (!evidence) return null;
  return (
    <li>
      <a href={evidence.sourceUrl} target="_blank" rel="noopener noreferrer"
        aria-label={`${label} evidence (opens in a new tab)`}>
        {label}<ArrowUpRight size={13} strokeWidth={1.5} aria-hidden />
      </a>
      <span>Checked <time dateTime={evidence.checkedAt}>{formatDate(evidence.checkedAt)}</time></span>
    </li>
  );
}

function demoCardId({ variantId }) {
  return `demo-product-${encodeURIComponent(variantId)}`;
}

function liveCardId({ id, url }) {
  return `live-product-${encodeURIComponent(id ?? url)}`;
}

function ComparisonToggle({ item, comparison }) {
  const selected = comparison.selectedIds.has(item.id);
  const unavailable = !Number.isSafeInteger(item.priceMinor) || item.priceMinor < 0 ? 'No price to compare'
    : item.currency !== comparison.currency ? `Use ${item.currency} to compare` : '';
  const label = selected ? 'Remove from comparison' : 'Add to comparison';
  return (
    <button className={styles.compare} type="button" aria-pressed={selected} disabled={Boolean(unavailable) && !selected}
      aria-label={`${selected ? label : unavailable || label}: ${item.title}${item.variant ? `, ${item.variant}` : ''}`}
      onClick={() => comparison.setSelected(item, !selected)}>
      <ChartNoAxesColumn size={17} aria-hidden />
      {selected ? label : unavailable || label}
    </button>
  );
}

export function ProductCard({ result, comparison, purchaseReceipt }) {
  const composition = result.composition?.map(({ fiber, percent }) => `${percent}% ${fiber}`).join(', ');
  const cardId = comparison ? demoCardId(result) : undefined;
  const snapshot = favoriteSnapshot(result, 'demo');
  return (
    <article className={styles.card} id={cardId} tabIndex={comparison ? -1 : undefined} aria-label={result.title}>
      <div className={styles.cardTop}>
        <div className={styles.photo}>
          {result.imageUrl ? (
            <img src={result.imageUrl} alt={`${result.title} in ${result.color}`} width="840" height="840" />
          ) : <Shirt size={38} strokeWidth={1.5} aria-hidden />}
        </div>
        <div className={styles.productInfo}>
          <span className={styles.shipBadge}><BadgeCheck size={16} strokeWidth={1.5} aria-hidden /> Ships to Ukraine</span>
          <p className={styles.storeName}>{result.storeName}</p>
          <h3>{result.title}</h3>
          <p className={styles.price}>{Number.isSafeInteger(result.priceMinor) && result.currency
            ? formatPrice(result.priceMinor, result.currency) : 'Price unavailable'}</p>
          {purchaseReceipt ?? <PurchaseButton snapshot={snapshot} card={{ mode: 'demo', listing: result }} />}
          {result.detail && <p className={styles.matchNote}>{result.detail}</p>}
          <dl className={styles.specs}>
            {result.size && <div><dt>Size</dt><dd>{result.size}</dd></div>}
            {result.color && <div><dt>Color</dt><dd className={styles.color}>{result.color}</dd></div>}
            <div><dt>Material</dt><dd>{composition || 'Undocumented'}</dd></div>
          </dl>
          {result.sizeChartUrl && <a href={result.sizeChartUrl}>Size chart</a>}
        </div>
      </div>
      <div className={styles.cardBottom}>
        {(result.sizeEvidence || result.compositionEvidence || result.deliveryEvidence) && <>
          <h4>Listing evidence</h4>
          <ul className={styles.evidence}>
            <Evidence label="Size and stock" evidence={result.sizeEvidence} />
            <Evidence label="Composition" evidence={result.compositionEvidence} />
            <Evidence label="Delivery policy" evidence={result.deliveryEvidence} />
          </ul>
        </>}
        <a className={styles.retailer} href={result.productUrl} target="_blank" rel="noopener noreferrer"
          aria-label="View demo retailer listing (opens in a new tab)">
          View demo retailer listing<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
        </a>
        <FavoriteButton snapshot={snapshot} />
        {comparison && <ComparisonToggle comparison={comparison} item={{
          id: cardId, title: result.title, variant: `Size ${result.size}, ${result.color}`, storeName: result.storeName,
          url: result.productUrl, priceMinor: result.priceMinor, currency: result.currency,
        }} />}
      </div>
    </article>
  );
}

const unconfirmedLabels = {
  stock: 'stock', size: 'size', color: 'color', variant: 'size and color on the same variant',
  fabric: 'fabric composition', budget: 'price', price: 'price', photo: 'product photo',
  features: 'requested details', delivery: 'delivery', audience: 'department', referenceCut: 'reference cut'
};

const audienceLabels = { women: 'Women', men: 'Men', kids: 'Kids', unisex: 'Unisex' };
const matchLabels = { confirmed: 'Confirmed match', possible: 'Details unconfirmed', similar: 'Differs from your filters' };

function ListingPhoto({ sources, title }) {
  const [index, setIndex] = useState(0);
  const source = sources[index];
  return source ? <img key={source} src={source} alt={title} width="520" height="520" loading="lazy"
    referrerPolicy="no-referrer" onError={() => setIndex(index + 1)} /> : <Shirt size={38} strokeWidth={1.5} aria-hidden />;
}

function RefineListing({ onRefine, busy, title }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy || !comment.trim()) return;
    setPending(true);
    setError('');
    try {
      if (await onRefine(comment.trim())) {
        setComment('');
        setOpen(false);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.refinement}>
      <button type="button" className={styles.refineButton} aria-expanded={open}
        onClick={() => setOpen(!open)} disabled={busy}>
        Find similar with changes
      </button>
      {open && (
        <form onSubmit={submit} aria-label={`Find items similar to ${title}`}>
          <label>
            What would you change?
            <textarea autoFocus value={comment} onChange={(event) => setComment(event.target.value)}
              placeholder="For example, all black with a smaller neckline" rows={3} maxLength={500}
              required disabled={busy} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className={styles.refineButton} disabled={busy || !comment.trim()}>
            {pending ? 'Searching…' : 'Find similar'}
          </button>
        </form>
      )}
    </div>
  );
}

export function LiveListing({ listing, match, destination, requestedFeatures = [], comparison, onRefine, busy, action, purchaseReceipt }) {
  const { title, storeName, url, imageUrl, price, sizes = [], colors = [], material, features = [], inStock, deliveryCountry,
    delivery, audience, seller, affiliate, checkedAt, stale, unconfirmedFields, similarReason, googleShopping, stockSource } = listing;
  const sources = [...new Set([imageUrl, ...(listing.imageUrls ?? [])].filter(Boolean))];
  const country = deliveryCountry ?? destination;
  const region = country ? new Intl.DisplayNames('en', { type: 'region' }).of(country) : 'your destination';
  const ships = delivery?.status === 'confirmed' || Boolean(deliveryCountry);
  const shippingMethod = delivery?.carrier && (delivery.businessDays
    ? `${delivery.carrier}, ${delivery.businessDays} business ${delivery.businessDays === '1' ? 'day' : 'days'}` : delivery.carrier);
  const checks = [...new Set((unconfirmedFields ?? []).flatMap((field) => {
    if (field === 'features') return (listing.requestedFeatures ?? requestedFeatures).filter((feature) => !features.includes(feature));
    if (field === 'size' && sizes.includes('One size')) return ['one-size fit'];
    return unconfirmedLabels[field] ?? [];
  }))];
  const stockLabel = stockSource === 'google' ? 'Listed in stock on Google'
    : checkedAt ? 'Offer listed in stock' : 'Product listed in stock';
  const cardId = liveCardId(listing);
  const snapshot = favoriteSnapshot(listing, 'live');
  const Title = purchaseReceipt ? 'h3' : 'h4';
  return (
    <article className={styles.card} id={cardId} tabIndex={-1} aria-label={title}>
      <div className={styles.cardTop}>
        <div className={styles.photo}>
          <ListingPhoto key={JSON.stringify(sources)} sources={sources} title={title} />
        </div>
        <div className={styles.productInfo}>
          {matchLabels[match] && <span className={match === 'confirmed' ? styles.shipBadge : styles.matchBadge}>{matchLabels[match]}</span>}
          <p className={styles.storeName}>{storeName}{seller && ` · ${seller}`}</p>
          <Title>{title}</Title>
          <p className={styles.price}>{price ? (
            <>{price.startingAt ? 'From ' : ''}{new Intl.NumberFormat('en', {
              style: 'currency', currency: price.currency, currencyDisplay: 'code',
            }).format(price.amount)}</>
          ) : stale ? 'Price needs verification' : 'Price unavailable'}</p>
          {purchaseReceipt ?? <PurchaseButton snapshot={snapshot} card={{ mode: 'live', listing, match, destination, requestedFeatures }} />}
          {(similarReason || checks.length > 0) && (
            <div className={styles.matchNote}>
              {similarReason && <span>{similarReason}</span>}
              {checks.length > 0 && <span>Could not verify {checks.join(', ')}.</span>}
            </div>
          )}
          {listing.matchedTraits?.length > 0 && <p className={styles.matchNote}>Listing mentions {listing.matchedTraits.join(', ')}</p>}
          <dl className={styles.specs}>
            {audience && <div><dt>Department</dt><dd>{audienceLabels[audience]}</dd></div>}
            <div><dt>Sizes listed</dt><dd>{sizes.join(', ') || 'Unconfirmed'}</dd></div>
            <div><dt>Colors listed</dt><dd className={styles.color}>{colors.join(', ') || 'Unconfirmed'}</dd></div>
            <div><dt>Material</dt><dd>{material || 'Unconfirmed'}</dd></div>
            {features.length > 0 && <div><dt>Requested details</dt><dd>{features.join(', ')}</dd></div>}
            <div><dt>Stock</dt><dd>{inStock ? stockLabel : 'Unconfirmed'}</dd></div>
            <div><dt>Delivery</dt><dd>{ships ? `Ships to ${region}`
              : delivery?.status === 'unavailable' ? `Does not ship to ${region}` : `Delivery to ${region} unverified`}
              {shippingMethod && <><br />{shippingMethod}</>}</dd></div>
          </dl>
        </div>
      </div>
      <div className={styles.cardBottom}>
        {delivery?.sourceUrl && delivery.scope !== 'feed' && (
          <p><a href={delivery.sourceUrl} target="_blank" rel="noopener noreferrer">
            {delivery.scope === 'product' ? 'Product delivery details' : 'Retailer delivery policy'}
          </a></p>
        )}
        {checkedAt && (
          <p className={styles.snapshot}>Catalog checked <time dateTime={checkedAt}>{formatDate(checkedAt)}</time></p>
        )}
        <div className={styles.cardActions}>
          <a className={styles.retailer} href={url} target="_blank" rel="noopener noreferrer">
            {googleShopping ? 'View on Google Shopping' : `View product at ${storeName}`}
            {affiliate && ' (partner link)'}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
          </a>
          {action}
          {comparison && <ComparisonToggle comparison={comparison} item={{
            id: cardId, title, storeName: seller ? `${storeName} · ${seller}` : storeName, url,
            priceMinor: price ? Math.round(price.amount * 100) : undefined, currency: price?.currency,
            startingAt: price?.startingAt,
          }} />}
          <FavoriteButton snapshot={snapshot} />
        </div>
        {onRefine && <RefineListing title={title} onRefine={onRefine} busy={busy} />}
      </div>
    </article>
  );
}

export function liveCards(response, cardLimit = Infinity) {
  const discovery = response.discovery.slice(0, cardLimit);
  const unconfirmed = (response.unconfirmed ?? []).slice(0, cardLimit - discovery.length);
  const similar = (response.similar ?? []).slice(0, cardLimit - discovery.length - unconfirmed.length);
  return [
    ...discovery.map((listing) => ({ listing, match: 'confirmed' })),
    ...unconfirmed.map((listing) => ({ listing, match: 'possible' })),
    ...similar.map((listing) => ({ listing, match: 'similar' })),
  ];
}

function LiveResults({ response, cards, comparison, onRefine, busy }) {
  const { listingsChecked, indexedCandidates = 0, catalogsChecked, retailers, source, missingRequiredDetailsCount = 0,
    publicSearchChecked, publicSearchIssue, fallbackSearchUrl, currency, country, unverifiedShoppingCount = 0, excludedForDelivery = 0,
    excludedIndexed = 0,
    appliedRequirements = {} } = response;
  const storeDetails = retailers.filter(({ catalogAvailable, issue, searchUrl }) => !catalogAvailable || issue || searchUrl);
  const searched = publicSearchChecked || catalogsChecked > 0;
  const { size, color, maxPriceMinor, fabric, audience, appearance, features = [] } = appliedRequirements;
  const filters = [audienceLabels[audience], appearance, size && `Size ${size}`, color,
    maxPriceMinor !== undefined && currency && `Up to ${formatPrice(maxPriceMinor, currency)}`,
    fabric && `At least ${fabric.minPercent}% ${fabric.fiber}`, ...features,
    describeAlternatives(appliedRequirements.alternatives, (price) => formatPrice(price, currency))
  ].filter(Boolean);
  return (
    <section className={styles.liveSection} aria-label="Product listings">
      {cards.length === 0 && <h3>{searched ? 'No matches found' : 'Search could not check retailer listings'}</h3>}
      {filters.length > 0 && <p className={styles.catalogStatus}><strong>Applied filters</strong> · {filters.join(' · ')}</p>}
      {excludedForDelivery > 0 && <p className={styles.catalogStatus}>
        {excludedForDelivery === 1 ? '1 listing was' : `${excludedForDelivery} listings were`} excluded because delivery is unavailable for your destination.
      </p>}
      {cards.length ? (
        <div className={styles.productGrid}>
          {cards.map(({ listing, match }) => (
            <LiveListing key={listing.id ?? listing.url} listing={listing} match={match} destination={country}
              requestedFeatures={features} comparison={comparison} busy={busy}
              onRefine={onRefine && ((comment) => onRefine(listing, comment))} />
          ))}
        </div>
      ) : (
        <p>{unverifiedShoppingCount && !indexedCandidates && !listingsChecked
          ? 'Google Shopping returned products without confirmed stock.'
          : missingRequiredDetailsCount
          ? 'The listings found did not verify the requested details.'
          : indexedCandidates || listingsChecked ? 'The listings found did not meet the garment or filter requirements.'
            : searched ? 'No usable product listings were returned by the sources checked.'
            : retailers.length ? 'Check the store details below for the reported errors.'
              : 'No stores are configured for this destination.'}</p>
      )}
      {publicSearchIssue && <p className={styles.catalogStatus}>{publicSearchIssue}</p>}
      {!cards.length && fallbackSearchUrl && <p>
        <a href={fallbackSearchUrl} target="_blank" rel="noopener noreferrer">Continue on Google Shopping</a>
      </p>}
      {(unverifiedShoppingCount > 0 || excludedIndexed > 0) && (
        <details className={styles.catalogStatus}>
          <summary>Why some results are missing</summary>
          <ul>
            {unverifiedShoppingCount > 0 && <li>Some Shopping offers were unavailable or had unverified stock.</li>}
            {excludedIndexed > 0 && <li>{excludedIndexed} retailer {excludedIndexed === 1 ? 'listing fell' : 'listings fell'} outside the search criteria.</li>}
          </ul>
        </details>
      )}
      {retailers.length > 0 && (
        <details className={styles.catalogStatus} open={!response.discovery.length || undefined}>
          <summary>{source === 'favorites' ? 'Favorite stores checked' : 'Suggested stores checked'}</summary>
          <p>{retailers.map(({ name }) => name).join(', ')}</p>
          {storeDetails.length > 0 && (
            <ul className={styles.evidence}>
              {storeDetails.map(({ id, name, catalogAvailable, issue, searchUrl, indexedMatches }) => (
                <li key={id}>
                  <strong>{name}</strong>
                  {indexedMatches ? <span>{indexedMatches} found in web search</span>
                    : publicSearchChecked && !catalogAvailable && issue === 'Product data unavailable for this destination.'
                      ? <span>No matching product cards from web search.</span>
                      : (issue || !catalogAvailable) && <span>{issue ?? 'Product data unavailable.'}</span>}
                  {searchUrl && <a href={searchUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={`Search ${name} on Google (opens in a new tab)`}>Search on Google</a>}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </section>
  );
}

function Pagination({ page, pageCount, onChange, busy }) {
  if (pageCount <= 1) return null;
  return (
    <nav className={styles.pagination} aria-label="Search result pages">
      <button type="button" aria-label="Previous page" disabled={busy || page === 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft size={19} aria-hidden />
      </button>
      {Array.from({ length: pageCount }, (_, index) => {
        const number = index + 1;
        return (
          <button type="button" key={number} aria-label={`Page ${number}`} aria-current={number === page ? 'page' : undefined}
            disabled={busy} onClick={() => onChange(number)}>{number}</button>
        );
      })}
      <button type="button" aria-label="Next page" disabled={busy || page === pageCount} onClick={() => onChange(page + 1)}>
        <ChevronRight size={19} aria-hidden />
      </button>
    </nav>
  );
}

export default function Results({
  headingRef, response, sample, loading, busy, unavailableMessage, live, cardLimit, onCardLimitChange, page, onPageChange,
  currency, filtersHeadingRef, onRefine, refining, search, previousSearches = [], refinementResult,
}) {
  const [selections, setSelections] = useState(() => new Map());
  const [filtersShortcutVisible, setFiltersShortcutVisible] = useState(false);
  const resultsRef = useRef(null);
  const cardColumns = useCardColumns(resultsRef);
  const { columns } = cardColumns;
  const liveResponse = response?.mode === 'live';
  const listings = liveResponse ? liveCards(response) : null;
  const demoCards = response?.results ?? [];
  const cardIds = listings ? listings.map(({ listing }) => liveCardId(listing)) : demoCards.map(demoCardId);
  const count = cardIds.length;
  const pageCount = Math.ceil(count / cardLimit);
  const currentPage = Math.min(page, Math.max(1, pageCount));
  const start = (currentPage - 1) * cardLimit;
  const end = Math.min(start + cardLimit, count);
  const exclusions = Object.entries(response?.excludedCounts ?? {}).filter(([, count]) => count > 0);
  const seen = new Set((listings ?? []).map(({ listing }) => listing.url || listing.id));
  const earlierCards = liveResponse ? previousSearches.flatMap((previous) => {
    const end = previous.page * previous.cardLimit;
    return liveCards(previous.response, end).slice(end - previous.cardLimit).flatMap((card) => {
      const key = card.listing.url || card.listing.id;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...card, search: previous.search, response: previous.response }];
    });
  }) : [];
  const resultCardPages = new Map(cardIds.map((id, index) => [id, Math.floor(index / cardLimit) + 1]));
  for (const { listing } of earlierCards) resultCardPages.set(liveCardId(listing), currentPage);
  const products = Array.from(selections.values()).filter((item) => item.currency === currency);
  const savedCurrencies = [...new Set(Array.from(selections.values(), (item) => item.currency))];
  const selectedIds = new Set(products.map(({ id }) => id));

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setFiltersShortcutVisible(entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(filtersHeadingRef.current);
    return () => observer.disconnect();
  }, [filtersHeadingRef]);

  function setSelected(item, selected) {
    setSelections((current) => {
      const next = new Map(current);
      const key = JSON.stringify([item.id, currency]);
      if (selected) next.set(key, item);
      else next.delete(key);
      return next;
    });
  }

  function goToFilters() {
    filtersHeadingRef.current?.focus({ preventScroll: true });
    filtersHeadingRef.current?.scrollIntoView({ block: 'start' });
  }

  function goToPage(number) {
    if (number === currentPage) return;
    onPageChange(number);
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'start' });
  }

  const comparison = { currency, selectedIds, setSelected };
  const pagination = <Pagination page={currentPage} pageCount={pageCount} onChange={goToPage} busy={busy} />;
  return (
    <section className={styles.results} aria-labelledby="result-title" ref={resultsRef}
      style={{ '--cards-per-row': columns }} data-columns={columns}>
      <div className={styles.heading}>
        <span className={styles.sectionIcon}><Search size={20} strokeWidth={1.5} aria-hidden /></span>
        <h2 id="result-title" tabIndex={-1} ref={headingRef}>{sample ? 'Example results' : 'Search results'}</h2>
        {response && !liveResponse && <span className={styles.demoBadge}>Demo data</span>}
        {(live || resultCardPages.size > 0) && (
          <div className={styles.viewOptions}>
            {(live || count > 5) && (
              <label className={styles.cardsToShow}>
                Cards to show
                <select value={cardLimit} disabled={busy} onChange={(event) => onCardLimitChange(Number(event.target.value))}>
                  {[5, 10, 20, 30, 40].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
                </select>
              </label>
            )}
            {resultCardPages.size > 0 && <CardsPerRow {...cardColumns} />}
          </div>
        )}
      </div>
      <div className={styles.resultStatus} role="status" aria-atomic="true">
        {loading && <><LoaderCircle className={styles.spinner} size={17} strokeWidth={1.5} aria-hidden />
          {' '}{live ? 'Looking for products…' : 'Checking the selected stores…'}</>}
        {refining && <span>Looking for similar items… </span>}
        {count > 0 && <span>Showing {start + 1}–{end} of {count} cards</span>}
        {response && !liveResponse && count === 0 && <span>0 matches</span>}
        {!response && !loading && <span>{unavailableMessage || 'Run a search to see matching items.'}</span>}
      </div>
      <PriceComparison key={currency} currency={currency} products={products} savedCurrencies={savedCurrencies}
        resultCardPages={resultCardPages} onPageChange={onPageChange} onRemove={(item) => setSelected(item, false)}
        resultsHeading={headingRef} />
      {liveResponse && (
        <>
          {refinementResult && <h3>Results for “{refinementResult}”</h3>}
          <LiveResults response={response} cards={listings.slice(start, end)} comparison={comparison} busy={busy}
            onRefine={onRefine && search && ((listing, comment) => onRefine(listing, comment, search))} />
          {pagination}
          {earlierCards.length > 0 && (
            <section className={styles.liveSection} aria-labelledby="previous-search-results">
              <h3 id="previous-search-results">Previous results</h3>
              <div className={styles.productGrid}>
                {earlierCards.map(({ listing, match, response: previous, search: previousSearch }) => (
                  <LiveListing key={listing.url || listing.id} listing={listing} match={match}
                    destination={previous.country} requestedFeatures={previous.appliedRequirements?.features ?? []}
                    comparison={comparison} busy={busy}
                    onRefine={onRefine && ((comment) => onRefine(listing, comment, previousSearch))} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {response && !liveResponse && (
        <>
          <p className={styles.snapshot}>
            <CalendarDays size={15} strokeWidth={1.5} aria-hidden />
            Catalog snapshot <time dateTime={response.snapshotAt}>{formatDate(response.snapshotAt)}</time>
          </p>
          {count === 0 ? (
            <div className={styles.empty}>
              <Search size={27} strokeWidth={1.5} aria-hidden />
              <h3>No matches for these filters</h3>
              <p>Try raising your budget, changing a required filter, or selecting more stores.</p>
            </div>
          ) : (
            <div className={styles.productGrid}>
              {demoCards.slice(start, end).map((result) => (
                <ProductCard key={result.variantId} result={displayListing(result)} comparison={comparison} />
              ))}
            </div>
          )}
          {pagination}
          {exclusions.length > 0 && (
            <section className={styles.exclusions} aria-labelledby="exclusion-title">
              <h3 id="exclusion-title">Why other variants were excluded</h3>
              <ul>
                {exclusions.map(([reason, total]) => (
                  <li key={reason}><span>{exclusionLabels[reason]}</span><strong>{total}</strong></li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {filtersShortcutVisible && (
        <button className={styles.filtersShortcut} type="button" onClick={goToFilters}>
          Filters<ArrowUp size={17} aria-hidden />
        </button>
      )}
    </section>
  );
}
