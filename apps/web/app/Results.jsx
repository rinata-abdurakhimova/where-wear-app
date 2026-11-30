import { useState } from 'react';
import { ArrowUpRight, BadgeCheck, CalendarDays, Heart, LoaderCircle, Search, Shirt } from 'lucide-react';
import catalog from '../fixtures/catalog.json';
import { toggleItem } from '../lib/account';
import { formatDate, formatPrice } from '../lib/format';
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

export function ProductCard({ result, saved }) {
  const [error, setError] = useState('');
  const composition = result.composition?.map(({ fiber, percent }) => `${percent}% ${fiber}`).join(', ');
  return (
    <article className={styles.card}>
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
          <p className={styles.price}>{formatPrice(result.priceMinor, result.currency)}</p>
          <dl className={styles.specs}>
            <div><dt>Size</dt><dd>{result.size}</dd></div>
            <div><dt>Color</dt><dd className={styles.color}>{result.color}</dd></div>
            <div><dt>Material</dt><dd>{composition ?? 'Undocumented'}</dd></div>
          </dl>
          {result.sizeChartUrl && <a href={result.sizeChartUrl}>Size chart</a>}
        </div>
      </div>
      <div className={styles.cardBottom}>
        <h4>Listing evidence</h4>
        <ul className={styles.evidence}>
          <Evidence label="Size and stock" evidence={result.sizeEvidence} />
          <Evidence label="Composition" evidence={result.compositionEvidence} />
          <Evidence label="Delivery policy" evidence={result.deliveryEvidence} />
        </ul>
        <a className={styles.retailer} href={result.productUrl} target="_blank" rel="noopener noreferrer"
          aria-label="View demo retailer listing (opens in a new tab)">
          View demo retailer listing<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
        </a>
        <button className={styles.favorite} type="button" aria-pressed={saved}
          aria-label={`${saved ? 'Remove from favorites' : 'Save to favorites'}: ${result.title}, size ${result.size}`} onClick={() => {
            setError('');
            try {
              toggleItem(result);
            } catch (failure) {
              setError(failure.message);
            }
          }}>
          <Heart size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden />
          {saved ? 'Remove from favorites' : 'Save to favorites'}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </article>
  );
}

function deliveryMessage(delivery) {
  if (!delivery) return 'Check with retailer';
  const { status, label, country, needsPostalCode } = delivery;
  if (status === 'confirmed') return `Delivery confirmed for ${label}`;
  if (status === 'unavailable') return `No delivery to ${label}`;
  if (status === 'country-only') {
    const region = new Intl.DisplayNames('en', { type: 'region' }).of(country);
    return `Delivery to ${region} listed; check delivery to ${label}`;
  }
  return needsPostalCode ? `Enter a postal code to check delivery to ${label}` : `Delivery to ${label} unconfirmed`;
}

const filterLabels = {
  size: 'size', color: 'color', budget: 'price', fabric: 'material', details: 'required details', stock: 'stock', variant: 'size and color combination',
};

function LiveListing({ listing, alternative = false }) {
  const { title, storeName, url, imageUrl, price, sizes = [], colors = [], material, features = [], inStock, delivery, indexed, conflicts = [], unverified = [] } = listing;
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <div className={styles.photo}>
          {imageUrl && !imageFailed ? (
            <img src={imageUrl} alt={title} width="520" height="520" loading="lazy"
              referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
          ) : <Shirt size={38} strokeWidth={1.5} aria-hidden />}
        </div>
        <div className={styles.productInfo}>
          <p className={styles.storeName}>{storeName}</p>
          <h4>{title}</h4>
          {alternative && <p className={styles.catalogStatus}>
            {indexed && 'From a shopping index. '}
            {conflicts.length > 0 && `Outside your filters: ${conflicts.map((key) => filterLabels[key]).join(', ')}. `}
            {unverified.length > 0 && `Check with retailer: ${unverified.map((key) => filterLabels[key]).join(', ')}.`}
          </p>}
          <p className={styles.price}>{price ? (
            <>{price.startingAt ? 'From ' : ''}{new Intl.NumberFormat('en', {
              style: 'currency', currency: price.currency, currencyDisplay: 'code',
            }).format(price.amount)}</>
          ) : 'Price unavailable'}</p>
          <dl className={styles.specs}>
            <div><dt>Sizes listed</dt><dd>{sizes.join(', ') || 'Unconfirmed'}</dd></div>
            <div><dt>Colors listed</dt><dd className={styles.color}>{colors.join(', ') || 'Unconfirmed'}</dd></div>
            <div><dt>Material</dt><dd>{material || 'Unconfirmed'}</dd></div>
            {features.length > 0 && <div><dt>Requested details</dt><dd>{features.join(', ')}</dd></div>}
            <div><dt>Stock</dt><dd>{inStock ? 'Product listed in stock' : 'Unconfirmed'}</dd></div>
            <div><dt>Delivery</dt><dd>{deliveryMessage(delivery)}</dd></div>
          </dl>
        </div>
      </div>
      <div className={styles.cardBottom}>
        <a className={styles.retailer} href={url} target="_blank" rel="noopener noreferrer">
          View product at {storeName}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
        </a>
      </div>
    </article>
  );
}

