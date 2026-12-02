import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';
import { readBudget, splitList } from './account-fields.js';

export const pieceCategories = [...pieceTerms.map(({ en }) => en), 'other'];
export const listingKey = (listing) => listing.id ?? listing.url;

const withoutSize = new Set(['bag', 'scarf', 'jewelry', 'sunglasses', 'other']);
const ownSize = new Set(['sneakers', 'boots', 'sandals', 'shoes', 'hat', 'belt', 'gloves', 'tights']);

export function editablePiece(piece, id, size = '') {
  return {
    id, included: true, name: piece.name, category: piece.category, color: piece.color ?? '', cut: piece.cut ?? '',
    pattern: piece.pattern ?? '', details: (piece.details ?? []).join(', '), box: piece.box ?? null, budget: '',
    size: withoutSize.has(piece.category) || ownSize.has(piece.category) ? '' : size
  };
}

/** Builds one section's search request. Throws a message to show next to the piece. */
export function pieceRequest(piece, { country, currency, audience, favoriteWebsites }, targetCount) {
  const name = piece.name.trim();
  if (!name) throw new Error('Name this piece before searching.');
  const details = splitList(piece.details);
  if (details.length > 5) throw new Error('Enter up to five details for this piece.');
  const size = piece.size.trim();
  const maxPriceMinor = readBudget(piece.budget.trim());
  return {
    piece: { name, category: piece.category, color: piece.color, cut: piece.cut.trim(), pattern: piece.pattern.trim(), details },
    country, currency, favoriteWebsites, targetCount,
    ...(audience && { audience }), ...(size && { size }), ...(maxPriceMinor !== undefined && { maxPriceMinor })
  };
}

/** Compares searches regardless of how many cards were requested. */
export function requestKey({ targetCount: _targetCount, ...request }) {
  return JSON.stringify(request);
}

export function lookTotals(listings) {
  const totals = new Map();
  let unpriced = 0;
  for (const { price } of listings) {
    if (!price) unpriced += 1;
    else totals.set(price.currency, (totals.get(price.currency) ?? 0) + Math.round(price.amount * 100));
  }
  return { totals: [...totals], unpriced, startingAt: listings.some(({ price }) => price?.startingAt) };
}

export async function runLimited(tasks, limit) {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await queue.shift()();
  }));
}
