import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createFeedCatalogReader, readFeedSettings } from './feed-store.js';
import { applyPhotoReview, interpretCatalog, interpretCatalogText } from './interpret-catalog.js';
import { searchLiveRetailers } from './live-search.js';
import { detectLook } from '../../../packages/ai/src/look.js';
import { createCatalogSearch, catalogPhotoHints } from './catalog-search-quality.js';
import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';
import { createLookSearch } from './look-search.js';
import { loadOptionalEnv } from './local-env.js';
import { createPublicSearch } from './public-search.js';
import { readIndexedProductPage } from './indexed-product-details.js';
import { resolveWooListing } from './retailer-product.js';
import { sleeveLengths } from './listing-features.js';
import { reviewGarmentPhoto, reviewGarmentPhotoWithGemini, reviewWardrobePhoto, reviewWardrobePhotoWithGemini } from './photo-review.js';
import { interpretShoppingQuery, preservesExplicitChoices, refineSearch, verifyRefinementPhotos } from './refine-search.js';
import { createSearchSnapshots } from './search-snapshot.js';
import { createInterfaceTranslations } from './interface-language.js';
import { createDeliveryJobs } from './delivery-jobs.js';
import { createDeliveryVerifier } from './delivery-verification.js';
import { createPhotoColorReader } from './card-details.js';
import { createRetailerSearchFallback } from './retailer-search-fallback.js';
import { wardrobeReviewSecret } from '../../../packages/ai/src/wardrobe-review-secret.js';

