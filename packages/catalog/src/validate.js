const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const LOWERCASE_TERM = /^[a-z][a-z -]*$/;
const STATUSES = new Set(['confirmed', 'unavailable', 'unknown']);
const SCOPES = new Set(['country', 'restricted']);

const isUtcTimestamp = (value) =>
  typeof value === 'string' && UTC_ISO.test(value) && !Number.isNaN(Date.parse(value));

const isUrl = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

function checkEvidence(errors, path, evidence, { nullable }) {
  if (evidence === null && nullable) return;
  if (!evidence || typeof evidence !== 'object') {
    errors.push(`${path} must be an evidence object${nullable ? ' or null' : ''}.`);
    return;
  }
  if (!isUrl(evidence.sourceUrl)) errors.push(`${path}.sourceUrl must be an http(s) URL.`);
  if (!isUtcTimestamp(evidence.checkedAt)) errors.push(`${path}.checkedAt must be a UTC ISO timestamp.`);
  if (typeof evidence.note !== 'string' || !evidence.note.trim()) errors.push(`${path}.note must be text.`);
}

function checkDelivery(errors, path, deliveryByCountry) {
  if (!deliveryByCountry || typeof deliveryByCountry !== 'object') {
    errors.push(`${path} must be an object.`);
    return;
  }
  for (const [country, rule] of Object.entries(deliveryByCountry)) {
    const rulePath = `${path}.${country}`;
    if (!/^[A-Z]{2}$/.test(country)) errors.push(`${rulePath}: country must be a two-letter code.`);
    if (!STATUSES.has(rule?.status)) errors.push(`${rulePath}.status is invalid.`);
    if (!SCOPES.has(rule?.scope)) errors.push(`${rulePath}.scope is invalid.`);
    checkEvidence(errors, `${rulePath}.evidence`, rule?.evidence ?? null, { nullable: true });
    if (rule?.status === 'confirmed' && (!rule.evidence || rule.scope !== 'country')) {
      errors.push(`${rulePath}: confirmed delivery needs evidence and country scope.`);
    }
  }
}

function checkComposition(errors, path, composition) {
  if (composition === null) return;
  if (!Array.isArray(composition) || composition.length === 0) {
    errors.push(`${path} must be a non-empty array or null.`);
    return;
  }
  let total = 0;
  for (const [index, entry] of composition.entries()) {
    if (!LOWERCASE_TERM.test(entry?.fiber ?? '')) errors.push(`${path}[${index}].fiber must be lowercase English.`);
    if (!Number.isFinite(entry?.percent) || entry.percent <= 0 || entry.percent > 100) {
      errors.push(`${path}[${index}].percent must be in (0, 100].`);
    }
    total += entry?.percent ?? 0;
  }
  if (Math.abs(total - 100) > 1e-9) errors.push(`${path} must add up to 100%.`);
}

/** Returns a list of English error messages. An empty list means the catalog is valid. */
export function validateCatalog(catalog) {
  const errors = [];
  if (!isUtcTimestamp(catalog?.snapshotAt)) errors.push('snapshotAt must be a UTC ISO timestamp.');
  if (!Array.isArray(catalog?.stores)) errors.push('stores must be an array.');
  if (!Array.isArray(catalog?.products)) errors.push('products must be an array.');
  if (errors.length) return errors;

  const storeIds = new Set();
  for (const [index, store] of catalog.stores.entries()) {
    const path = `stores[${index}]`;
    if (typeof store.id !== 'string' || !store.id) errors.push(`${path}.id is required.`);
    if (storeIds.has(store.id)) errors.push(`${path}.id "${store.id}" is duplicated.`);
    storeIds.add(store.id);
    if (typeof store.name !== 'string' || !store.name) errors.push(`${path}.name is required.`);
    if (!isUrl(store.homepageUrl)) errors.push(`${path}.homepageUrl must be an http(s) URL.`);
    checkDelivery(errors, `${path}.deliveryByCountry`, store.deliveryByCountry);
  }

  const productIds = new Set();
  const variantIds = new Set();
  for (const [index, product] of catalog.products.entries()) {
    const path = `products[${index}]`;
    if (typeof product.id !== 'string' || !product.id.trim()) errors.push(`${path}.id is required.`);
    if (productIds.has(product.id)) errors.push(`${path}.id "${product.id}" is duplicated.`);
    productIds.add(product.id);
    if (!storeIds.has(product.storeId)) errors.push(`${path}.storeId "${product.storeId}" is unknown.`);
    if (typeof product.title !== 'string' || !product.title) errors.push(`${path}.title is required.`);
    if (!isUrl(product.productUrl)) errors.push(`${path}.productUrl must be an http(s) URL.`);
    if (product.imageUrl !== null && !isUrl(product.imageUrl)) errors.push(`${path}.imageUrl must be a URL or null.`);
    if (product.sizeChartUrl !== null && !isUrl(product.sizeChartUrl)) {
      errors.push(`${path}.sizeChartUrl must be a URL or null.`);
    }
    checkComposition(errors, `${path}.composition`, product.composition);
    checkEvidence(errors, `${path}.compositionEvidence`, product.compositionEvidence, { nullable: true });
    if (!Array.isArray(product.styleTags) || !product.styleTags.every((tag) => LOWERCASE_TERM.test(tag))) {
      errors.push(`${path}.styleTags must be lowercase English terms.`);
    }
    checkDelivery(errors, `${path}.deliveryByCountry`, product.deliveryByCountry);

    if (!Array.isArray(product.variants) || product.variants.length === 0) {
      errors.push(`${path}.variants must be a non-empty array.`);
      continue;
    }
    for (const [variantIndex, variant] of product.variants.entries()) {
      const variantPath = `${path}.variants[${variantIndex}]`;
      if (typeof variant.id !== 'string' || !variant.id.trim()) errors.push(`${variantPath}.id is required.`);
      if (variantIds.has(variant.id)) errors.push(`${variantPath}.id "${variant.id}" is duplicated.`);
      variantIds.add(variant.id);
      if (typeof variant.size !== 'string' || !variant.size.trim()) errors.push(`${variantPath}.size is required.`);
      if (!LOWERCASE_TERM.test(variant.color ?? '')) errors.push(`${variantPath}.color must be lowercase English.`);
      if (![true, false, null].includes(variant.inStock)) errors.push(`${variantPath}.inStock must be true, false, or null.`);
      if (!Number.isSafeInteger(variant.priceMinor) || variant.priceMinor < 0) {
        errors.push(`${variantPath}.priceMinor must be a non-negative integer.`);
      }
      if (variant.currency !== 'UAH') errors.push(`${variantPath}.currency must be UAH.`);
      checkEvidence(errors, `${variantPath}.sizeEvidence`, variant.sizeEvidence, { nullable: true });
      checkDelivery(errors, `${variantPath}.deliveryByCountry`, variant.deliveryByCountry);
    }
  }
  return errors;
}
