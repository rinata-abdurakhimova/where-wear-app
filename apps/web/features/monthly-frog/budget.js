import { currencies, readBudget } from '../../lib/account-fields.js';
import { formatPrice } from '../../lib/format.js';

const maxAmountMinor = 999_999_999_999;

export function validAmount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maxAmountMinor;
}

export function readAmount(value) {
  const amount = readBudget(value.trim().replace(',', '.'));
  if (amount !== undefined && !validAmount(amount)) throw new Error('Enter a smaller amount.');
  return amount;
}

export function validCurrency(value) {
  return currencies.includes(value);
}

export function budgetSummary(settings, preview) {
  if (!settings || settings.limitMinor === null) return null;
  const { currency, limitMinor } = settings;
  if (!preview || preview.currency !== currency || !validAmount(preview.priceMinor)) {
    return { currency, limitMinor, comparison: null, tone: 'comfortable' };
  }
  const difference = limitMinor - preview.priceMinor;
  const tone = difference <= 0 ? 'limit' : difference <= limitMinor / 5 ? 'near' : 'comfortable';
  return { currency, limitMinor, comparison: { ...preview, difference }, tone };
}

export function formatBudgetDifference({ currency, difference, startingAt }) {
  if (difference === 0) return startingAt ? 'Starting price at the limit' : 'At the limit';
  const result = `${formatPrice(Math.abs(difference), currency)} ${difference < 0 ? 'over' : 'under'} budget`;
  return startingAt ? `${result} at the starting price` : result;
}
