import { colors } from './catalog-terms.js';
import { garmentTerms } from './garment-terms.js';

const groupCategories = {
  top: ['sweater', 'cardigan', 'hoodie', 'sweatshirt', 't-shirt', 'shirt', 'blouse', 'top'],
  outerwear: ['jacket', 'coat'],
  dress: ['dress'],
  bottom: ['jeans', 'trousers', 'shorts', 'skirt'],
  shoes: ['sneakers', 'boots', 'sandals', 'shoes'],
  bag: ['bag'],
  accessory: ['scarf', 'hat', 'belt', 'jewelry', 'accessory'],
};

export const categories = Object.keys(groupCategories).flatMap((group) => groupCategories[group]);
export const colorOptions = [...new Set(colors.values())];
export const patternOptions = ['solid', 'striped', 'checked', 'floral', 'polka dot', 'animal print', 'geometric', 'graphic print'];
export const categoryGroup = (category) => Object.keys(groupCategories).find((group) => groupCategories[group].includes(category));

const legCuts = ['straight leg', 'wide leg', 'baggy', 'skinny', 'slim fit', 'relaxed fit', 'regular fit', 'cropped', 'flared', 'tapered'];
const upperCuts = ['fitted', 'relaxed fit', 'oversized', 'regular fit', 'cropped'];
const skirtCuts = ['A-line', 'straight cut', 'fitted', 'flared'];
const allCuts = [...new Set([...legCuts, ...upperCuts, ...skirtCuts])];

export function cutsFor(category) {
  if (category === 'skirt' || category === 'dress') return skirtCuts;
  const group = categoryGroup(category);
  if (group === 'bottom') return legCuts;
  return group === 'top' || group === 'outerwear' ? upperCuts : [];
}

const upper = ['underarmWidth', 'shoulderWidth', 'sleeveLength', 'garmentLength'];
const lower = ['waistWidth', 'hipWidth', 'garmentLength'];
const measurementGroups = {
  top: upper, outerwear: upper, dress: upper,
  shoes: ['insoleLength', 'insoleWidth'],
  bag: ['width', 'height', 'depth'],
  accessory: ['length', 'width'],
};

export function measurementFields(category) {
  return categoryGroup(category) === 'bottom'
    ? (category === 'skirt' ? lower : [...lower, 'inseam'])
    : measurementGroups[categoryGroup(category)] ?? [];
}

export const measurementLabels = {
  underarmWidth: 'Width across underarms', shoulderWidth: 'Shoulder width', sleeveLength: 'Sleeve length',
  garmentLength: 'Garment length', waistWidth: 'Waist width', hipWidth: 'Hip width', inseam: 'Inseam',
  insoleLength: 'Insole length', insoleWidth: 'Insole width', width: 'Width', height: 'Height', depth: 'Depth', length: 'Length',
};

export const label = (value) => value && value[0].toUpperCase() + value.slice(1);

const normalize = (text) => text.toLowerCase().replace(/[‐‑–—-]/gu, ' ').replace(/\s+/gu, ' ').trim();
const canonicalColor = (value) => value && (colors.get(value.toLowerCase().trim()) ?? colors.get(normalize(value)));
const matches = (text, value) => {
  const words = text.split(/[^\p{L}\p{N}]+/u).join(' ');
  return (' ' + words.trim() + ' ').includes(' ' + normalize(value) + ' ');
};

const otherCategories = {
  top: ['top', 'топ'], sneakers: ['sneakers', 'trainers', 'кросівки', 'кеди'], boots: ['boots', 'черевики', 'чоботи'],
  sandals: ['sandals', 'сандалі', 'босоніжки'], shoes: ['shoes', 'туфлі', 'взуття'],
  bag: ['bag', 'bags', 'handbag', 'handbags', 'сумка', 'сумки', 'рюкзак'],
  scarf: ['scarf', 'scarves', 'шарф', 'хустка'], hat: ['hat', 'cap', 'шапка', 'кепка'],
  belt: ['belt', 'ремінь', 'пояс'], jewelry: ['jewelry', 'jewellery', 'прикраси'],
};
const aliases = {
  'straight leg': ['прямого крою', 'прямий крій', 'прямі', 'прямі джинси', 'straight fit', 'straight jeans'],
  'wide leg': ['широкі', 'широкий крій', 'широкого крою', 'широкі джинси', 'wide fit', 'palazzo'],
  baggy: ['багі', 'баггі', 'мішкуваті'],
  skinny: ['скінні', 'обтислі', 'skinny fit'], 'slim fit': ['slim leg', 'звужені'],
  'relaxed fit': ['loose fit', 'вільний крій'], oversized: ['oversize', 'оверсайз'],
  cropped: ['укорочений', 'укорочені'], flared: ['flare', 'кльош'],
  solid: ['plain', 'однотонний', 'однотонні'], striped: ['stripe', 'stripes', 'смужка', 'смугасті'],
  checked: ['checkered', 'plaid', 'клітинка'], floral: ['квітковий'], 'polka dot': ['polka dots', 'в горошок'],
};
const neutral = new Set(['black', 'white', 'grey', 'navy', 'cream', 'beige', 'brown']);
const layers = {
  top: ['bottom', 'outerwear', 'shoes', 'bag', 'accessory'],
  outerwear: ['top', 'bottom', 'dress', 'shoes', 'bag', 'accessory'],
  dress: ['outerwear', 'shoes', 'bag', 'accessory'],
  bottom: ['top', 'outerwear', 'shoes', 'bag', 'accessory'],
  shoes: ['top', 'outerwear', 'dress', 'bottom'],
  bag: ['top', 'outerwear', 'dress', 'bottom'],
  accessory: ['top', 'outerwear', 'dress', 'bottom'],
};
const styleTerm = (value) => [...allCuts, ...patternOptions].find((term) =>
  [term, ...(aliases[term] ?? [])].some((entry) => normalize(entry) === normalize(value))) ?? normalize(value);

