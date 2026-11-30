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

function LiveListing({ listing }) {
  const { title, storeName, url, imageUrl, price, sizes = [], colors = [], material, features = [], inStock, deliveryCountry } = listing;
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
            <div><dt>Delivery</dt><dd>{deliveryCountry
              ? 'Listed for ' + new Intl.DisplayNames('en', { type: 'region' }).of(deliveryCountry) + ' · confirm address'
              : 'Check with retailer'}</dd></div>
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

function LiveResults({ response }) {
  const { discovery, listingsChecked, catalogsChecked, retailers, source, unconfirmedCount = 0 } = response;
  const unavailable = retailers.filter(({ catalogAvailable }) => !catalogAvailable);
  const heading = discovery.length ? 'Product listings to confirm'
    : catalogsChecked > 0 ? 'No matching listings found' : 'Search could not check retailer listings';
  return (
    <section className={styles.liveSection} aria-labelledby="live-listings-title">
      <h3 id="live-listings-title">{heading}</h3>
      {discovery.length ? (
        <>
          <p className={styles.catalogStatus}>Retailer listings support your required filters. Confirm variant stock and delivery with the retailer.</p>
          {discovery.map((listing) => <LiveListing key={listing.url} listing={listing} />)}
        </>
      ) : (
        <p>{listingsChecked
          ? `Checked ${listingsChecked} ${listingsChecked === 1 ? 'listing' : 'listings'}. ${unconfirmedCount
            ? 'Some listings lacked evidence for one or more required filters. Others may have had a confirmed conflict.'
            : 'Each had a known filter or stock conflict.'}`
          : catalogsChecked > 0 ? 'The stores we could read returned no listings for this garment.'
            : retailers.length ? 'Check the store details below for the reported errors.'
              : 'Gemini did not return store suggestions for this country.'}</p>
      )}
      {retailers.length > 0 && (
        <details className={styles.catalogStatus}>
          <summary>{source === 'favorites' ? 'Favorite stores checked' : 'Suggested stores checked'}</summary>
          <p>{retailers.map(({ name }) => name).join(', ')}</p>
          {unavailable.length > 0 && (
            <ul className={styles.evidence}>
              {unavailable.map(({ id, name, issue }) => (
                <li key={id}><strong>{name}</strong><span>{issue ?? 'Product data unavailable.'}</span></li>
              ))}
            </ul>
          )}
        </details>
      )}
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
