import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { buildSnapshot } from '../src/build.js';
import { SNAPSHOT_PATH, loadCatalog, loadCatalogProvenance, resolveDelivery, validateCatalog } from '../src/index.js';

const sourcesDir = new URL('../sources/', import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

function findVariant(catalog, variantId) {
  for (const product of catalog.products) {
    const variant = product.variants.find(({ id }) => id === variantId);
    if (variant) {
      const store = catalog.stores.find(({ id }) => id === product.storeId);
      return { variant, product, store };
    }
  }
  throw new Error(`Variant ${variantId} not found.`);
}

describe('loadCatalog', () => {
  it('returns exactly { snapshotAt, stores, products }', async () => {
    const catalog = await loadCatalog();
    assert.deepEqual(Object.keys(catalog), ['snapshotAt', 'stores', 'products']);
    assert.equal(catalog.snapshotAt, '2026-11-28T10:00:00Z');
    assert.deepEqual(catalog.stores.map(({ id }) => id), ['demo-knit-ua', 'demo-nordic-wool']);
    assert.deepEqual(validateCatalog(catalog), []);
  });

  it('returns a fresh copy on every call', async () => {
    const first = await loadCatalog();
    first.products.length = 0;
    const second = await loadCatalog();
    assert.ok(second.products.length > 0);
  });

  it('labels every demo record as synthetic', async () => {
    const catalog = await loadCatalog();
    assert.ok(catalog.stores.every((store) => store.synthetic === true));
    assert.ok(catalog.products.every((product) => product.synthetic === true));
    const { provenance } = await loadCatalogProvenance();
    assert.ok(provenance.every((entry) => entry.synthetic === true && entry.note));
  });
});

describe('committed snapshot', () => {
  it('matches a fresh build from the source records', async () => {
    const manifest = await readJson(new URL('manifest.json', sourcesDir));
    const sources = await Promise.all(manifest.sources.map((file) => readJson(new URL(file, sourcesDir))));
    const committed = JSON.parse(await readFile(SNAPSHOT_PATH, 'utf8'));
    assert.deepEqual(buildSnapshot(manifest, sources), committed);
  });
});

describe('catalog validation', () => {
  it('requires nonblank string product and variant IDs', async () => {
    const catalog = await loadCatalog();
    const [product] = catalog.products;
    delete product.id;
    product.variants[0].id = ' ';
    product.variants[1].id = 42;
    assert.deepEqual(validateCatalog(catalog), [
      'products[0].id is required.',
      'products[0].variants[0].id is required.',
      'products[0].variants[1].id is required.'
    ]);
  });
});

describe('demo dataset', () => {
  it('contains a red 100% cotton M sweater in stock at or below 2,500 UAH with confirmed delivery', async () => {
    const catalog = await loadCatalog();
    const { variant, product, store } = findVariant(catalog, 'dku-relaxed-rib-cotton-red-m');
    assert.equal(variant.size, 'M');
    assert.equal(variant.color, 'red');
    assert.equal(variant.inStock, true);
    assert.ok(variant.priceMinor <= 250000);
    assert.deepEqual(product.composition, [{ fiber: 'cotton', percent: 100 }]);
    const delivery = resolveDelivery('UA', variant, product, store);
    assert.equal(delivery.status, 'confirmed');
    assert.ok(delivery.evidence.sourceUrl && delivery.evidence.checkedAt && delivery.evidence.note);
  });

  it('contains a blend that passes stock, size, color, and budget', async () => {
    const catalog = await loadCatalog();
    const { variant, product } = findVariant(catalog, 'dku-rib-cotton-wool-red-m');
    assert.equal(variant.inStock, true);
    assert.equal(variant.size, 'M');
    assert.equal(variant.color, 'red');
    assert.ok(variant.priceMinor <= 250000);
    assert.deepEqual(product.composition, [{ fiber: 'cotton', percent: 80 }, { fiber: 'wool', percent: 20 }]);
  });

  const deliveryCases = [
    ['dnw-classic-crew-cotton-red-m', 'unavailable', 'product'],
    ['dnw-chunky-cotton-red-m', 'unknown', 'variant'],
    ['dnw-waffle-cotton-red-m', 'unknown', 'product'],
    ['dnw-chunky-cotton-navy-m', 'confirmed', 'store']
  ];

  for (const [variantId, status, level] of deliveryCases) {
    it(`resolves ${variantId} delivery to UA as ${status} at ${level} level`, async () => {
      const catalog = await loadCatalog();
      const { variant, product, store } = findVariant(catalog, variantId);
      const delivery = resolveDelivery('UA', variant, product, store);
      assert.equal(delivery.status, status);
      assert.equal(delivery.level, level);
    });
  }

  it('makes the unavailable and unknown cases pass every earlier check', async () => {
    const catalog = await loadCatalog();
    for (const variantId of ['dnw-classic-crew-cotton-red-m', 'dnw-chunky-cotton-red-m', 'dnw-waffle-cotton-red-m']) {
      const { variant, product } = findVariant(catalog, variantId);
      assert.equal(variant.inStock, true, variantId);
      assert.equal(variant.size.toLowerCase(), 'm', variantId);
      assert.equal(variant.color, 'red', variantId);
      assert.ok(variant.priceMinor <= 250000, variantId);
      assert.deepEqual(product.composition, [{ fiber: 'cotton', percent: 100 }], variantId);
    }
  });

  it('resolves countries without any record to unknown', async () => {
    const catalog = await loadCatalog();
    const { variant, product, store } = findVariant(catalog, 'dku-relaxed-rib-cotton-red-m');
    assert.deepEqual(resolveDelivery('PL', variant, product, store), {
      status: 'unknown', evidence: null, scope: 'country', level: null
    });
  });
});

describe('store policy coverage', () => {
  it('requires explicit category coverage before inheriting a store confirmation', async () => {
    const source = await readJson(new URL('demo-knit-ua.json', sourcesDir));
    delete source.store.deliveryRules.UA[0].coversCategories;
    const snapshot = buildSnapshot({ snapshotAt: '2026-11-28T10:00:00Z' }, [source]);
    const { variant, product, store } = findVariant(snapshot, 'dku-relaxed-rib-cotton-red-m');
    assert.equal(resolveDelivery('UA', variant, product, store).status, 'unknown');
  });

  it('uses evidence from the policy that covers the product category', async () => {
    const source = await readJson(new URL('demo-knit-ua.json', sourcesDir));
    const [sweaterPolicy] = source.store.deliveryRules.UA;
    source.store.deliveryRules.UA.unshift({
      ...sweaterPolicy,
      coversCategories: ['accessory'],
      sourceUrl: 'https://demo-knit-ua.example/accessory-shipping',
      note: 'Accessories ship to Ukraine.'
    });
    const snapshot = buildSnapshot({ snapshotAt: '2026-11-28T10:00:00Z' }, [source]);
    const { variant, product, store } = findVariant(snapshot, 'dku-relaxed-rib-cotton-red-m');
    const delivery = resolveDelivery('UA', variant, product, store);
    assert.equal(delivery.status, 'confirmed');
    assert.equal(delivery.evidence.sourceUrl, sweaterPolicy.sourceUrl);
  });

  it('does not apply a store confirmation to a category the policy does not cover', () => {
    const snapshot = buildSnapshot({ snapshotAt: '2026-11-28T10:00:00Z' }, [{
      store: {
        id: 's', name: 'S', homepageUrl: 'https://s.example', synthetic: true,
        deliveryRules: { UA: [{
          status: 'confirmed', coversCategories: ['sweater'],
          sourceUrl: 'https://s.example/shipping', checkedAt: '2026-11-28T09:00:00Z', note: 'Sweaters ship to Ukraine.'
        }] }
      },
      products: [{
        id: 'p', category: 'coat', title: 'Coat', productUrl: 'https://s.example/p',
        composition: { label: '100% wool', checkedAt: '2026-11-28T09:00:00Z', note: 'Wool.' },
        variants: [{
          id: 'p-m', sizeLabel: 'M', colorLabel: 'black', stockLabel: 'in stock', priceLabel: '3 000 грн',
          checkedAt: '2026-11-28T09:00:00Z', note: 'In stock in M.'
        }]
      }]
    }]);
    const [product] = snapshot.products;
    const delivery = resolveDelivery('UA', product.variants[0], product, snapshot.stores[0]);
    assert.equal(delivery.status, 'unknown');
    assert.equal(delivery.level, 'product');
  });
});
