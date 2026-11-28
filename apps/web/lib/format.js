const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const priceFormatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export function formatDate(timestamp) {
  return dateFormatter.format(new Date(timestamp));
}

export function formatPrice(minor, currency) {
  return `${priceFormatter.format(minor / 100)} ${currency}`;
}
