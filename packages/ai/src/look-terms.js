import { accessoryTerms, jewelryTypes, pieceTerms } from './garment-terms.js';
import { colorOptions } from './wardrobe.js';

export const lookCategories = [...pieceTerms.map(({ en }) => en), 'other'];
export const lookColors = [...colorOptions, 'gold', 'silver'];

/** How many values a piece can keep for one property when the photo does not settle it. */
export const maxOptions = 2;

/** Shops rarely list a comparable color for metal and eyewear, so it guides the search without excluding listings. */
export function isSoftColor(category, color) {
  return !colorOptions.includes(color) || ['sunglasses', 'watch'].includes(category) || jewelryTypes.includes(category);
}

export function hasSoftColor({ categories, colors }) {
  return colors.some((color) => categories.some((category) => isSoftColor(category, color)));
}

/** Accessories and outerwear are recognized by their details, other clothing by its cut. */
export function detailKind(categories) {
  if (categories.some((category) => accessoryTerms.some(({ en }) => en === category))) return 'accessory';
  return categories.some((category) => ['jacket', 'coat'].includes(category)) ? 'outerwear' : null;
}

/** Drops the catch-all jewelry type next to a specific one, where it would accept any jewelry. */
export function specificCategories(categories) {
  return categories.length > 1 && categories.some((value) => value !== 'jewelry' && jewelryTypes.includes(value))
    ? categories.filter((value) => value !== 'jewelry') : categories;
}

/** Combines a piece's uncertain properties into at most four descriptions that together use every option. */
export function pieceVariants({ categories, colors, cuts, patterns }) {
  const options = { color: colors, cut: cuts, category: categories, pattern: patterns };
  const varying = Object.keys(options).filter((key) => options[key].length > 1);
  return Array.from({ length: Math.min(4, 2 ** varying.length) }, (_, index) => {
    const picks = [index & 1, index >> 1, (index & 1) ^ (index >> 1), index & 1];
    return Object.fromEntries(Object.entries(options).map(([key, values]) =>
      [key, values[varying.includes(key) ? picks[varying.indexOf(key)] : 0] ?? '']));
  });
}
