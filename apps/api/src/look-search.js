import { localizePiece, pieceTraits } from '../../../packages/ai/src/look.js';
import { hasSoftColor, lookCategories, lookColors, maxOptions, pieceVariants, specificCategories } from '../../../packages/ai/src/look-terms.js';
import { accessoryTerms } from '../../../packages/ai/src/garment-terms.js';
import { pieceSearchText } from './live-search.js';
import { createSearchSnapshots } from './search-snapshot.js';
import { InputError, isNonblank, validateSearch } from './validation.js';

const isOptions = (values, isOption) => Array.isArray(values) && values.length <= maxOptions &&
  new Set(values).size === values.length && values.every(isOption);
const isText = (value) => typeof value === 'string' && value.trim().length <= 60;

function readPiece(piece) {
  const { name, categories, colors = [], cuts = [], patterns = [], details = [] } = piece ?? {};
  if (!isNonblank(name) || !isText(name)) throw new InputError('Name the piece in up to 60 characters.');
  if (!isOptions(categories, (value) => lookCategories.includes(value)) || !categories.length ||
      (categories.length > 1 && categories.includes('other'))) {
    throw new InputError('Choose one or two supported piece types.');
  }
  if (!isOptions(colors, (value) => lookColors.includes(value))) throw new InputError('Choose up to two supported colors.');
  const isShort = (value) => isNonblank(value) && isText(value);
  if (!isOptions(cuts, isShort) || !isOptions(patterns, isShort)) {
    throw new InputError('Use up to two short cut and pattern descriptions.');
  }
  if (!Array.isArray(details) || details.length > 5 || !details.every((detail) => isNonblank(detail) && isText(detail))) {
    throw new InputError('Enter up to five short details.');
  }
  const tidy = (value) => value.trim().toLowerCase();
  return { name: name.trim(), categories: specificCategories(categories), colors, cuts: cuts.map(tidy), patterns: patterns.map(tidy), details: details.map(tidy) };
}

/** Two types or two colors become alternatives that a listing can match either way. */
function pieceFilters({ categories, colors, ...piece }) {
  const options = { garment: categories.filter((value) => value !== 'other'),
    color: hasSoftColor({ categories, colors, ...piece }) ? [] : colors };
  const filters = {};
  let alternatives = [{}];
  for (const [field, values] of Object.entries(options)) {
    if (values.length > 1) alternatives = alternatives.flatMap((branch) => values.map((value) => ({ ...branch, [field]: value })));
    else if (values.length) filters[field] = values[0];
  }
  return { ...filters, ...(alternatives.length > 1 && { alternatives }) };
}

export function lookSearchInput(body) {
  const piece = readPiece(body?.piece);
  const { country, currency, size, maxPriceMinor, audience, favoriteWebsites, targetCount } = body;
  const search = validateSearch({
    country, currency, favoriteWebsites, targetCount, queryReviewed: true, preferences: [piece.name],
    requirements: {
      ...pieceFilters(piece),
      ...(size !== undefined && { size }), ...(maxPriceMinor !== undefined && { maxPriceMinor }),
      ...(audience !== undefined && { audience })
    }
  }, [], { live: true });
  return { piece, search };
}

/** Orders listings within a match group by the piece's traits their published text names. The cut counts double and a contrary cut ranks last. */
export function rankByTraits(listings, traits, avoid = [], accessory = false) {
  return listings.map((listing) => {
    const text = [listing.title, ...(listing.styleTags ?? []), ...(listing.features ?? []), ...(listing.colors ?? [])].join('\n').toLowerCase();
    const matched = traits.filter(({ trait, terms }) => [trait, ...terms].some((term) => text.includes(term)));
    const groups = new Set(matched.map(({ group }) => group));
    const contrary = !groups.has('cut') && avoid.some((term) => listing.title.toLowerCase().includes(term));
    return {
      listing: { ...listing, ...(matched.length && { matchedTraits: matched.map(({ trait }) => trait) }),
        ...((accessory ? groups.size > 0 : groups.has('cut')) && { styleMatch: true }), ...(contrary && { styleMatch: false }) },
      score: groups.size + Number(groups.has('cut')), contrary
    };
  }).sort((a, b) => a.contrary - b.contrary || b.score - a.score).map(({ listing }) => listing);
}

export function createLookSearch(searchLive, { localize = localizePiece } = {}) {
  // Reuse the same wording when a section loads more cards, so its search stays stable and cached.
  const wording = localize && createSearchSnapshots((request) => localize(request), {
    ttlMs: 3_600_000, isSuccessful: () => true, hasResults: () => true
  });

  async function describe({ piece, search: { country, requirements } }) {
    if (wording) {
      try {
        return await wording({ country, audience: requirements.audience, piece });
      } catch {
        console.warn('Could not localize a Shop the Look query. Searching with the piece description.');
      }
    }
    const { audience } = requirements;
    const soft = hasSoftColor(piece);
    const queries = pieceVariants(piece).map(({ category, color, cut, pattern }) => pieceSearchText(piece.name, country,
      { audience, ...(category !== 'other' && { garment: category }), ...(color && !soft && { color }) },
      [soft && color, cut, pattern !== 'solid' && pattern, ...piece.details].filter(Boolean)));
    return { queries: [...new Set(queries)], traits: pieceTraits(piece).map((entry) => ({ ...entry, terms: [] })), avoid: [] };
  }

  return async (input) => {
    const { queries: [searchText, ...alternateSearchTexts], simpler, traits, avoid } = await describe(input);
    const result = await searchLive({ ...input.search, searchText, alternateSearchTexts, keepSimilar: true,
      ...(simpler && { fallbackSearchText: simpler }) });
    // An accessory is defined by its details rather than a cut.
    const accessory = input.piece.categories.some((category) => accessoryTerms.some(({ en }) => en === category));
    return {
      ...result, searchText, alternateSearchTexts,
      discovery: rankByTraits(result.discovery, traits, avoid, accessory),
      unconfirmed: rankByTraits(result.unconfirmed ?? [], traits, avoid, accessory),
      similar: rankByTraits(result.similar ?? [], traits, avoid, accessory)
    };
  };
}
