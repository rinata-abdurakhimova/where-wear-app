import { readFile } from 'node:fs/promises';
import { InterpretationUnavailableError } from '../../../packages/ai/src/errors.js';
import { interpretQuery } from '../../../packages/ai/src/index.js';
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
import { reviewGarmentPhoto, reviewGarmentPhotoWithGemini, reviewWardrobePhoto } from './photo-review.js';
import { interpretSearchChoices, preservesExplicitChoices, refineSearch, verifyRefinementPhotos } from './refine-search.js';
import { createSearchSnapshots } from './search-snapshot.js';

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
const searchPublicWeb = useLiveCatalog && searchKey
  ? createSearchSnapshots(createPublicSearch(searchKey, { readProductPage: readIndexedProductPage, resolveProductLink: resolveWooListing }), {
    isSuccessful: (result) => result.checked,
    hasResults: (result) => result.products.length > 0
  }) : undefined;

async function interpretWithGemini({ query, currency, reference }) {
  try {
    const typed = query ? await interpretQuery({ query, currency }, { provider: 'gemini' })
      : { requirements: {}, preferences: [], warnings: [] };
    const { audience, alternatives, features } = interpretCatalogText(query, currency).requirements;
    if (audience) typed.requirements.audience = audience;
    if (features?.length) typed.requirements.features = features;
    if (alternatives) {
      typed.requirements.alternatives = alternatives;
      if (alternatives.some((option) => option.color)) delete typed.requirements.color;
    }
    return applyPhotoReview(typed, query, reference, catalogPhotoReviewer(query, reviewGarmentPhotoWithGemini));
  } catch (error) {
    const reason = error instanceof InterpretationUnavailableError
      ? error.message
      : 'Unexpected interpretation error.';
    console.warn('Gemini interpretation failed:', reason);
    throw error;
  }
}

const geminiReady = Boolean(process.env.GEMINI_API_KEY?.trim());
const searchLive = useLiveCatalog ? createSearchSnapshots((request) => searchLiveRetailers(request, {
  loadFeedCatalogs, useGeminiSuggestions: useGemini, searchPublicWeb, readProductPage: readIndexedProductPage,
  verifyRefinementPhotos, minimumMatches: 6
})) : undefined;

function catalogPhotoReviewer(query, fallback = reviewGarmentPhoto) {
  const expected = pieceTerms.find(({ pattern }) => query && pattern.test(query))?.en;
  return async (reference) => {
    if (geminiReady) {
      const look = await detectLook(reference).catch(() => null);
      const hints = look && catalogPhotoHints(look, expected);
      if (hints) return hints;
    }
    return fallback(reference);
  };
}

async function interpretLive({ query, currency = 'UAH', reference }) {
  if (query && /(?:^|[^\p{L}])(?:and|or|either|both|або|чи|і|та|й)(?=[^\p{L}]|$)/iu.test(query) &&
      process.env.GEMINI_API_KEY?.trim()) {
    const local = interpretCatalogText(query, currency);
    const model = await interpretSearchChoices(query, currency).catch(() => null);
    if (model && preservesExplicitChoices(local.requirements.alternatives, model.alternatives)) {
      // Keep explicit choices recognized locally when the model returns only shared filters.
      const alternatives = model.alternatives ?? local.requirements.alternatives;
      const requirements = { ...local.requirements, ...model, ...(alternatives && { alternatives }) };
      const varyingFields = new Set((alternatives ?? []).flatMap(Object.keys));
      for (const field of varyingFields) if (field !== 'features' && field !== 'sleeve') delete requirements[field];
      if (varyingFields.has('sleeve') && requirements.features) {
        requirements.features = requirements.features.filter((feature) => !sleeveLengths.includes(feature));
      }
      const warnings = local.warnings.filter((warning) =>
        !(varyingFields.has('size') && warning.startsWith('Choose one size')) &&
        !(varyingFields.has('color') && warning.startsWith('Choose one color')));
      return applyPhotoReview({ ...local, requirements, warnings }, query, reference, catalogPhotoReviewer(query));
    }
    return applyPhotoReview(local, query, reference, catalogPhotoReviewer(query));
  }
  return useGemini ? interpretWithGemini({ query, currency, reference }) : interpretCatalog({ query, currency, reference }, catalogPhotoReviewer(query));
}

const app = createApp({
  loadCatalog: () => catalog,
  refineLive: searchPublicWeb && process.env.GEMINI_API_KEY?.trim() ? refineSearch : undefined,
  wardrobeReview: reviewWardrobePhoto,
  wardrobeReviewSecret: process.env.WARDROBE_REVIEW_SECRET,
  interpretQuery: useLiveCatalog ? interpretLive : undefined,
  searchLive: searchLive && createCatalogSearch(searchLive, geminiReady ? {} : { localize: null }),
  detectLook: geminiReady ? detectLook : undefined,
  searchLook: searchLive && createLookSearch(searchLive, geminiReady ? {} : { localize: null })
});

app.listen(port, host, () => {
  console.log(`WhereWear API listening at http://${host}:${port} (${useLiveCatalog ? 'live retailer search' : 'demo catalog'})`);
  if (useLiveCatalog) {
    console.log(geminiReady ? 'Shop the Look: photo detection enabled.' : 'Shop the Look: set GEMINI_API_KEY to detect pieces in photos.');
    console.log(searchPublicWeb ? 'Public web search: Google via Serper.' : 'Public web search: set SERPER_API_KEY to enable Google results.');
  }
});
