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

/** Tells navy from black by the typical blue tint of the dark pixels in RGBA data. */
export function looksNavy(data) {
  const tints = [];
  for (let index = 0; index < data.length; index += 4) {
    const [red, green, blue, alpha] = data.subarray(index, index + 4);
    const strongest = Math.max(red, green);
    if (alpha >= 200 && Math.max(strongest, blue) < 110) tints.push(blue >= strongest * 1.35 ? blue - strongest : 0);
  }
  if (tints.length < data.length / 4 * 0.05) return false;
  tints.sort((a, b) => a - b);
  return tints[Math.floor(tints.length / 2)] >= 16;
}

/** Corrects pieces reported as black whose pixels are dark blue. */
export async function correctDarkColors(pieces, photo) {
  if (!pieces.some(({ color, box }) => color === 'black' && box)) return pieces;
  let bitmap;
  try {
    bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return pieces.map((piece) => {
      if (piece.color !== 'black' || !piece.box) return piece;
      const [top, left, bottom, right] = piece.box;
      const { data } = context.getImageData(Math.floor(left / 1000 * canvas.width), Math.floor(top / 1000 * canvas.height),
        Math.max(1, Math.round((right - left) / 1000 * canvas.width)), Math.max(1, Math.round((bottom - top) / 1000 * canvas.height)));
      return looksNavy(data) ? { ...piece, color: 'navy' } : piece;
    });
  } catch {
    return pieces;
  } finally {
    bitmap?.close();
  }
}

export async function runLimited(tasks, limit) {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await queue.shift()();
  }));
}
