import { retailerWebsite } from './retailer-source.js';
import { pieceTerms } from '../../../packages/ai/src/garment-terms.js';
import { colors } from '../../../packages/ai/src/catalog-terms.js';
import { isCountryCode } from '../../../packages/geo/countries.js';
import { shoppingCurrencies } from '../../../packages/geo/currencies.js';
import { denimCuts, sleeveLengths } from './listing-features.js';

export class InputError extends Error {
  constructor(message, code = 'INVALID_INPUT') {
    super(message);
    this.code = code;
  }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isNonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const isCanonical = (value) => isNonblank(value) && value === value.trim().toLowerCase();

export { shoppingCurrencies };
export const liveResultLimit = 40;
export function validateCountry(country, { live = false } = {}) {
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new InputError('Choose a destination using a two-letter country code.');
  }
  if (live ? !isCountryCode(country) : country !== 'UA') {
    throw new InputError('We don’t cover this destination yet.', 'UNSUPPORTED_DESTINATION');
  }
}

export function validateRequirements(requirements, live, nested = false) {
  if (!isObject(requirements)) throw new InputError('Requirements must be an object.');
  const supported = ['size', 'color', 'maxPriceMinor', 'fabric'];
  if (live) supported.push('features', 'audience', 'garment', 'appearance');
  if (live && !nested) supported.push('alternatives');
  if (Object.keys(requirements).some((key) => !supported.includes(key))) {
    throw new InputError('Use only the supported search requirements.');
  }
  const { size, color, maxPriceMinor, fabric, features, audience, garment, appearance } = requirements;
  const { alternatives } = requirements;
  if (alternatives !== undefined) {
    if (!Array.isArray(alternatives) || alternatives.length < 1 || alternatives.length > 4) {
      throw new InputError('Use one to four search alternatives.');
    }
    for (const option of alternatives) {
      if (!isObject(option) || !Object.keys(option).length) throw new InputError('Each alternative needs requirements.');
      const { sleeve, ...branch } = option;
      if (sleeve !== undefined && !sleeveLengths.includes(sleeve)) throw new InputError('Choose a supported sleeve length.');
      validateRequirements(branch, live, true);
    }
  }
  if (audience !== undefined && !['men', 'women', 'kids', 'unisex'].includes(audience)) throw new InputError('Choose a supported department.');
  if (garment !== undefined && !pieceTerms.some(({ en }) => en === garment)) throw new InputError('Choose a supported garment type.');
  if (appearance !== undefined && (!isCanonical(appearance) || appearance.length > 50)) {
    throw new InputError('Enter a short fabric appearance.');
  }
  if (size !== undefined && !isNonblank(size)) throw new InputError('Enter a valid size.');
  if (color !== undefined && !isCanonical(color)) throw new InputError('Use a lowercase color.');
  if (maxPriceMinor !== undefined && (!Number.isSafeInteger(maxPriceMinor) || maxPriceMinor < 0)) {
    throw new InputError('Enter a nonnegative whole item price in minor units.');
  }
  if (fabric !== undefined && (!isObject(fabric) ||
      Object.keys(fabric).some((key) => !['fiber', 'minPercent'].includes(key)) || !isCanonical(fabric.fiber) ||
      !Number.isFinite(fabric.minPercent) || fabric.minPercent < 0 || fabric.minPercent > 100)) {
    throw new InputError('Use a lowercase fiber and a minimum percentage between 0 and 100.');
  }
  if (features !== undefined && (!Array.isArray(features) || features.length > 5 ||
      !features.every((feature) => isCanonical(feature) && feature.length <= 50))) {
    throw new InputError('Enter up to five short required details.');
  }
}

export function validateSearch(body, stores, { live = false } = {}) {
  if (!isObject(body)) throw new InputError('Send a JSON search object.');
  const { country, currency, storeIds, requirements = {}, preferences = [] } = body;
  validateCountry(country, { live });
  if (live ? !shoppingCurrencies.includes(currency) : currency !== 'UAH') {
    throw new InputError(live ? 'Choose a supported search currency.' : 'Use UAH for the search currency.');
  }
  if (!live && (!Array.isArray(storeIds) || !storeIds.length ||
      !storeIds.every((id) => stores.some((store) => store.id === id)))) {
    throw new InputError('Choose at least one supported store.');
  }
  validateRequirements(requirements, live);
  if (!Array.isArray(preferences) || !preferences.every(isNonblank)) {
    throw new InputError('Preferences must be an array of nonblank strings.');
  }
  if (live) {
    const { query = '', favoriteWebsites = [], queryReviewed = false, refined = false, targetCount = 20, preferredColor } = body;
    if (typeof queryReviewed !== 'boolean' || typeof refined !== 'boolean') throw new InputError('Use a boolean review status.');
    if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > liveResultLimit) {
      throw new InputError(`Choose a result count from 1 to ${liveResultLimit}.`);
    }
    if (typeof query !== 'string' || query.length > 2000 ||
        preferences.length > 20 || preferences.some((preference) => preference.length > 200)) {
      throw new InputError('Use a shorter clothing description or fewer style preferences.');
    }
    const { alternateSearchTexts = [], referenceCuts = [] } = body;
    if (refined && (!Array.isArray(referenceCuts) || referenceCuts.length > denimCuts.size ||
        !referenceCuts.every((cut) => denimCuts.has(cut)))) throw new InputError('Use supported reference cuts.');
    if (refined && (!Array.isArray(alternateSearchTexts) || alternateSearchTexts.length > 2 ||
        !alternateSearchTexts.every((text) => isNonblank(text) && text.length <= 500))) {
      throw new InputError('Use up to two short alternate search descriptions.');
    }
    const hasFilters = Object.keys(requirements).some((field) => field !== 'features' || requirements.features.length > 0);
    if (!query.trim() && !preferences.length && !hasFilters) {
      throw new InputError('Describe the garment or enter a search filter.');
    }
    if (!Array.isArray(favoriteWebsites) || favoriteWebsites.length > 20 ||
        !favoriteWebsites.every(retailerWebsite)) {
      throw new InputError('Save up to 20 valid public store websites in Account.');
    }
    return { country, currency, requirements, preferences, query: query.trim(), favoriteWebsites, queryReviewed, targetCount,
      ...(preferredColor && colors.get(preferredColor) === preferredColor && { preferredColor }),
      ...(refined && { refined, ...(referenceCuts.length && { referenceCuts }), ...(alternateSearchTexts.length && { alternateSearchTexts: alternateSearchTexts.map((text) => text.trim()) }) }) };
  }
  return { country, currency, storeIds, requirements, preferences };
}
