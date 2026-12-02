export const countries = [
  ['UA', 'Ukraine'], ['DE', 'Germany'], ['PL', 'Poland'], ['GB', 'United Kingdom'], ['US', 'United States'],
];

export const currencies = ['UAH', 'EUR', 'PLN', 'GBP', 'USD'];

export const departments = [['women', 'Women'], ['men', 'Men'], ['kids', 'Kids']];

export const defaultProfile = {
  audience: '', country: 'UA', currency: 'UAH', city: '', sizes: [], budget: '', styles: [], colors: [],
};

export function splitList(value) {
  return [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))];
}

export function readBudget(value) {
  if (value === '') return undefined;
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
  const countryName = countries.find(([code]) => code === country)?.[1] ?? country;
  const query = new URLSearchParams({ api: '1', query: 'clothing stores near ' + city + ', ' + countryName });
  return 'https://www.google.com/maps/search/?' + query;
}
