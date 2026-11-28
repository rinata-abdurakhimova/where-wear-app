import catalog from '../fixtures/catalog.json';

export const demoQuery = 'Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.';
export const demoRequirements = {
  size: 'M',
  color: 'red',
  maxPriceMinor: 250000,
  fabric: { fiber: 'cotton', minPercent: 100 },
};
export const demoPreferences = ['relaxed fit'];
export const unsupportedDestination = 'We don’t cover this destination yet.';
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const maxPhotoBytes = 5 * 1024 * 1024;

const delay = () => new Promise((resolve) => setTimeout(resolve, 250));

class MockApiError extends Error {
  constructor(code, message) {
    super(message);
    this.body = { error: { code, message } };
  }
}

function requireUkraine(country) {
  if (!/^[A-Z]{2}$/.test(country ?? '')) {
    throw new MockApiError('INVALID_INPUT', 'Choose a delivery country.');
  }
  if (country !== 'UA') {
    throw new MockApiError('UNSUPPORTED_DESTINATION', unsupportedDestination);
  }
}

export async function listStores(params) {
  await delay();
  requireUkraine(params.get('country'));
  return { stores: catalog.stores };
}

export async function interpretRequest(form) {
  await delay();
  const query = String(form.get('query') ?? '').trim();
  const photo = form.get('reference');
  if (!query && !photo) {
    throw new MockApiError('INVALID_INPUT', 'Describe a garment or add a reference photo.');
  }
  if (photo && (!photoTypes.includes(photo.type) || photo.size > maxPhotoBytes || !photo.size)) {
    throw new MockApiError('INVALID_INPUT', 'Choose a JPEG, PNG or WebP image up to 5 MiB.');
  }
  if (query.toLowerCase() === demoQuery.toLowerCase()) {
    return {
      requirements: demoRequirements,
      preferences: photo ? [...demoPreferences, 'ribbed'] : demoPreferences,
      warnings: photo ? ['The demo uses a sample photo preference.'] : [],
    };
  }
  if (!query) {
    return {
      requirements: {},
      preferences: ['red', 'ribbed'],
      warnings: ['The demo uses sample photo preferences. Set any required filters below.'],
    };
  }
  return {
    requirements: {},
    preferences: [],
    warnings: ['This request is outside the text demo. Set the filters manually or try the example query.'],
  };
}

function firstExclusion(result, { currency, requirements }, delivery) {
  const { size, color, maxPriceMinor, fabric } = requirements;
  if (!result.sizeEvidence) return 'stock';
  if (size && result.size.toLowerCase() !== size.toLowerCase()) return 'size';
  if (color && color !== result.color) return 'color';
  if (result.currency !== currency || result.priceMinor > (maxPriceMinor ?? Infinity)) return 'budget';
  if (fabric) {
    const fibers = result.composition?.filter(({ fiber }) => fiber === fabric.fiber);
    if (!fibers?.length || fibers.reduce((total, { percent }) => total + percent, 0) < fabric.minPercent) {
      return 'fabric';
    }
  }
  if (delivery !== 'confirmed') return `delivery_${delivery}`;
}

function fixtureSearch(request) {
  requireUkraine(request.country);
  if (request.currency !== 'UAH' || !request.storeIds.length ||
      request.storeIds.some((id) => !catalog.stores.some((store) => store.id === id))) {
    throw new MockApiError('INVALID_INPUT', 'Choose at least one supported store and use UAH.');
  }
  const excludedCounts = {
    stock: 0, size: 0, color: 0, budget: 0, fabric: 0,
    delivery_unavailable: 0, delivery_unknown: 0,
  };
  const matches = [];
  const preferences = new Set(request.preferences.map((preference) => preference.trim().toLowerCase()));
  for (const { result, delivery, tags } of catalog.variants) {
    if (!request.storeIds.includes(result.storeId)) continue;
    const reason = firstExclusion(result, request, delivery);
    if (reason) {
      excludedCounts[reason]++;
      continue;
    }
    const score = [...new Set([...tags, result.color])].filter((tag) => preferences.has(tag)).length;
    matches.push({ result, score });
  }
  matches.sort((a, b) => b.score - a.score || a.result.priceMinor - b.result.priceMinor ||
    a.result.variantId.localeCompare(b.result.variantId));
  return { results: matches.map(({ result }) => result), excludedCounts, snapshotAt: catalog.snapshotAt };
}

export const demoResults = fixtureSearch({
  country: 'UA',
  currency: 'UAH',
  storeIds: catalog.stores.map(({ id }) => id),
  requirements: demoRequirements,
  preferences: demoPreferences,
});

export async function searchMatches(payload) {
  await delay();
  return fixtureSearch({
    requirements: {},
    preferences: [],
    ...payload,
  });
}
