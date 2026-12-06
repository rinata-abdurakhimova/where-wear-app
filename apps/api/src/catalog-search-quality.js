import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';
import { detailKind } from '../../../packages/ai/src/look-terms.js';
import { listingStyleTags, patternOptions } from '../../../packages/ai/src/wardrobe.js';
import { createPieceDescription, rankByTraits } from './look-search.js';
import { isPreferredFashionRetailer } from './retailer-source.js';
import { pieceSearchText } from './live-search.js';

const marketLanguage = (country) => new Intl.Locale('und-' + country).maximize().language;
const englishWords = new Set(['with', 'without', 'for', 'and', 'the', 'women', 'woman', 'men', 'man', 'kids', 'long', 'short',
  'sleeve', 'sleeves', 'sleeveless', 'size', 'black', 'white', 'red', 'blue', 'green', 'pink', 'grey', 'gray', 'brown', 'beige',
  'navy', 'yellow', 'purple', 'cotton', 'linen', 'wool', 'leather', 'dress', 'trousers', 'pants', ...pieceTerms.map(({ en }) => en)]);

/** A shopper abroad may describe the item in English, or in Latin script for a Cyrillic market, as in "white shirt" for Ukraine. */
function foreignToMarket(query, country) {
  const language = marketLanguage(country);
  if (language === 'en' || !/\p{L}/u.test(query)) return false;
  if (['uk', 'ru', 'be', 'bg', 'sr', 'mk', 'kk'].includes(language) && !/\p{Script=Cyrillic}/u.test(query)) return true;
  return (query.toLowerCase().match(/[a-z]+(?:'s)?/gu) ?? []).some((word) => englishWords.has(word.replace(/'s$/u, '')));
}

function describeCatalogPiece({ query, preferences, requirements, referenceCuts = [] }) {
  const category = requirements.garment ?? pieceTerms.find(({ pattern }) => pattern.test(query))?.en;
  if (!category) return null;

  // Negative wording stays in the original query and the required detail checks.
  const positiveQuery = query.split(/(?:^|[^\p{L}])(?:not|no|without|без)\s+/iu)[0];
  const tags = [...new Set([...listingStyleTags(positiveQuery), ...preferences.flatMap((hint) => listingStyleTags(hint))])];
  const patterns = tags.filter((tag) => patternOptions.includes(tag)).slice(0, 2);
  const cuts = (referenceCuts.length ? referenceCuts : tags.filter((tag) => !patternOptions.includes(tag))).slice(0, 2);
  const details = [...new Set([...(requirements.features ?? []), ...preferences])].slice(0, 5);
  // The shopper's words carry traits that are not filters, such as linen or midi, into the localized wording.
  const name = query.trim().slice(0, 60) || category;
  return {
    name, categories: [category], colors: requirements.color ? [requirements.color] : [],
    cuts, patterns, details: [...new Set([...details, requirements.appearance].filter(Boolean))].slice(0, 5)
  };
}