function checkDescription({ status, reason, listings, missing = [], conflicts = [] }) {
  if (reason) return reason;
  if (status === 'matched') return 'Returned an exact match.';
  if (status === 'empty') return 'The catalog responded, but returned no usable listings for this search.';
  return [
    `${listings} checked.`,
    missing.length && `Could not confirm ${missing.map((key) => filterLabels[key]).join(', ')}.`,
    conflicts.length && `Some listings did not meet the requested ${conflicts.map((key) => filterLabels[key]).join(', ')}.`
  ].filter(Boolean).join(' ');
}

function RetailerDiagnostics({ retailers }) {
  const unsuccessful = retailers.filter(({ exactMatches }) => !exactMatches);
  if (!unsuccessful.length) return null;
  return (
    <details className={styles.storeDiagnostics}>
      <summary>Why {unsuccessful.length} {unsuccessful.length === 1 ? 'store returned' : 'stores returned'} no exact matches</summary>
      <ul>
        {unsuccessful.map(({ id, name, website, checks, issue }) => (
          <li key={id}>
            <a href={website} target="_blank" rel="noopener noreferrer">{name}</a>
            {checks?.length ? (
              <dl>
                {checks.map((check) => (
                  <div key={check.source}>
                    <dt>{check.source}</dt>
                    <dd>{checkDescription(check)}</dd>
                  </div>
                ))}
              </dl>
            ) : <p>{issue || 'No exact matches found.'}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function LiveResults({ response }) {
  const { discovery, alternatives = [], retailers } = response;
  return (
    <section className={styles.liveSection} aria-labelledby="live-listings-title">
      <h3 id="live-listings-title">{discovery.length ? 'Matches for your filters' : 'No verified exact matches'}</h3>
      {discovery.map((listing) => <LiveListing key={listing.url} listing={listing} />)}
      {alternatives.length > 0 && (
        <>
          <h3>Related products</h3>
          <p className={styles.catalogStatus}>Check the notes on each item for missing details or differences from your filters.</p>
          {alternatives.map((listing) => <LiveListing key={listing.url} listing={listing} alternative />)}
        </>
      )}
      {discovery.length === 0 && alternatives.length === 0 && (
        <p>We didn’t find product pages for this search. Try a simpler garment description or a wider budget.</p>
      )}
      <RetailerDiagnostics retailers={retailers} />
    </section>
  );
}

export default function Results({ headingRef, response, sample, loading, unavailableMessage, savedItems, live }) {
  const liveResponse = response?.mode === 'live';
  const count = response?.results?.length;
  const exclusions = Object.entries(response?.excludedCounts ?? {}).filter(([, count]) => count > 0);
  return (
    <section className={styles.results} aria-labelledby="result-title">
      <div className={styles.heading}>
        <span className={styles.sectionIcon}><Search size={20} strokeWidth={1.5} aria-hidden /></span>
        <h2 id="result-title" tabIndex={-1} ref={headingRef}>{sample ? 'Example results' : 'Search results'}</h2>
        {response && !liveResponse && <span className={styles.demoBadge}>Demo data</span>}
      </div>
      <div className={styles.resultStatus} role="status" aria-atomic="true">
        {loading && <><LoaderCircle className={styles.spinner} size={17} strokeWidth={1.5} aria-hidden /> {live ? 'Searching retailer sites…' : 'Checking the selected stores…'}</>}
        {response && !liveResponse && <span>{count} {count === 1 ? 'match' : 'matches'}</span>}
        {!response && !loading && <span>{unavailableMessage || 'Run a search to see matching items.'}</span>}
      </div>
      {liveResponse && <LiveResults response={response} />}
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
          ) : response.results.map((result) => (
            <ProductCard key={result.variantId} result={displayListing(result)}
              saved={savedItems.some(({ variantId }) => variantId === result.variantId)} />
          ))}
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
    </section>
  );
}