const useGemini = process.argv.includes('--gemini');
const useLiveCatalog = useGemini || process.argv.includes('--live') || process.argv.includes('--catalog');
loadOptionalEnv();
if (useLiveCatalog) loadOptionalEnv(new URL('../../../packages/ai/.env', import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

if (useGemini && !process.env.GEMINI_API_KEY?.trim()) {
  throw new Error('Set GEMINI_API_KEY in the API environment or in packages/ai/.env to use Gemini.');
}

const catalogPath = new URL('../fixtures/catalog.json', import.meta.url);
const catalog = useLiveCatalog ? undefined : JSON.parse(await readFile(catalogPath, 'utf8'));
const feedSettings = useLiveCatalog ? await readFeedSettings() : null;
const loadFeedCatalogs = feedSettings ? createFeedCatalogReader(feedSettings) : undefined;
const searchKey = process.env.SERPER_API_KEY?.trim();
const searchPrimary = searchKey && createPublicSearch(searchKey, { readProductPage: readIndexedProductPage, resolveProductLink: resolveWooListing });
const searchPublicWeb = useLiveCatalog
  ? createSearchSnapshots(createRetailerSearchFallback(searchPrimary || undefined, { readProductPage: readIndexedProductPage }), {
    isSuccessful: (result) => result.checked,
    hasResults: (result) => result.products.length > 0
  }) : undefined;

const geminiReady = Boolean(process.env.GEMINI_API_KEY?.trim());
const onRender = process.env.RENDER === 'true';
// Loading CLIP can exhaust the Render Free instance, including during a provider outage.
const catalogPhotoFallback = onRender
  ? (reference) => reviewGarmentPhotoWithGemini(reference, { useLocalFallback: false })
  : useGemini ? reviewGarmentPhotoWithGemini : reviewGarmentPhoto;
const understandQuery = createSearchSnapshots(({ query, currency }) => interpretShoppingQuery(query, currency), {
  isSuccessful: () => true, hasResults: () => true
});
const searchLive = useLiveCatalog ? createSearchSnapshots((request) => searchLiveRetailers(request, {
  loadFeedCatalogs, useGeminiSuggestions: useGemini, searchPublicWeb, readProductPage: readIndexedProductPage,
  verifyRefinementPhotos, minimumMatches: 6
})) : undefined;

function catalogPhotoReviewer(query) {
  const expected = pieceTerms.find(({ pattern }) => query && pattern.test(query))?.en;
  return async (reference) => {
    if (geminiReady) {
      const look = await detectLook(reference).catch(() => null);
      const hints = look && catalogPhotoHints(look, expected);
      if (hints) return hints;
    }
    return catalogPhotoFallback(reference);
  };
}

async function interpretLive({ query, currency = 'UAH', reference }) {
  const model = query && geminiReady && await understandQuery({ query, currency }).catch(() => null);
  if (!model) return interpretCatalog({ query, currency, reference }, catalogPhotoReviewer(query));

  const { catalogQuery } = model;
  const local = interpretCatalogText(catalogQuery, currency);
  const parsed = model.requirements;
  const alternatives = preservesExplicitChoices(local.requirements.alternatives, parsed.alternatives)
    ? parsed.alternatives ?? local.requirements.alternatives : local.requirements.alternatives;
  const requirements = { ...parsed, ...local.requirements, ...(alternatives && { alternatives }) };
  const varyingFields = new Set((alternatives ?? []).flatMap(Object.keys));
  for (const field of varyingFields) if (field !== 'features' && field !== 'sleeve') delete requirements[field];
  if (varyingFields.has('sleeve') && requirements.features) {
    requirements.features = requirements.features.filter((feature) => !sleeveLengths.includes(feature));
  }
  if (local.warnings.some((warning) => /currency|positive maximum price/i.test(warning))) delete requirements.maxPriceMinor;
  const warnings = local.warnings.filter((warning) =>
    !(varyingFields.has('size') && warning.startsWith('Choose one size')) &&
    !(varyingFields.has('color') && warning.startsWith('Choose one color')));
  return applyPhotoReview({ ...local, catalogQuery, requirements, warnings }, catalogQuery, reference, catalogPhotoReviewer(catalogQuery));
}

const searchCatalog = searchLive && createCatalogSearch(searchLive, geminiReady ? {} : { localize: null });

const app = createApp({
  loadCatalog: () => catalog,
  devRevision: process.env.WHERE_WEAR_DEV_REVISION,
  deliveryJobs: useLiveCatalog ? createDeliveryJobs({
    forSearch: createDeliveryVerifier({ useGemini: geminiReady, findPolicyUrls: searchPrimary?.policyUrls }),
    readPhotoColors: createPhotoColorReader(geminiReady ? {} : { generate: null })
  }) : undefined,
  loadInterface: geminiReady ? createInterfaceTranslations() : undefined,
  refineLive: searchPublicWeb && process.env.GEMINI_API_KEY?.trim() ? refineSearch : undefined,
  wardrobeReview: onRender ? reviewWardrobePhotoWithGemini : reviewWardrobePhoto,
  wardrobeReviewSecret: wardrobeReviewSecret(fileURLToPath(new URL('../../../', import.meta.url)),
    ['127.0.0.1', 'localhost', '::1'].includes(host)),
  interpretQuery: useLiveCatalog ? interpretLive : undefined,
  searchLive: searchCatalog && (async (search) => {
    if (!search.query || search.queryReviewed || search.refined || !geminiReady) return searchCatalog(search);
    const interpreted = await interpretLive(search);
    if (!interpreted.catalogQuery) return searchCatalog(search);
    return searchCatalog({
      ...search, query: interpreted.catalogQuery, queryReviewed: true,
      requirements: { ...interpreted.requirements, ...search.requirements },
      preferences: [...new Set([...interpreted.preferences, ...search.preferences])]
    });
  }),
  detectLook: geminiReady ? detectLook : undefined,
  searchLook: searchLive && createLookSearch(searchLive, geminiReady ? {} : { localize: null })
});

app.listen(port, host, () => {
  console.log(`WhereWear API listening at http://${host}:${port} (${useLiveCatalog ? 'live retailer search' : 'demo catalog'})`);
  if (useLiveCatalog) {
    console.log(geminiReady ? 'Shop the Look: photo detection enabled.' : 'Shop the Look: set GEMINI_API_KEY to detect pieces in photos.');
    console.log(searchPrimary ? 'Public web search: Google via Serper with retailer fallback search.'
      : 'Public web search: retailer fallback search. Set SERPER_API_KEY to enable Google results.');
  }
});
