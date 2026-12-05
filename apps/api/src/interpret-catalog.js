import { colors } from '../../../packages/ai/src/catalog-terms.js';
import { namedCatalogFiber, readCatalogBudget, readCatalogFabric, readCatalogSize } from './catalog-criteria.js';
import { searchFeatures, sleeveLengths, sleevePatterns } from './listing-features.js';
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

function sleeveIn(text) {
  const direct = sleeveLengths.filter((length) => sleevePatterns[length].test(text));
  if (direct.length === 1) return direct[0];
  if (/(?:^|\s)(?:short|коротк\p{L}*)$/iu.test(text.trim())) return 'short sleeves';
  if (/(?:^|\s)(?:long|довг\p{L}*)$/iu.test(text.trim())) return 'long sleeves';
}

function searchAlternatives(text, warnings) {
  const disjunction = text.split(/(?:^|[^\p{L}])(?:or|або|чи)(?=[^\p{L}]|$)/iu);
  const segments = disjunction.length > 1 ? disjunction : text.split(/\s+(?:and|і|та|й)\s+/iu);
  if (segments.length < 2 || optional.test(text) || /\b(?:not|no)\s|(?:^|\s)не\s/iu.test(text)) return [];
  const hasSleeves = sleeveLengths.some((length) => sleevePatterns[length].test(text));
  const options = segments.map((segment) => ({
    color: catalogColor(segment),
    size: readCatalogSize(segment) ?? (/^(?:x{0,3}s|[mм]|x{0,4}l)\b/iu.test(segment.trim())
      ? readCatalogSize('size ' + segment.trim()) : undefined),
    sleeve: hasSleeves ? sleeveIn(segment) : undefined,
    garment: garmentTerms.find(({ pattern }) => pattern.test(segment))?.en,
    audience: listingAudience(segment) ?? undefined,
  }));
  const fields = Object.keys(options[0]).map((key) => [key, [...new Set(options.map((option) => option[key]).filter(Boolean))]])
    .filter(([, values]) => values.length > 1);
  if (!fields.length) return [];
  const paired = disjunction.length > 1 && fields.length > 1 && options.every((option) => fields.every(([key]) => option[key]));
  const groups = paired ? options : fields.reduce((branches, [key, values]) =>
    branches.flatMap((branch) => values.map((value) => ({ ...branch, [key]: value }))), [{}]);
  const alternatives = [...new Map(groups.map((option) => {
    const branch = Object.fromEntries(fields.map(([key]) => [key, option[key]]));
    return [JSON.stringify(branch), branch];
  })).values()];
  if (alternatives.length > 4) warnings.push('Search uses the first four alternatives.');
  return alternatives.slice(0, 4);
}

export function interpretCatalogText(query = '', currency = 'UAH') {
  const text = query.normalize('NFC').toLowerCase().replace(/[\u00a0\u202f]/g, ' ');
  const warnings = [];
  const alternatives = searchAlternatives(text, warnings);
  const size = alternatives.some((option) => option.size) ? undefined : readCatalogSize(text, warnings);
  const color = alternatives.some((option) => option.color) ? undefined : catalogColor(text, warnings);
  const sleeve = alternatives.some((option) => option.sleeve) ? undefined : sleeveIn(text);
  const maxPriceMinor = readCatalogBudget(query.normalize('NFC'), currency, warnings);
  const fabric = readCatalogFabric(text, warnings);
  const features = searchFeatures(text, sleeve ? [sleeve] : []);
  const audience = !optional.test(text) && !/\b(?:not|no|without)\s|(?:^|\s)(?:не|без)\s/iu.test(text)
    ? listingAudience(text) : null;
  const styleText = text.replace(/-/g, ' ');
  const preferences = ['relaxed fit', 'ribbed', 'boxy silhouette'].filter((style) => styleText.includes(style));
  // A named fiber still guides wording and ranking when it is not a percentage filter.
  const fiber = !fabric && namedCatalogFiber(text);
  if (fiber) preferences.push(fiber);
  return { requirements: {
    ...(size && { size }), ...(color && { color }), ...(alternatives.length && { alternatives }), ...(maxPriceMinor !== undefined && { maxPriceMinor }),
    ...(fabric && { fabric }), ...(features.length && { features }),
    ...(!alternatives.some((option) => option.audience) && ['men', 'women', 'kids'].includes(audience) && { audience })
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
    const { preferences, photoFabric, photoFilters, styleHints = [] } = await reviewPhoto(reference);
    result.preferences = [...new Set([...result.preferences, ...(photoFilters ? styleHints : preferences)])];
    if (photoFabric) result.photoFabric = photoFabric;
    if (photoFilters) {
      const { garment, color, appearance } = photoFilters;
      const typedGarment = query && garmentTerms.find(({ pattern }) => pattern.test(query));
      result.photoFilters = {
        ...(garment && { garment: typedGarment?.en ?? garment }),
        ...(color && !result.requirements.alternatives?.some((option) => option.color) && !result.warnings.some((warning) => warning.startsWith('Choose one color')) && { color }),
        ...(appearance && (!typedGarment || typedGarment.en === garment) && { appearance })
      };
    }
    if (!preferences.length) result.warnings.push('Could not identify the garment. Try a clear photo of one item.');
  } catch {
    result.warnings.push('Photo review could not finish. Try another photo or describe the garment.');
  }
  return result;
}
