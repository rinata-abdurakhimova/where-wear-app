import {
  normalizeColor,
  normalizeDeliveryByCountry,
  normalizeDeliveryRule,
  normalizeDescriptor,
  normalizeStock,
  parseComposition,
  parsePriceMinor
} from './normalize.js';

const CURRENCY = 'UAH';

/**
 * A store-level confirmation applies to a product only when the cited policy
 * covers the product's category. When the available records differ by
 * category, carry the applicable decision and evidence on the product.
 */
function applyStoreCoverage(storeRules, product, productDelivery) {
  for (const [country, records] of Object.entries(storeRules ?? {})) {
    if (productDelivery[country] || records.length === 0) continue;
    const applicable = records.filter(({ coversCategories, status, restriction }) =>
      coversCategories
        ? coversCategories.includes(product.category)
        : status !== 'confirmed' || Boolean(restriction)
    );
    if (applicable.length === records.length) continue;
    productDelivery[country] = normalizeDeliveryRule(applicable) ??
      { status: 'unknown', scope: 'country', evidence: null };
  }
  return productDelivery;
}

function buildVariant(source, product) {
  const priceMinor = parsePriceMinor(source.priceLabel);
  if (priceMinor === null) {
    throw new Error(`Variant ${source.id}: cannot read a UAH price from "${source.priceLabel}".`);
  }
  return {
    id: source.id,
    size: source.sizeLabel.trim(),
    color: normalizeColor(source.colorLabel),
    inStock: normalizeStock(source.stockLabel),
    priceMinor,
    currency: CURRENCY,
    sizeEvidence: {
      sourceUrl: source.sourceUrl ?? product.productUrl,
      checkedAt: source.checkedAt,
      note: source.note
    },
    deliveryByCountry: normalizeDeliveryByCountry(source.deliveryRules)
  };
}

function buildProduct(source, store) {
  const composition = parseComposition(source.composition?.label);
  const compositionEvidence = source.composition?.note
    ? {
        sourceUrl: source.composition.sourceUrl ?? source.productUrl,
        checkedAt: source.composition.checkedAt,
        note: source.composition.note
      }
    : null;

  return {
    id: source.id,
    storeId: store.id,
    title: source.title,
    sourceTitle: source.sourceTitle,
    productUrl: source.productUrl,
    imageUrl: source.imageUrl ?? null,
    composition,
    compositionEvidence,
    sizeChartUrl: source.sizeChartUrl ?? null,
    styleTags: [...new Set((source.descriptors ?? []).map(normalizeDescriptor))],
    synthetic: store.synthetic === true,
    deliveryByCountry: applyStoreCoverage(
      store.deliveryRules,
      source,
      normalizeDeliveryByCountry(source.deliveryRules)
    ),
    variants: source.variants.map((variant) => buildVariant(variant, source))
  };
}

/**
 * Builds a catalog snapshot from a manifest and its parsed source files.
 * The output is deterministic: it depends only on the inputs.
 */
export function buildSnapshot(manifest, sources) {
  const stores = [];
  const products = [];
  const provenance = [];

  for (const { store, products: sourceProducts } of sources) {
    stores.push({
      id: store.id,
      name: store.name,
      homepageUrl: store.homepageUrl,
      synthetic: store.synthetic === true,
      deliveryByCountry: normalizeDeliveryByCountry(store.deliveryRules)
    });
    provenance.push({
      storeId: store.id,
      sourceLanguage: store.language,
      synthetic: store.synthetic === true,
      note: store.provenance
    });
    for (const product of sourceProducts) products.push(buildProduct(product, store));
  }

  return {
    snapshotAt: manifest.snapshotAt,
    description: manifest.description,
    provenance,
    stores,
    products
  };
}