function describedTerms(text, options) {
  return options.filter((value) => [value, ...(aliases[value] ?? [])].some((entry) => matches(text, entry)));
}

const styleDetails = ['ribbed', 'knit', 'tailored', 'minimalist', 'sporty', 'classic', 'casual', 'formal', 'vintage'];
export function listingStyleTags(title, description) {
  const text = normalize([title, description?.slice(0, 1000)].filter(Boolean).join(' '));
  return describedTerms(text, [...allCuts, ...patternOptions, ...styleDetails]);
}

export function listingTraits({ title = '', styleTags = [], colors: listed = [], color, features = [] }) {
  const normalizedTitle = normalize(title);
  const category = garmentTerms.find(({ pattern }) => pattern.test(title))?.en ??
    Object.keys(otherCategories).find((key) => otherCategories[key].some((alias) => matches(normalizedTitle, alias)));
  const description = [title, ...styleTags, ...features].map(normalize).join(' ');
  const listedColors = [...listed, color].map(canonicalColor).filter(Boolean);
  const titleColors = [...colors].filter(([alias]) => matches(normalizedTitle, alias));
  const colorMatches = titleColors.filter(([alias]) => !titleColors.some(([longer]) =>
    longer !== alias && matches(normalize(longer), alias))).map(([, canonical]) => canonical);
  const cuts = describedTerms(description, allCuts);
  const patterns = describedTerms(description, patternOptions);
  return { category, colors: new Set(listedColors.length ? listedColors : colorMatches),
    cuts, patterns, styles: new Set([...cuts, ...patterns, ...styleTags.map(styleTerm), ...features.map(styleTerm)]), description };
}

export function wardrobeSearchColor(query, garment, wardrobe) {
  const category = garment ?? listingTraits({ title: query }).category;
  const savedColors = new Set(wardrobe.filter((item) => item.category === category)
    .map((item) => canonicalColor(item.color)).filter(Boolean));
  return savedColors.size === 1 ? savedColors.values().next().value : undefined;
}

function score(listing, preferences, wardrobe) {
  const traits = listingTraits(listing);
  const explicit = preferences.styles.filter((style) => traits.styles.has(style) || matches(traits.description, style)).length +
    preferences.colors.filter((color) => traits.colors.has(color)).length;
  let similar = 0;
  let pairs = 0;
  let wardrobeColorMatch = false;
  const group = categoryGroup(traits.category);
  for (const item of wardrobe) {
    const color = canonicalColor(item.color);
    const colorMatch = traits.colors.has(color);
    if (traits.category === item.category) {
      wardrobeColorMatch ||= colorMatch;
      similar = Math.max(similar, Number(colorMatch) + Number(traits.cuts.includes(item.cut)) +
        Number(traits.patterns.includes(item.pattern)));
    }
    const complementary = layers[group]?.includes(categoryGroup(item.category));
    const colorPair = color && traits.colors.size &&
      (colorMatch || neutral.has(color) || [...traits.colors].some((listedColor) => neutral.has(listedColor)));
    const patternsClash = item.pattern && item.pattern !== 'solid' &&
      traits.patterns.some((pattern) => pattern !== 'solid' && pattern !== item.pattern);
    if (complementary && colorPair && !patternsClash) pairs += 1;
  }
  return { explicit, similar, pairs, wardrobeColorMatch };
}

export function personalizeResults(response, profile, wardrobe) {
  if (!response) return response;
  const preferences = {
    styles: [...new Set((profile?.styles ?? []).filter(Boolean).map(styleTerm))],
    colors: [...new Set((profile?.colors ?? []).map(canonicalColor).filter(Boolean))],
  };
  const order = (listings, markColorMatch = false) => listings.map((listing) => ({ listing, ...score(listing, preferences, wardrobe) }))
    .sort((left, right) => Number(right.wardrobeColorMatch) - Number(left.wardrobeColorMatch) ||
      right.explicit - left.explicit || right.similar - left.similar || right.pairs - left.pairs)
    .map(({ listing, wardrobeColorMatch }) => markColorMatch && wardrobeColorMatch ? { ...listing, wardrobeColorMatch } : listing);
  if (response.mode !== 'live') return { ...response, results: order(response.results) };
  return { ...response, discovery: order(response.discovery, true), unconfirmed: order(response.unconfirmed ?? [], true),
    similar: order(response.similar ?? []) };
}

export function liveCatalogCards(response, limit = Infinity) {
  const matches = [
    ...response.discovery.map((listing) => ({ listing, match: 'confirmed' })),
    ...(response.unconfirmed ?? []).map((listing) => ({ listing, match: 'possible' })),
  ];
  matches.sort((left, right) => Number(Boolean(right.listing.wardrobeColorMatch)) - Number(Boolean(left.listing.wardrobeColorMatch)));
  return [...matches, ...(response.similar ?? []).map((listing) => ({ listing, match: 'similar' }))].slice(0, limit);
}
