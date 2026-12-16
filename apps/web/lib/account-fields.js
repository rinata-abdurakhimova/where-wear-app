import { countryCodes } from '../../../packages/geo/countries.js';
import { accountCurrencies, defaultShoppingCurrency, suggestedCurrency } from '../../../packages/geo/currencies.js';

const countryLists = new Map();
export function localizedCountries(locale = 'en') {
  if (!countryLists.has(locale)) {
    const names = new Intl.DisplayNames(locale, { type: 'region' });
    countryLists.set(locale, countryCodes.map((code) => [code, names.of(code)])
      .sort(([, a], [, b]) => a.localeCompare(b, locale)));
  }
  return countryLists.get(locale);
}
export const countryName = (code, locale = 'en') => new Intl.DisplayNames(locale, { type: 'region' }).of(code);
export const countries = localizedCountries();
export const countryInputMessage = 'Enter a country name or two-letter country code.';

const normalizeCountry = (value) => value.trim().toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[.’']/gu, '').replace(/\s+/gu, ' ');
const countryInputs = new Map(countries.flatMap(([code, name]) => [[code.toLowerCase(), code], [normalizeCountry(name), code]]));
// Shoppers often name the destination in another language than the interface, such as "Польша" in an English form.
for (const locale of ['uk', 'ru', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'cs', 'sk', 'ro', 'hu', 'lt', 'lv', 'et', 'tr', 'be', 'bg']) {
  for (const [code, name] of localizedCountries(locale)) {
    const key = normalizeCountry(name);
    if (!countryInputs.has(key)) countryInputs.set(key, code);
  }
}
for (const [name, code] of [
  ['UK', 'GB'], ['Great Britain', 'GB'], ['USA', 'US'], ['United States of America', 'US'],
  ['Czech Republic', 'CZ'], ['Ivory Coast', 'CI'], ['Turkey', 'TR'],
]) countryInputs.set(normalizeCountry(name), code);

export function countryCode(value, locale = 'en') {
  if (typeof value !== 'string') return undefined;
  const normalized = normalizeCountry(value);
  return localizedCountries(locale).find(([, name]) => normalizeCountry(name) === normalized)?.[0] ??
    countryInputs.get(normalized);
}

export const currencies = accountCurrencies;

export function accountCurrency(profile, browserLocale, deliveryCountry = profile?.country) {
  if (currencies.includes(profile?.currency)) return profile.currency;
  const suggested = suggestedCurrency(browserLocale, deliveryCountry);
  return currencies.includes(suggested) ? suggested : defaultShoppingCurrency;
}

export function profileBudget(profile, currency) {
  return currency === (profile.budgetCurrency || profile.currency) ? profile.budget : '';
}

export const departments = [['women', 'Women'], ['men', 'Men'], ['kids', 'Kids']];

export const defaultProfile = {
  audience: '', country: 'UA', language: '', currency: '', city: '', sizes: [], budget: '', styles: [], colors: [],
};

export function splitList(value) {
  return [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))];
}

export function readBudget(value) {
  if (value === '') return undefined;
  value = value.replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error('Use a nonnegative budget with up to two decimal places.');
  }
  const [whole, fraction = ''] = value.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) throw new Error('Enter a smaller maximum price.');
  return minor;
}

export function readStoreUrl(value) {
  const address = value.trim();
  if (!address) throw new Error('Enter a store website.');
  try {
    const url = new URL(/^[\w+.-]+:\/\//.test(address) ? address : 'https://' + address);
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password ||
        !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(url.hostname) ||
        /\.(?:localhost|local|internal|test|invalid|example|onion)$/.test(url.hostname)) throw new Error();
    return url;
  } catch {
    throw new Error('Enter a valid store website, such as example.com.');
  }
}

export function storeDomain(value) {
  return new URL(value).host.replace(/^www\./, '');
}

export function nearbyUrl(city, country) {
  const query = new URLSearchParams({ api: '1', query: 'clothing stores near ' + city + ', ' + countryName(country) });
  return 'https://www.google.com/maps/search/?' + query;
}
