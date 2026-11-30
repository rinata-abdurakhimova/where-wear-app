import { useSyncExternalStore } from 'react';

export const countries = [
  ['UA', 'Ukraine'], ['DE', 'Germany'], ['PL', 'Poland'], ['GB', 'United Kingdom'], ['US', 'United States'],
];

export const currencies = ['UAH', 'EUR', 'PLN', 'GBP', 'USD'];

export const defaultProfile = {
  country: 'UA', currency: 'UAH', city: '', sizes: [], budget: '', styles: [], colors: [],
};

const storageKey = 'wherewear.account.v1';
const emptyAccount = { profile: null, storeIds: [], websites: [], items: [], storageAvailable: true };
const unavailableAccount = { ...emptyAccount, storageAvailable: false };
let cachedValue;
let cachedAccount = emptyAccount;

function readAccount() {
  let value;
  try {
    value = window.localStorage.getItem(storageKey);
  } catch {
    return unavailableAccount;
  }
  if (value !== cachedValue) {
    cachedValue = value;
    try {
      cachedAccount = { ...emptyAccount, ...JSON.parse(value) };
    } catch {
      cachedAccount = emptyAccount;
    }
  }
  return cachedAccount;
}

function subscribe(callback) {
  function onStorage(event) {
    if (event.key === storageKey || event.key === null) callback();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(storageKey, callback);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(storageKey, callback);
  };
}

export function useAccount() {
  return useSyncExternalStore(subscribe, readAccount, () => null);
}

export function updateAccount(update) {
  try {
    const { storageAvailable, ...state } = update(readAccount());
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    throw new Error('Could not save changes in this browser.');
  }
  window.dispatchEvent(new Event(storageKey));
}

export function toggleItem(result) {
  updateAccount((account) => ({
    ...account,
    items: account.items.some(({ variantId }) => variantId === result.variantId)
      ? account.items.filter(({ variantId }) => variantId !== result.variantId)
      : [...account.items, result],
  }));
}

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
    const url = new URL(/^[\w+.-]+:\/\//.test(address) ? address : `https://${address}`);
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password ||
        !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(url.hostname) ||
        /\.(?:localhost|local|internal|test|invalid|example|onion)$/.test(url.hostname)) {
      throw new Error();
    }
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
  const query = new URLSearchParams({ api: '1', query: `clothing stores near ${city}, ${countryName}` });
  return `https://www.google.com/maps/search/?${query}`;
}
