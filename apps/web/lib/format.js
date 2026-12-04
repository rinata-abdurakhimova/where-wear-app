const dates = new Map();
const prices = new Map();

export function formatDate(timestamp, locale = 'en-GB') {
  if (!dates.has(locale)) dates.set(locale, new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }));
  return dates.get(locale).format(new Date(timestamp));
}

export function formatPriceAmount(minor, locale = 'en-GB') {
  if (!prices.has(locale)) prices.set(locale, new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
  return prices.get(locale).format(minor / 100);
}

export function formatPrice(minor, currency, locale) {
  return `${formatPriceAmount(minor, locale)} ${currency}`;
}