export function createCatalogSearch(searchLive, { localize } = {}) {
  const describe = createPieceDescription(localize);
  return async function searchWithCatalogTraits(search) {
    const piece = describeCatalogPiece(search);
    if (!piece) return searchLive(search);

    const { queries, simpler, traits, avoid } = await describe({ piece, search });
    const { query, requirements, country, refined, preferredColor } = search;
    const wardrobeColor = !refined && !requirements.color && preferredColor
      ? pieceSearchText(piece.categories[0], country, { ...requirements, color: preferredColor }, [...piece.cuts, ...piece.patterns]) : null;
    const broadDenim = !refined && piece.categories[0] === 'jeans' && !requirements.color &&
      !requirements.alternatives?.length && !piece.cuts.length && !piece.patterns.length && !piece.details.length;
    const sparkleDenim = refined && piece.categories[0] === 'jeans' && requirements.features?.includes('sparkle');
    const sparkleTerms = country === 'UA' ? ['зі стразами', 'з кристалами', 'з блискітками'] : ['rhinestone', 'crystal embellished', 'glitter'];
    const sparkleQueries = sparkleDenim ? sparkleTerms.map((term) =>
      pieceSearchText(piece.categories[0], country, { ...requirements, features: [] }, [...piece.cuts, term])) : [];
    if (sparkleDenim && country === 'UA' && !search.favoriteWebsites?.length) {
      sparkleQueries.push(sparkleQueries[0] + ' (Answear OR Reserved OR Cropp OR Mango)');
    }
    const targetedDenim = broadDenim ? (country === 'UA'
      ? ['сині темно-сині джинси ' + (requirements.audience === 'men' ? 'чоловічі' : requirements.audience === 'women' ? 'жіночі' : ''),
        'чорні джинси ' + (requirements.audience === 'men' ? 'чоловічі' : requirements.audience === 'women' ? 'жіночі' : ''),
        'джинси ' + (requirements.audience === 'men' ? 'чоловічі' : requirements.audience === 'women' ? 'жіночі' : '') + ' (Reserved OR Cropp OR Sinsay OR Mango OR Zara)']
      : ['blue dark wash jeans', 'black jeans', 'jeans (Mango OR Zara OR H&M)']) : [];
    // A query in another language finds shops that do not deliver to the market, so the localized wording leads.
    const foreignQuery = !refined && queries.length && foreignToMarket(query, country);
    // Grouped alternatives keep their own search terms and filter combinations.
    const request = requirements.alternatives?.length ? search : {
      ...search, ...(foreignQuery && { searchText: queries[0] }),
      alternateSearchTexts: [...new Set([wardrobeColor, ...targetedDenim.map((text) => text.trim()), ...sparkleQueries,
        ...(search.alternateSearchTexts ?? []), ...queries])]
        .filter((value) => value && value.toLowerCase() !== query.toLowerCase()).slice(0, 4),
      fallbackSearchText: simpler || pieceSearchText(piece.categories[0], country, requirements,
        [...piece.cuts, ...piece.patterns.filter((pattern) => pattern !== 'solid')])
    };
    const result = await searchLive(request);
    const kind = detailKind(piece.categories);
    const defaultDenimScore = (listing) => {
      const colors = (listing.colors ?? []).map((color) => color.toLowerCase());
      const title = listing.title;
      const regularColor = colors.some((color) => /^(?:blue|navy|black|син\p{L}*|темно-син\p{L}*|чорн\p{L}*)$/iu.test(color));
      const print = /graphic print|printed|embellish|з принт|візерунк|страз|паєтк/iu.test(title);
      const store = isPreferredFashionRetailer(listing);
      return Number(regularColor) * 2 + Number(Boolean(listing.imageUrl)) + Number(store) * 4 - Number(print) * 4;
    };
    const garmentWords = pieceTerms.filter(({ en }) => piece.categories.includes(en)).map(({ pattern }) => pattern);
    return {
      ...result,
      ...Object.fromEntries(['discovery', 'unconfirmed', 'similar'].map((key) =>
        [key, broadDenim ? [...(result[key] ?? [])].sort((a, b) => defaultDenimScore(b) - defaultDenimScore(a))
          : rankByTraits([...(result[key] ?? [])].sort((a, b) =>
            Number(Boolean(b.imageUrl) && isPreferredFashionRetailer(b)) - Number(Boolean(a.imageUrl) && isPreferredFashionRetailer(a)) ||
            Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl))), traits, avoid, kind, garmentWords)]))
    };
  };
}

export function catalogPhotoHints({ pieces }, expectedGarment) {
  const matching = expectedGarment ? pieces.filter(({ categories }) => categories.includes(expectedGarment)) : pieces;
  if (matching.length !== 1 || (!expectedGarment && matching[0].categories.length !== 1)) return null;
  const { categories: [category], colors, cuts, patterns, details } = matching[0];
  if (category === 'other') return null;
  const garment = expectedGarment ?? category;
  const styleHints = [...new Set([...cuts, ...patterns.filter((pattern) => pattern !== 'solid'), ...details])].slice(0, 5);
  return { preferences: [garment, ...styleHints], styleHints, photoFilters: {
    garment, ...(colors.length === 1 && { color: colors[0] })
  } };
}
