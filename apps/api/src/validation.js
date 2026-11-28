export class InputError extends Error {
  constructor(message, code = 'INVALID_INPUT') {
    super(message);
    this.code = code;
  }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isNonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const isCanonical = (value) => isNonblank(value) && value === value.trim().toLowerCase();

export function validateCountry(country) {
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new InputError('Choose a destination using a two-letter country code.');
  }
  if (country !== 'UA') {
    throw new InputError('We don’t cover this destination yet.', 'UNSUPPORTED_DESTINATION');
  }
}

function validateRequirements(requirements) {
  if (!isObject(requirements)) throw new InputError('Requirements must be an object.');
  if (Object.keys(requirements).some((key) => !['size', 'color', 'maxPriceMinor', 'fabric'].includes(key))) {
    throw new InputError('Use only the supported search requirements.');
  }
  const { size, color, maxPriceMinor, fabric } = requirements;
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
}

export function validateSearch(body, stores) {
  if (!isObject(body)) throw new InputError('Send a JSON search object.');
  const { country, currency, storeIds, requirements = {}, preferences = [] } = body;
  validateCountry(country);
  if (currency !== 'UAH') throw new InputError('Use UAH for the search currency.');
  if (!Array.isArray(storeIds) || !storeIds.length ||
      !storeIds.every((id) => stores.some((store) => store.id === id))) {
    throw new InputError('Choose at least one supported store.');
  }
  validateRequirements(requirements);
  if (!Array.isArray(preferences) || !preferences.every(isNonblank)) {
    throw new InputError('Preferences must be an array of nonblank strings.');
  }
  return { country, currency, storeIds, requirements, preferences };
}
