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

export default function Results({ headingRef, response, sample, loading, unavailableMessage, savedItems }) {
  const count = response?.results.length;
  const exclusions = Object.entries(response?.excludedCounts ?? {}).filter(([, count]) => count > 0);
  return (
    <section className={styles.results} aria-labelledby="result-title">
      <div className={styles.heading}>
        <span className={styles.sectionIcon}><Search size={20} strokeWidth={1.5} aria-hidden /></span>
        <h2 id="result-title" tabIndex={-1} ref={headingRef}>{sample ? 'Example results' : 'Search results'}</h2>
        {response && <span className={styles.demoBadge}>Demo data</span>}
      </div>
      <div className={styles.resultStatus} role="status" aria-atomic="true">
        {loading && <><LoaderCircle className={styles.spinner} size={17} strokeWidth={1.5} aria-hidden /> Checking the selected stores…</>}
        {response && <span>{count} {count === 1 ? 'match' : 'matches'}</span>}
        {!response && !loading && <span>{unavailableMessage || 'Run a search to see matching items.'}</span>}
      </div>
      {response && (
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
