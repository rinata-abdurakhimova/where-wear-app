import { colors } from '../../../packages/ai/src/catalog-terms.js';
import { readCatalogBudget, readCatalogFabric, readCatalogSize } from './catalog-criteria.js';
import { searchFeatures } from './listing-features.js';
import { reviewGarmentPhoto } from './photo-review.js';
import { garmentTerms } from '../../../packages/ai/src/garment-terms.js';
import { listingAudience } from './listing-audience.js';

const colorAliases = [...colors.keys()].sort((a, b) => b.length - a.length)
  .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const colorPattern = new RegExp(`(?:^|[^\\p{L}-])(${colorAliases.join('|')})(?![\\p{L}-])`, 'giu');
const negated = /(?:^|[^\p{L}])(?:no|not|without|не|без)(?:\s+any)?\s*$/iu;
const optional = /(?:^|[^\p{L}])(?:prefer(?:ably)?|ideally|бажано|по можливості|за можливості)(?!\p{L})/iu;

export function catalogColor(query, warnings = []) {
  const normalized = query.normalize('NFC').toLowerCase();
  const requestedColors = new Set();
  if (!optional.test(normalized)) {
    for (const match of normalized.matchAll(colorPattern)) {
      if (!negated.test(normalized.slice(0, match.index))) requestedColors.add(colors.get(match[1]));
    }
  }
  if (requestedColors.size > 1) warnings.push('Choose one color to apply a color filter.');
  return requestedColors.size === 1 ? requestedColors.values().next().value : undefined;
}

export function interpretCatalogText(query = '', currency = 'UAH') {
  const text = query.normalize('NFC').toLowerCase().replace(/[\u00a0\u202f]/g, ' ');
  const warnings = [];
  const size = readCatalogSize(text, warnings);
  const color = catalogColor(text, warnings);
  const maxPriceMinor = readCatalogBudget(text, currency, warnings);
  const fabric = readCatalogFabric(text, warnings);
  const features = searchFeatures(text);
  const audience = !optional.test(text) && !/\b(?:not|no|without)\s|(?:^|\s)(?:не|без)\s/iu.test(text)
    ? listingAudience(text) : null;
  const styleText = text.replace(/-/g, ' ');
  const preferences = ['relaxed fit', 'ribbed', 'boxy silhouette'].filter((style) => styleText.includes(style));
  return { requirements: {
    ...(size && { size }), ...(color && { color }), ...(maxPriceMinor !== undefined && { maxPriceMinor }),
    ...(fabric && { fabric }), ...(features.length && { features }),
    ...(['men', 'women', 'kids'].includes(audience) && { audience })
  }, preferences, warnings: [...new Set(warnings)] };
}

export function catalogTextRequirements(query, currency) {
  return interpretCatalogText(query, currency).requirements;
}

export async function interpretCatalog({ query, reference, currency }, reviewPhoto = reviewGarmentPhoto) {
  return applyPhotoReview(interpretCatalogText(query, currency), query, reference, reviewPhoto);
}

export async function applyPhotoReview(result, query, reference, reviewPhoto) {
  if (!reference) return result;
  try {
    const { preferences, photoFabric, photoFilters } = await reviewPhoto(reference);
    if (!photoFilters) result.preferences = [...new Set([...result.preferences, ...preferences])];
    if (photoFabric) result.photoFabric = photoFabric;
    if (photoFilters) {
      const { garment, color, appearance } = photoFilters;
      const typedGarment = query && garmentTerms.find(({ pattern }) => pattern.test(query));
      result.photoFilters = {
        ...(garment && { garment: typedGarment?.en ?? garment }),
        ...(color && !result.warnings.some((warning) => warning.startsWith('Choose one color')) && { color }),
        ...(appearance && (!typedGarment || typedGarment.en === garment) && { appearance })
      };
    }
    if (!preferences.length) result.warnings.push('Could not identify the garment. Try a clear photo of one item.');
  } catch {
    result.warnings.push('Photo review could not finish. Try another photo or describe the garment.');
  }
  return result;
}
