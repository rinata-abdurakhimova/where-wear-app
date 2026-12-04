import { useInterface } from '../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, BadgeCheck, CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, LoaderCircle, Search, Shirt } from 'lucide-react';
import PurchaseButton from '../features/purchases/PurchaseButton';
import catalog from '../fixtures/catalog.json';
import { hasComparisonPrice } from '../lib/comparison-currency';
import { favoriteSnapshot } from '../lib/favorites';
import { describeAlternatives } from '../lib/search-filters';
import { formatDate, formatPrice } from '../lib/format';
import { useDeliveryChecks } from '../lib/use-delivery-checks';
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
  const { locale, t } = useInterface();
  if (!evidence) return null;
  return (
    <li>
      <a href={evidence.sourceUrl} target="_blank" rel="noopener noreferrer"
        aria-label={t('{label} evidence (opens in a new tab)', { label })}>
        {label}<ArrowUpRight size={13} strokeWidth={1.5} aria-hidden />
      </a>
      <span>{t('Checked') + ' '} <time dateTime={evidence.checkedAt}>{formatDate(evidence.checkedAt, locale)}</time></span>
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
  const { t } = useInterface();
  const selected = comparison.selectedIds.has(item.id);
  const unavailable = !selected && !hasComparisonPrice(item);
  const label = selected ? t('Remove from comparison') : unavailable ? t('No price to compare') : t('Add to comparison');
  return (
    <button className={styles.compare} type="button" aria-pressed={selected} disabled={unavailable}
      aria-label={`${label}: ${item.title}${item.variant ? `, ${item.variant}` : ''}`}
      onClick={() => comparison.setSelected(item, !selected)}>
      <ChartNoAxesColumn size={17} aria-hidden />
      {label}
    </button>
  );
}

