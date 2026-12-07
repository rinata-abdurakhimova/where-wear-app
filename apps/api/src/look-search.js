import { localizePiece, pieceTraits } from '../../../packages/ai/src/look.js';
import { detailKind, hasSoftColor, lookCategories, lookColors, maxOptions, pieceVariants, specificCategories } from '../../../packages/ai/src/look-terms.js';
import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';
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

// Details and cut weigh 2. A color alone, such as gold earrings, does not make a listing similar.
const detailWeights = { color: 1, pattern: 1 };

const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const stem = (word) => word.length > 4 ? word.slice(0, Math.max(4, word.length - 3)) : word;

/** Accepts other word forms of a term, as in "перлина" and "перлами". An adjective before a noun is optional. */
function namesTerm(textWords, term, pieceWords) {
  const wanted = words(term).filter((word) => word.length > 2 && !pieceWords.some((pattern) => pattern.test(word)));
  const needed = wanted.length === 2 ? wanted.slice(1) : wanted;
  return needed.length > 0 && needed.every((word) => textWords.some((found) => found.startsWith(stem(word))));
}

/** Orders listings within a match group by the piece's traits their published text names. The cut counts double and a contrary cut ranks last. */
export function rankByTraits(listings, traits, avoid = [], kind = null, pieceWords = []) {
  return listings.map((listing) => {
    const text = [listing.title, ...(listing.styleTags ?? []), ...(listing.features ?? []), ...(listing.colors ?? [])].join('\n').toLowerCase();
    const textWords = kind && words(text);
    const matched = traits.filter(({ trait, terms }) => [trait, ...terms].some((term) =>
      kind ? namesTerm(textWords, term, pieceWords) : text.includes(term)));
    // Looser word forms only order the cards. The card names a trait when the listing states it.
    const stated = kind ? matched.filter(({ trait, terms }) => [trait, ...terms].some((term) => words(term).length > 0 &&
      words(term).every((word) => textWords.some((found) => found.startsWith(stem(word)))) &&
      words(term).length >= Math.min(2, words(trait).length))) : matched;
    const groups = new Set(matched.map(({ group }) => group));
    // Shop names after a separator, such as "Jeans Hit", do not describe a jacket.
    const title = listing.title.toLowerCase();
    const describedTitle = kind === 'outerwear' ? title.split(/\s[-–—|]\s/u)[0] : title;
    const contrary = (kind === 'outerwear' || !groups.has('cut')) && avoid.some((term) => describedTitle.includes(term));
    const styleScore = [...groups].reduce((sum, group) => sum + (detailWeights[group] ?? 2), 0);
    const styled = kind ? styleScore >= 2 : groups.has('cut');
    return {
      listing: { ...listing, ...(stated.length && { matchedTraits: stated.map(({ trait }) => trait) }),
        ...(kind && { styleScore }), ...(styled && { styleMatch: true }), ...(contrary && { styleMatch: false }) },
      score: kind ? styleScore : groups.size + Number(groups.has('cut')), contrary
    };
  }).sort((a, b) => a.contrary - b.contrary || b.score - a.score).map(({ listing }) => listing);
}

// Word starts that name warm or long outerwear in Ukrainian, Russian, Polish and English.
const winterOuterwear = new RegExp('(?<!\\p{L})(?:' + [
  'пухов', 'пуфер', 'пуффер', 'дут[иі]к', 'зимн', 'зимов', 'утепл', 'парк[аиуі]?(?!\\p{L})', 'шуб', 'пальт', 'дублянк', 'кожух',
  'puchow', 'zimow', 'ociepl', 'płaszcz', 'plaszcz', 'kożuch', 'kozuch', 'futr',
  'puffer', 'padded', 'down jacket', 'parka', 'winter', 'coat(?!ed)', 'overcoat', 'shearling', 'fur coat'
].join('|') + ')', 'iu');

/** A jacket is never a winter coat: drops puffers, parkas, coats and other warm outerwear unless the piece itself is described as one. */
export function excludeWinterOuterwear(listings, piece) {
  if (!piece.categories.includes('jacket') || piece.categories.includes('coat')) return listings;
  const described = [piece.name, ...piece.cuts, ...piece.patterns, ...piece.details].join(' ');
  if (winterOuterwear.test(described)) return listings;
  return listings.filter((listing) => !winterOuterwear.test(listing.title ?? ''));
}

export function createPieceDescription(localize = localizePiece) {
  // Reuse the same wording when a section loads more cards, so its search stays stable and cached.
  const wording = localize && createSearchSnapshots((request) => localize(request), {
    ttlMs: 3_600_000, isSuccessful: () => true, hasResults: () => true
  });

  return async function describe({ piece, search: { country, requirements } }) {
    if (wording) {
      try {
        return await wording({ country, audience: requirements.audience, piece });
      } catch {
        // The structured description remains usable if Gemini cannot localize it.
      }
    }
    const { audience } = requirements;
    const soft = hasSoftColor(piece);
    const queries = pieceVariants(piece).map(({ category, color, cut, pattern }) => pieceSearchText(piece.name, country,
      { audience, ...(category !== 'other' && { garment: category }), ...(color && !soft && { color }) },
      [soft && color, cut, pattern !== 'solid' && pattern, ...piece.details].filter(Boolean)));
    return { queries: [...new Set(queries)], traits: pieceTraits(piece).map((entry) => ({ ...entry, terms: [] })), avoid: [] };
  };
}

export function createLookSearch(searchLive, { localize = localizePiece } = {}) {
  const describe = createPieceDescription(localize);
  return async (input) => {
    const { queries: [searchText, ...alternateSearchTexts], simpler, traits, avoid } = await describe(input);
    const result = await searchLive({ ...input.search, searchText, alternateSearchTexts, keepSimilar: true,
      ...(simpler && { fallbackSearchText: simpler }) });
    const kind = detailKind(input.piece.categories);
    const counted = kind ? traits.filter(({ trait }) => trait !== 'solid') : traits;
    const pieceWords = pieceTerms.filter(({ en }) => input.piece.categories.includes(en)).map(({ pattern }) => pattern);
    const groups = Object.fromEntries(['discovery', 'unconfirmed', 'similar'].map((key) =>
      [key, rankByTraits(excludeWinterOuterwear(result[key] ?? [], input.piece), counted, avoid, kind, pieceWords)]));
    // With enough accessories that show the described details, leave out the ones that show none.
    if (kind === 'accessory' && Object.values(groups).flat().filter(({ styleMatch }) => styleMatch).length >= 6) {
      for (const key of Object.keys(groups)) groups[key] = groups[key].filter(({ styleMatch }) => styleMatch);
    }
    return {
      ...result, searchText, alternateSearchTexts, ...groups
    };
  };
}
