// Prints every variant in the snapshot with its resolved delivery for a country.
//   npm run demo            (defaults to UA)
//   npm run demo -- PL
import { loadCatalog, resolveDelivery } from '../src/index.js';

const country = (process.argv[2] ?? 'UA').toUpperCase();
const { snapshotAt, stores, products } = await loadCatalog();
const storesById = new Map(stores.map((store) => [store.id, store]));
const formatPrice = (minor) => `${(minor / 100).toLocaleString('en-US')} UAH`;
const formatComposition = (composition) =>
  composition ? composition.map(({ fiber, percent }) => `${percent}% ${fiber}`).join(', ') : 'undocumented';

console.log(`Catalog snapshot ${snapshotAt}, delivery to ${country}\n`);
for (const product of products) {
  const store = storesById.get(product.storeId);
  console.log(`${store.name}${store.synthetic ? ' (synthetic)' : ''} | ${product.title} | ${formatComposition(product.composition)}`);
  for (const variant of product.variants) {
    const delivery = resolveDelivery(country, variant, product, store);
    const stock = variant.inStock === null ? 'stock unknown' : variant.inStock ? 'in stock' : 'out of stock';
    console.log(
      `  ${variant.id.padEnd(36)} ${variant.size.padEnd(3)} ${variant.color.padEnd(6)} ` +
      `${formatPrice(variant.priceMinor).padEnd(10)} ${stock.padEnd(13)} ` +
      `delivery ${delivery.status} (${delivery.level ?? 'no record'})`
    );
  }
}
