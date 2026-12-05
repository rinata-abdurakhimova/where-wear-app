import { shoppingCurrencies } from '../../../packages/geo/currencies.js';

const labels = new Map([
  ['грн', 'UAH'], ['грн.', 'UAH'], ['гривень', 'UAH'], ['гривні', 'UAH'], ['гривня', 'UAH'], ['₴', 'UAH'],
  ['€', 'EUR'], ['zł', 'PLN'], ['£', 'GBP'], ['us$', 'USD'], ['ca$', 'CAD'], ['au$', 'AUD'], ['nz$', 'NZD'],
  ['hk$', 'HKD'], ['nt$', 'TWD'], ['r$', 'BRL'], ['kč', 'CZK'], ['₹', 'INR'], ['₩', 'KRW'], ['₱', 'PHP'],
  ['₺', 'TRY'], ['₪', 'ILS'], ['₫', 'VND'], ['฿', 'THB'],
]);

const ambiguousLabels = {
  '$': ['ARS', 'AUD', 'CAD', 'CLP', 'COP', 'HKD', 'MXN', 'NZD', 'SGD', 'TWD', 'USD'],
  '¥': ['CNY', 'JPY'],
  '￥': ['CNY', 'JPY'],
  kr: ['DKK', 'ISK', 'NOK', 'SEK'],
};

export const currencyToken = '(?:' + [...shoppingCurrencies, ...labels.keys(), ...Object.keys(ambiguousLabels)]
  .sort((a, b) => b.length - a.length)
  .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')';

export function currencyFromPriceLabel(label, contextCurrency) {
  const normalized = label.toLowerCase();
  const code = label.toUpperCase();
  if (shoppingCurrencies.includes(code)) return code;
  if (Object.hasOwn(ambiguousLabels, normalized) && ambiguousLabels[normalized].includes(contextCurrency)) return contextCurrency;
  return labels.get(normalized);
}