export function ProductCard({ result, comparison, purchaseReceipt }) {
  const { locale, t } = useInterface();
  const composition = result.composition?.map(({ fiber, percent }) => t('{percent}% {fiber}', { percent, fiber: t(fiber) })).join(', ');
  const cardId = comparison ? demoCardId(result) : undefined;
  const snapshot = favoriteSnapshot(result, 'demo');
  return (
    <article className={styles.card} id={cardId} tabIndex={comparison ? -1 : undefined} aria-label={result.title}>
      <div className={styles.cardTop}>
        <div className={styles.photo}>
          {result.imageUrl ? (
            <img src={result.imageUrl} alt={t('{title} in {color}', { title: result.title, color: t(result.color) })} width="840" height="840" />
          ) : <Shirt size={38} strokeWidth={1.5} aria-hidden />}
        </div>
        <div className={styles.productInfo}>
          <span className={styles.shipBadge}><BadgeCheck size={16} strokeWidth={1.5} aria-hidden /> {' ' + t('Ships to Ukraine')}</span>
          <p className={styles.storeName}>{result.storeName}</p>
          <h3>{result.title}</h3>
          <p className={styles.price}>{Number.isSafeInteger(result.priceMinor) && result.currency
            ? formatPrice(result.priceMinor, result.currency, locale) : t('Price unavailable')}</p>
          {purchaseReceipt ?? <PurchaseButton snapshot={snapshot} card={{ mode: 'demo', listing: result }} />}
          {result.detail && <p className={styles.matchNote}>{result.detail}</p>}
          <dl className={styles.specs}>
            {result.size && <div><dt>{t('Size')}</dt><dd>{result.size}</dd></div>}
            {result.color && <div><dt>{t('Color')}</dt><dd className={styles.color}>{t(result.color)}</dd></div>}
            <div><dt>{t('Material')}</dt><dd>{composition || t('Undocumented')}</dd></div>
          </dl>
          {result.sizeChartUrl && <a href={result.sizeChartUrl}>{t('Size chart')}</a>}
        </div>
      </div>
      <div className={styles.cardBottom}>
        {(result.sizeEvidence || result.compositionEvidence || result.deliveryEvidence) && <>
          <h4>{t('Listing evidence')}</h4>
          <ul className={styles.evidence}>
            <Evidence label={t('Size and stock')} evidence={result.sizeEvidence} />
            <Evidence label={t('Composition')} evidence={result.compositionEvidence} />
            <Evidence label={t('Delivery policy')} evidence={result.deliveryEvidence} />
          </ul>
        </>}
        <a className={styles.retailer} href={result.productUrl} target="_blank" rel="noopener noreferrer"
          aria-label={t('View demo retailer listing (opens in a new tab)')}>
          {t('View demo retailer listing')}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
        </a>
        <FavoriteButton snapshot={snapshot} />
        {comparison && <ComparisonToggle comparison={comparison} item={{
          id: cardId, title: result.title, variant: t('Size {size}, {color}', { size: result.size, color: t(result.color) }), storeName: result.storeName,
          url: result.productUrl, amount: Number.isSafeInteger(result.priceMinor) ? result.priceMinor / 100 : undefined,
          currency: result.currency,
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
  const { t } = useInterface();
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
        {t('Find similar with changes')}
      </button>
      {open && (
        <form onSubmit={submit} aria-label={t('Find items similar to {title}', { title })}>
          <label>
            {t('What would you change?')}
            <textarea autoFocus value={comment} onChange={(event) => setComment(event.target.value)}
              placeholder={t('For example, all black with a smaller neckline')} rows={3} maxLength={500}
              required disabled={busy} />
          </label>
          {error && <p role="alert">{t(error)}</p>}
          <button type="submit" className={styles.refineButton} disabled={busy || !comment.trim()}>
            {pending ? t('Searching…') : t('Find similar')}
          </button>
        </form>
      )}
    </div>
  );
}

function deliveryLabel({ delivery, deliveryCountry, deliveryPending, localStorefront }) {
  if (deliveryPending) return 'Checking delivery…';
  if (delivery?.status === 'address_required') return 'Enter your address at checkout to check delivery to {region}';
  if (delivery?.status === 'unavailable') {
    return delivery.scope === 'retailer' ? 'Store does not ship to {region}' : 'Does not ship to {region}';
  }
  if (delivery?.status === 'confirmed' || deliveryCountry) {
    if (delivery?.limitedArea) return 'Store ships to parts of {region}';
    if (delivery?.scope === 'retailer') return 'Store ships to {region}';
    return delivery?.scope === 'feed' ? 'Catalog lists delivery to {region}' : 'Ships to {region}';
  }
  if (localStorefront) return 'Local storefront · check delivery at checkout';
  return 'Delivery to {region} unverified';
}

export function LiveListing({ listing, match, destination, requestedFeatures = [], requestedSizes = [], comparison, onRefine, busy, action, purchaseReceipt }) {
  const { locale, t } = useInterface();
  const { title, storeName, url, imageUrl, price, sizes = [], colors = [], material, features = [], inStock, deliveryCountry,
    delivery, deliveryPending, audience, seller, affiliate, checkedAt, stale, unconfirmedFields, similarReason, googleShopping, stockSource,
    photoColor, sizeEvidence, unavailableSizes = [], productEvidenceUrl, productEvidenceVia, deliveryPolicyUrl } = listing;
  const sources = [...new Set([imageUrl, ...(listing.imageUrls ?? [])].filter(Boolean))];
  const country = deliveryCountry ?? destination;
  const region = country ? new Intl.DisplayNames(locale, { type: 'region' }).of(country) : t('your destination');
  const shippingMethod = delivery?.carrier && (delivery.businessDays
    ? t(delivery.businessDays === '1' ? '{carrier}, 1 business day' : '{carrier}, {days} business days',
      { carrier: delivery.carrier, days: delivery.businessDays }) : delivery.carrier);
  const checks = [...new Set((unconfirmedFields ?? []).flatMap((field) => {
    if (field === 'delivery' && (deliveryPending || listing.localStorefront || delivery?.status === 'address_required')) return [];
    if (field === 'features') return (listing.requestedFeatures ?? requestedFeatures).filter((feature) => !features.includes(feature));
    if (field === 'size' && sizes.includes('One size')) return ['one-size fit'];
    return unconfirmedLabels[field] ?? [];
  }))];
  const stockLabel = stockSource === 'google' ? t('Listed in stock on Google')
    : checkedAt ? t('Offer listed in stock') : t('Product listed in stock');
  const listedSizeTokens = new Set(sizes.flatMap((size) => size.toUpperCase().split(/\s*[/()]\s*/u).filter(Boolean)));
  const checkRequestedSize = sizes.length > 0 && requestedSizes.length > 0 &&
    !requestedSizes.some((size) => listedSizeTokens.has(size.toUpperCase()));
  const deliveryLink = delivery?.scope !== 'feed' && delivery?.sourceUrl ? delivery.sourceUrl : deliveryPolicyUrl;
  const list = (items) => new Intl.ListFormat(locale).format(items.map((item) => t(item)));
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
          {matchLabels[match] && (match !== 'possible' || similarReason || checks.length > 0) &&
            <span className={match === 'confirmed' ? styles.shipBadge : styles.matchBadge}>{t(matchLabels[match])}</span>}
          <p className={styles.storeName}>{storeName}{seller && ` · ${seller}`}</p>
          <Title>{title}</Title>
          <p className={styles.price}>{price ? (
            <>{price.startingAt ? t('From ') : ''}{new Intl.NumberFormat(locale, {
              style: 'currency', currency: price.currency, currencyDisplay: 'code',
            }).format(price.amount)}</>
          ) : stale ? t('Price needs verification') : t('Price unavailable')}</p>
          {purchaseReceipt ?? <PurchaseButton snapshot={snapshot} card={{ mode: 'live', listing, match, destination, requestedFeatures }} />}
          {(similarReason || checks.length > 0) && (
            <div className={styles.matchNote}>
              {similarReason && <span>{t(similarReason)}</span>}
              {checks.length > 0 && <span>{t('Could not verify {details}.', { details: list(checks) })}</span>}
            </div>
          )}
          {listing.matchedTraits?.length > 0 && <p className={styles.matchNote}>{t('Listing mentions {details}', { details: list(listing.matchedTraits) })}</p>}
          <dl className={styles.specs}>
            {audience && <div><dt>{t('Department')}</dt><dd>{t(audienceLabels[audience])}</dd></div>}
            <div><dt>{t(sizeEvidence === 'title' ? 'Size in listing title' : 'Sizes listed')}</dt>
              <dd>{list(sizes) || (unavailableSizes.length ? t('No sizes listed in stock') : t('Unconfirmed'))}
                {unavailableSizes.length > 0 && <><br />{t('Unavailable sizes: {sizes}', { sizes: list(unavailableSizes) })}</>}
                {checkRequestedSize && <><br />{t('Check your size against the listing')}</>}</dd></div>
            <div><dt>{t(photoColor ? 'Color visible in photo' : 'Colors listed')}</dt>
              <dd className={styles.color}>{list(colors) || (photoColor && t(photoColor)) || t('Unconfirmed')}</dd></div>
            <div><dt>{t('Material')}</dt><dd>{t(material) || t('Unconfirmed')}</dd></div>
            {features.length > 0 && <div><dt>{t('Requested details')}</dt><dd>{list(features)}</dd></div>}
            <div><dt>{t('Stock')}</dt><dd>{inStock ? stockLabel : t(inStock === false ? 'Out of stock' : 'Unconfirmed')}</dd></div>
            <div><dt>{t('Delivery')}</dt><dd>{t(deliveryLabel(listing), { region })}
              {shippingMethod && <><br />{shippingMethod}</>}</dd></div>
          </dl>
        </div>
      </div>
      <div className={styles.cardBottom}>
        {deliveryLink && (
          <p><a href={deliveryLink} target="_blank" rel="noopener noreferrer">
            {delivery?.scope === 'product' ? t('Product delivery details') : t('Retailer delivery policy')}
          </a>{delivery?.retrievedVia === 'google' && <span> · {t('Retrieved through Google')}</span>}
          {delivery?.retrievedVia === 'reader' && <span> · {t('Retrieved through a web reader')}</span>}</p>
        )}
        {delivery?.quote && (
          <details className={styles.deliveryQuote}>
            <summary>{t('Original delivery statement')}</summary>
            <blockquote>{delivery.quote}</blockquote>
          </details>
        )}
        {productEvidenceUrl && (productEvidenceVia || (productEvidenceUrl !== url && productEvidenceUrl !== delivery?.sourceUrl)) && (
          <p><a href={productEvidenceUrl} target="_blank" rel="noopener noreferrer">{t('Product details at the retailer')}</a>
            {productEvidenceVia === 'google' && <span> · {t('Retrieved through Google')}</span>}
            {productEvidenceVia === 'reader' && <span> · {t('Retrieved through a web reader')}</span>}</p>
        )}
        {checkedAt && (
          <p className={styles.snapshot}>{t('Catalog checked') + ' '} <time dateTime={checkedAt}>{formatDate(checkedAt, locale)}</time></p>
        )}
        <div className={styles.cardActions}>
          <a className={styles.retailer} href={url} target="_blank" rel="noopener noreferrer">
            {googleShopping ? t('View on Google Shopping') : t('View product at {storeName}', { storeName })}
            {affiliate && t(' (partner link)')}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
          </a>
          {action}
          {comparison && <ComparisonToggle comparison={comparison} item={{
            id: cardId, title, storeName: seller ? `${storeName} · ${seller}` : storeName, url,
            amount: price?.amount, currency: price?.currency,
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
  const { locale, t } = useInterface();
  const { listingsChecked, indexedCandidates = 0, catalogsChecked, retailers, source, missingRequiredDetailsCount = 0,
    publicSearchChecked, publicSearchIssue, fallbackSearchUrl, currency, country, unverifiedShoppingCount = 0, excludedForDelivery = 0,
    excludedIndexed = 0,
    appliedRequirements = {} } = response;
  const storeDetails = retailers.filter(({ catalogAvailable, issue, searchUrl }) => !catalogAvailable || issue || searchUrl);
  const searched = publicSearchChecked || catalogsChecked > 0;
  const { size, color, maxPriceMinor, fabric, audience, appearance, features = [] } = appliedRequirements;
  const requestedSizes = [size, ...(appliedRequirements.alternatives ?? []).map((option) => option.size)].filter(Boolean);
  const filters = [t(audienceLabels[audience]), t(appearance), size && t('Size {size}', { size }), t(color),
    maxPriceMinor !== undefined && currency && t('Up to {price}', { price: formatPrice(maxPriceMinor, currency, locale) }),
    fabric && t('At least {percent}% {fiber}', { percent: fabric.minPercent, fiber: t(fabric.fiber) }),
    ...features.map((feature) => t(feature)),
    describeAlternatives(appliedRequirements.alternatives, (price) => formatPrice(price, currency, locale), t)
  ].filter(Boolean);
  return (
    <section className={styles.liveSection} aria-label={t('Product listings')}>
      {cards.length === 0 && <h3>{searched ? t('No matches found') : t('Search could not check retailer listings')}</h3>}
      {response.retailerFallback && <p className={styles.catalogStatus}>{t('Showing results from retailer catalogs')}</p>}
      {filters.length > 0 && <p className={styles.catalogStatus}><strong>{t('Applied filters')}</strong> · {filters.join(' · ')}</p>}
      {excludedForDelivery > 0 && <p className={styles.catalogStatus}>
        {t(excludedForDelivery === 1 ? '1 listing was excluded because delivery is unavailable for your destination.'
          : '{count} listings were excluded because delivery is unavailable for your destination.', { count: excludedForDelivery })}
      </p>}
      {cards.length ? (
        <div className={styles.productGrid}>
          {cards.map(({ listing, match }) => (
            <LiveListing key={listing.id ?? listing.url} listing={listing} match={match} destination={country}
              requestedFeatures={features} requestedSizes={requestedSizes} comparison={comparison} busy={busy}
              onRefine={onRefine && ((comment) => onRefine(listing, comment))} />
          ))}
        </div>
      ) : (
        <p>{unverifiedShoppingCount && !indexedCandidates && !listingsChecked
          ? t('Google Shopping returned products without confirmed stock.')
          : missingRequiredDetailsCount
          ? t('The listings found did not verify the requested details.')
          : indexedCandidates || listingsChecked ? t('The listings found did not meet the garment or filter requirements.')
            : searched ? t('No usable product listings were returned by the sources checked.')
            : retailers.length ? t('Check the store details below for the reported errors.')
              : t('No stores are configured for this destination.')}</p>
      )}
      {publicSearchIssue && <p className={styles.catalogStatus}>{t(publicSearchIssue)}</p>}
      {!cards.length && fallbackSearchUrl && <p>
        <a href={fallbackSearchUrl} target="_blank" rel="noopener noreferrer">{t('Continue on Google Shopping')}</a>
      </p>}
      {(unverifiedShoppingCount > 0 || excludedIndexed > 0) && (
        <details className={styles.catalogStatus}>
          <summary>{t('Why some results are missing')}</summary>
          <ul>
            {unverifiedShoppingCount > 0 && <li>{t('Some Shopping offers were unavailable or had unverified stock.')}</li>}
            {excludedIndexed > 0 && <li>{t(excludedIndexed === 1 ? '1 retailer listing fell outside the search criteria.'
              : '{count} retailer listings fell outside the search criteria.', { count: excludedIndexed })}</li>}
          </ul>
        </details>
      )}
      {retailers.length > 0 && (
        <details className={styles.catalogStatus} open={!response.discovery.length || undefined}>
          <summary>{source === 'favorites' ? t('Favorite stores checked') : t('Suggested stores checked')}</summary>
          <p>{retailers.map(({ name }) => name).join(', ')}</p>
          {storeDetails.length > 0 && (
            <ul className={styles.evidence}>
              {storeDetails.map(({ id, name, catalogAvailable, issue, searchUrl, indexedMatches }) => (
                <li key={id}>
                  <strong>{name}</strong>
                  {indexedMatches ? <span>{t('{count} found in web search', { count: indexedMatches })}</span>
                    : publicSearchChecked && !catalogAvailable && issue === 'Product data unavailable for this destination.'
                      ? <span>{t('No matching product cards from web search.')}</span>
                      : (issue || !catalogAvailable) && <span>{t(issue) ?? t('Product data unavailable.')}</span>}
                  {searchUrl && <a href={searchUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={t('Search {name} on Google (opens in a new tab)', { name })}>{t('Search on Google')}</a>}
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
  const { t } = useInterface();
  if (pageCount <= 1) return null;
  return (
    <nav className={styles.pagination} aria-label={t('Search result pages')}>
      <button type="button" aria-label={t('Previous page')} disabled={busy || page === 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft size={19} aria-hidden />
      </button>
      {Array.from({ length: pageCount }, (_, index) => {
        const number = index + 1;
        return (
          <button type="button" key={number} aria-label={t('Page {number}', { number })} aria-current={number === page ? 'page' : undefined}
            disabled={busy} onClick={() => onChange(number)}>{number}</button>
        );
      })}
      <button type="button" aria-label={t('Next page')} disabled={busy || page === pageCount} onClick={() => onChange(page + 1)}>
        <ChevronRight size={19} aria-hidden />
      </button>
    </nav>
  );
}

export default function Results({
  headingRef, response, sample, loading, busy, unavailableMessage, live, cardLimit, onCardLimitChange, page, onPageChange,
  currency, filtersHeadingRef, onRefine, refining, search, previousSearches = [], refinementResult,
}) {
  const { locale, t } = useInterface();
  const [selections, setSelections] = useState(() => new Map());
  const [filtersShortcutVisible, setFiltersShortcutVisible] = useState(false);
  const resultsRef = useRef(null);
  const cardColumns = useCardColumns(resultsRef);
  const { columns } = cardColumns;
  const withDelivery = useDeliveryChecks([response, ...previousSearches.map((previous) => previous.response)]);
  const liveResponse = response?.mode === 'live';
  const listings = liveResponse ? liveCards(withDelivery(response)) : null;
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
    return liveCards(withDelivery(previous.response), end).slice(end - previous.cardLimit).flatMap((card) => {
      const key = card.listing.url || card.listing.id;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...card, search: previous.search, response: previous.response }];
    });
  }) : [];
  const resultCardPages = new Map(cardIds.map((id, index) => [id, Math.floor(index / cardLimit) + 1]));
  for (const { listing } of earlierCards) resultCardPages.set(liveCardId(listing), currentPage);
  const products = Array.from(selections.values());
  const selectedIds = new Set(selections.keys());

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
      if (selected) next.set(item.id, item);
      else next.delete(item.id);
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

  const comparison = { selectedIds, setSelected };
  const pagination = <Pagination page={currentPage} pageCount={pageCount} onChange={goToPage} busy={busy} />;
  return (
    <section className={styles.results} aria-labelledby="result-title" ref={resultsRef}
      style={{ '--cards-per-row': columns }} data-columns={columns}>
      <div className={styles.heading}>
        <span className={styles.sectionIcon}><Search size={20} strokeWidth={1.5} aria-hidden /></span>
        <h2 id="result-title" tabIndex={-1} ref={headingRef}>{sample ? t('Example results') : t('Search results')}</h2>
        {response && !liveResponse && <span className={styles.demoBadge}>{t('Demo data')}</span>}
        {(live || resultCardPages.size > 0) && (
          <div className={styles.viewOptions}>
            {(live || count > 5) && (
              <label className={styles.cardsToShow}>
                {t('Cards to show')}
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
          {' '}{live ? t('Looking for products…') : t('Checking the selected stores…')}</>}
        {refining && <span>{t('Looking for similar items…') + ' '} </span>}
        {count > 0 && <span>{t('Showing {start}–{end} of {count} items', { start: start + 1, end, count })}</span>}
        {response && !liveResponse && count === 0 && <span>{t('0 matches')}</span>}
        {!response && !loading && <span>{unavailableMessage || t('Run a search to see matching items.')}</span>}
      </div>
      <PriceComparison key={currency} currency={currency} products={products}
        resultCardPages={resultCardPages} onPageChange={onPageChange} onRemove={(item) => setSelected(item, false)}
        onClear={() => setSelections(new Map())} resultsHeading={headingRef} />
      {liveResponse && (
        <>
          {refinementResult && <h3>{t('Results for “{query}”', { query: refinementResult })}</h3>}
          <LiveResults response={response} cards={listings.slice(start, end)} comparison={comparison} busy={busy}
            onRefine={onRefine && search && ((listing, comment) => onRefine(listing, comment, search))} />
          {pagination}
          {earlierCards.length > 0 && (
            <section className={styles.liveSection} aria-labelledby="previous-search-results">
              <h3 id="previous-search-results">{t('Previous results')}</h3>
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
            {t('Catalog snapshot') + ' '} <time dateTime={response.snapshotAt}>{formatDate(response.snapshotAt, locale)}</time>
          </p>
          {count === 0 ? (
            <div className={styles.empty}>
              <Search size={27} strokeWidth={1.5} aria-hidden />
              <h3>{t('No matches for these filters')}</h3>
              <p>{t('Try raising your budget, changing a required filter, or selecting more stores.')}</p>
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
              <h3 id="exclusion-title">{t('Why other variants were excluded')}</h3>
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
          {t('Filters')}<ArrowUp size={17} aria-hidden />
        </button>
      )}
    </section>
  );
}
