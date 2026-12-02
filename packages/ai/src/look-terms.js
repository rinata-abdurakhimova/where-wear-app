import { jewelryTypes, pieceTerms } from './garment-terms.js';
import { colorOptions } from './wardrobe.js';

export const lookCategories = [...pieceTerms.map(({ en }) => en), 'other'];
export const lookColors = [...colorOptions, 'gold', 'silver'];

/** Shops rarely list a comparable color for metal and eyewear, so it guides the search without excluding listings. */
export function isSoftColor(category, color) {
  return !colorOptions.includes(color) || category === 'sunglasses' || jewelryTypes.includes(category);
}
