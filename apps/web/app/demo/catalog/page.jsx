import Link from 'next/link';
import catalog from '../../../fixtures/catalog.json';
import { formatDate, formatPrice } from '../../../lib/format';
import styles from './page.module.scss';

export const metadata = { title: 'Demo catalog — WhereWear' };

export default function DemoCatalog() {
  return (
    <main className={styles.catalog}>
      <Link href="/search">← Back to search</Link>
      <h1>Demo catalog</h1>
      <p>These synthetic listings show how WhereWear presents size, composition, and delivery evidence.</p>
      <p>Catalog snapshot <time dateTime={catalog.snapshotAt}>{formatDate(catalog.snapshotAt)}</time></p>
      {catalog.stores.map((store) => (
        <section key={store.id} id={store.id}>
          <h2>{store.name}</h2>
          {catalog.variants.filter(({ result }) => result.storeId === store.id).map(({ result }) => (
            <article key={result.variantId} id={result.productId}>
              <h3>{result.title}</h3>
              <p>{formatPrice(result.priceMinor, result.currency)} · Size {result.size} · {result.color}</p>
              <dl>
                {[
                  ['size', 'Size and stock', result.sizeEvidence],
                  ['fabric', 'Composition', result.compositionEvidence],
                  ['delivery', 'Delivery policy', result.deliveryEvidence],
                ].map(([anchor, label, evidence]) => (
                  <div id={`${result.productId}-${anchor}`} key={anchor}>
                    <dt>{label}</dt>
                    <dd>{evidence.note} Checked <time dateTime={evidence.checkedAt}>{formatDate(evidence.checkedAt)}</time>.</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
