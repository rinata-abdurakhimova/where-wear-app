import { localizePiece } from '../../../packages/ai/src/look.js';
import { isSoftColor, lookCategories, lookColors } from '../../../packages/ai/src/look-terms.js';
import { pieceSearchText } from './live-search.js';
import { createSearchSnapshots } from './search-snapshot.js';
import { InputError, isNonblank, validateSearch } from './validation.js';

const isText = (value) => typeof value === 'string' && value.trim().length <= 60;

function readPiece(piece) {
  const { name, category, color = '', cut = '', pattern = '', details = [] } = piece ?? {};
  if (!isNonblank(name) || !isText(name)) throw new InputError('Name the piece in up to 60 characters.');
  if (!lookCategories.includes(category)) throw new InputError('Choose a supported piece type.');
  if (color !== '' && !lookColors.includes(color)) throw new InputError('Choose a supported color.');
  if (!isText(cut) || !isText(pattern)) throw new InputError('Use a shorter cut or pattern description.');
  if (!Array.isArray(details) || details.length > 5 || !details.every((detail) => isNonblank(detail) && isText(detail))) {
    throw new InputError('Enter up to five short details.');
  }
  const tidy = (value) => value.trim().toLowerCase();
  return { name: name.trim(), category, color, cut: tidy(cut), pattern: tidy(pattern), details: details.map(tidy) };
}

export function lookSearchInput(body) {
  const piece = readPiece(body?.piece);
  const { country, currency, size, maxPriceMinor, audience, favoriteWebsites, targetCount } = body;
  const search = validateSearch({
    country, currency, favoriteWebsites, targetCount, queryReviewed: true, preferences: [piece.name],
    requirements: {
      ...(piece.category !== 'other' && { garment: piece.category }),
      ...(piece.color && !isSoftColor(piece.category, piece.color) && { color: piece.color }),
      ...(size !== undefined && { size }), ...(maxPriceMinor !== undefined && { maxPriceMinor }),
      ...(audience !== undefined && { audience })
    }
  }, [], { live: true });
  return { piece, search };
}

/** Orders listings within a match group by how many of the piece's traits their published text names. */
export function rankByTraits(listings, traits) {
  return listings.map((listing) => {
    const text = [listing.title, ...(listing.styleTags ?? []), ...(listing.features ?? []), ...(listing.colors ?? [])].join('\n').toLowerCase();
    const matchedTraits = traits.filter(({ trait, terms }) => [trait, ...terms].some((term) => text.includes(term)))
      .map(({ trait }) => trait);
    return matchedTraits.length ? { ...listing, matchedTraits } : listing;
  }).sort((a, b) => (b.matchedTraits?.length ?? 0) - (a.matchedTraits?.length ?? 0));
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
    const described = [isSoftColor(piece.category, piece.color) && piece.color, piece.cut, piece.pattern, ...piece.details].filter(Boolean);
    return {
      query: pieceSearchText(piece.name, country, requirements, described.filter((trait) => trait !== 'solid')),
      traits: described.map((trait) => ({ trait, terms: [] }))
    };
  }

  return async (input) => {
    const { query, traits } = await describe(input);
    const result = await searchLive({ ...input.search, searchText: query });
    return {
      ...result, searchText: query,
      discovery: rankByTraits(result.discovery, traits),
      unconfirmed: rankByTraits(result.unconfirmed ?? [], traits),
      similar: rankByTraits(result.similar ?? [], traits)
    };
  };
}
