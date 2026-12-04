import { Check, ChevronDown, LoaderCircle } from 'lucide-react';
import { styleFirst, listingKey } from '../../lib/look';
import { LiveListing, liveCards } from '../Results';
import results from '../Results.module.scss';
import form from '../SearchWorkspace.module.scss';
import styles from './LookWorkspace.module.scss';

const step = 10;
const maxCards = 40;

export default function LookSection({ piece, section, pick, stale, onToggle, onSearch, onPick }) {
  const { response, limit, loading, error, open } = section;
  const cards = response ? styleFirst(liveCards(response, Infinity)).slice(0, limit) : [];
  const total = response ? response.discovery.length + response.unconfirmed.length + response.similar.length : 0;
  const canShowMore = response && !stale && limit < maxCards && (total > limit || response.canSearchMore);
  const contentId = `look-section-${piece.id}`;
  const status = loading ? 'Searching…' : error ? 'Search failed' : `${total} ${total === 1 ? 'item' : 'items'}`;

  return (
    <section className={styles.section} aria-label={piece.name}>
      <h3>
        <button type="button" className={styles.sectionToggle} aria-expanded={Boolean(open)} aria-controls={contentId} onClick={onToggle}>
          <span className={styles.sectionName}>{piece.name}</span>
          {pick && <span className={styles.picked}><Check size={15} aria-hidden />Picked</span>}
          <span className={styles.sectionStatus} role="status">
            {loading && <LoaderCircle className={results.spinner} size={16} aria-hidden />}{status}
          </span>
          <ChevronDown className={styles.chevron} size={20} strokeWidth={1.5} aria-hidden />
        </button>
      </h3>
      <div id={contentId} className={styles.sectionBody} hidden={!open}>
        {error && <p className={form.feedback} role="alert">{error}</p>}
        {(stale || (error && !loading)) && (
          <p className={styles.stale}>
            {stale && 'The description or settings changed since this search.'}
            <button type="button" className={form.secondaryButton} disabled={loading} onClick={() => onSearch()}>
              {stale ? 'Search this piece again' : 'Try again'}
            </button>
          </p>
        )}
        {response && !cards.length && (
          <p>{response.publicSearchIssue ?? 'No matching products found. Try another color, a simpler description, or a wider size or price.'}</p>
        )}
        {!cards.length && response?.fallbackSearchUrl && <p>
          <a href={response.fallbackSearchUrl} target="_blank" rel="noopener noreferrer">Continue on Google Shopping</a>
        </p>}
        {cards.length > 0 && (
          <>
            {response.publicSearchIssue && <p className={form.hint}>{response.publicSearchIssue}</p>}
            <div className={`${results.productGrid} ${styles.grid}`}>
              {cards.map(({ listing, match }) => {
                const selected = pick && listingKey(pick) === listingKey(listing);
                return (
                  <LiveListing key={listingKey(listing)} listing={listing} match={match} destination={response.country} busy={loading}
                    action={(
                      <button type="button" className={results.compare} aria-pressed={Boolean(selected)}
                        aria-label={`${selected ? 'Remove from my look' : 'Pick for my look'}: ${listing.title}`}
                        onClick={() => onPick(listing)}>
                        <Check size={17} aria-hidden />{selected ? 'Picked' : 'Pick for my look'}
                      </button>
                    )} />
                );
              })}
            </div>
          </>
        )}
        {canShowMore && (
          <button type="button" className={form.secondaryButton} disabled={loading} onClick={() => onSearch(limit + step)}>
            {loading ? 'Searching…' : 'Show more'}
          </button>
        )}
      </div>
    </section>
  );
}
