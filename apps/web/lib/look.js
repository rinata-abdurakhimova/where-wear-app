import { jewelryTypes } from '../../../packages/ai/src/garment-terms.js';
import { readBudget, splitList } from './account-fields.js';

export const listingKey = (listing) => listing.id ?? listing.url;

const withoutSize = new Set(['bag', 'scarf', 'sunglasses', 'watch', 'other', ...jewelryTypes]);
const ownSize = new Set(['sneakers', 'boots', 'sandals', 'shoes', 'hat', 'belt', 'gloves', 'tights']);

const either = /,|\s+(?:or|або|чи)\s+/iu;
const unique = (values) => [...new Set(values.filter(Boolean))];

export function editablePiece(piece, id, size = '') {
  const [category, otherCategory = ''] = piece.categories;
  const [color = '', otherColor = ''] = piece.colors ?? [];
  return {
    id, included: true, name: piece.name, category, otherCategory, color, otherColor,
    cut: (piece.cuts ?? []).join(' or '), pattern: (piece.patterns ?? []).join(' or '), details: (piece.details ?? []).join(', '), box: piece.box ?? null, budget: '',
    size: withoutSize.has(category) || ownSize.has(category) ? '' : size
  };
}

/** Builds one section's search request. Throws a message to show next to the piece. */
export function pieceRequest(piece, { country, currency, audience, favoriteWebsites }, targetCount) {
  const name = piece.name.trim();
  if (!name) throw new Error('Name this piece before searching.');
  const details = splitList(piece.details);
  if (details.length > 5) throw new Error('Enter up to five details for this piece.');
  const cuts = unique(piece.cut.split(either).map((value) => value.trim()));
  const patterns = unique(piece.pattern.split(either).map((value) => value.trim()));
  if (cuts.length > 2 || patterns.length > 2) throw new Error('Enter up to two options for the cut and the pattern.');
  // "Any color" and "Other" already accept every option, so they leave nothing to choose between.
  const categories = piece.category === 'other' ? ['other'] : unique([piece.category, piece.otherCategory]);
  const colors = piece.color ? unique([piece.color, piece.otherColor]) : [];
  const size = piece.size.trim();
  const maxPriceMinor = readBudget(piece.budget.trim());
  return {
    piece: { name, categories, colors, cuts, patterns, details },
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

/** Reads the typical blue tint of the dark pixels in RGBA data, or null when the area is not dark. */
export function darkTint(data) {
  const tints = [];
  for (let index = 0; index < data.length; index += 4) {
    const [red, green, blue, alpha] = data.subarray(index, index + 4);
    const strongest = Math.max(red, green);
    if (alpha >= 200 && Math.max(strongest, blue) < 110) tints.push(blue >= strongest * 1.35 ? blue - strongest : 0);
  }
  if (tints.length < data.length / 4 * 0.05) return null;
  tints.sort((a, b) => a - b);
  return tints[Math.floor(tints.length / 2)];
}

/** Keeps navy and black together unless the pixels clearly settle it. */
export function darkColors(colors, tint) {
  if (tint === null || !['navy', 'black'].includes(colors[0]) || (colors[1] && !['navy', 'black'].includes(colors[1]))) return colors;
  if (tint >= 28) return ['navy'];
  return tint >= 8 || colors[0] === 'navy' ? ['navy', 'black'] : colors;
}

/** Checks pieces reported as navy or black against the photo's pixels. */
export async function correctDarkColors(pieces, photo) {
  const dark = ({ colors, box }) => box && ['navy', 'black'].includes(colors[0]);
  if (!pieces.some(dark)) return pieces;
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
      if (!dark(piece)) return piece;
      const [top, left, bottom, right] = piece.box;
      const { data } = context.getImageData(Math.floor(left / 1000 * canvas.width), Math.floor(top / 1000 * canvas.height),
        Math.max(1, Math.round((right - left) / 1000 * canvas.width)), Math.max(1, Math.round((bottom - top) / 1000 * canvas.height)));
      return { ...piece, colors: darkColors(piece.colors, darkTint(data)) };
    });
  } catch {
    return pieces;
  } finally {
    bitmap?.close();
  }
}

/** Shows listings that name the wanted cut or accessory details first and clearly different cuts last, keeping the order otherwise. */
export function styleFirst(cards) {
  const rank = ({ listing, match }) => listing.styleMatch === false ? 3 : match === 'similar' ? (listing.styleScore >= 4 ? 0.5 : 2) : listing.styleMatch ? 0 : 1;
  return [...cards].sort((a, b) => rank(a) - rank(b) || (b.listing.styleScore ?? 0) - (a.listing.styleScore ?? 0));
}

export async function runLimited(tasks, limit) {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await queue.shift()();
  }));
}
