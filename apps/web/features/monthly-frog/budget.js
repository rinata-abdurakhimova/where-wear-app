import { currencies, readBudget } from '../../lib/account-fields.js';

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

export function budgetSummary(settings, purchases, month) {
  if (!settings || settings.limitMinor === null || !purchases || !month) return null;
  const { currency, limitMinor } = settings;
  const monthPrefix = month + '-';
  let spent = 0;
  for (const purchase of purchases) {
    if (purchase.currency === currency && purchase.purchasedOn.startsWith(monthPrefix)) {
      spent += purchase.amountMinor;
    }
  }
  const remaining = limitMinor - spent;
  const tone = remaining <= 0 ? 'limit' : remaining <= limitMinor / 5 ? 'near' : 'comfortable';
  return { currency, limitMinor, spent, remaining, tone };
}
