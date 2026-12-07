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

export function budgetSummary(settings, purchases, month, rates, displayCurrency) {
  if (settings?.limitMinor == null || !purchases || !month) return null;
  const { currency, limitMinor } = settings;
  const monthPrefix = month + '-';
  let spent = 0;
  for (const purchase of purchases) {
    if (!purchase.purchasedOn.startsWith(monthPrefix) || purchase.amountMinor === 0) continue;
    // Quotes give the number of units of each currency per unit of the budget currency.
    const rate = purchase.currency === currency ? 1 : rates?.get(purchase.currency);
    if (!rate) return null;
    spent += purchase.amountMinor / rate;
  }
  const roundedSpent = Math.round(spent);
  const remaining = limitMinor - roundedSpent;
  const tone = remaining <= 0 ? 'limit' : remaining <= limitMinor / 5 ? 'near' : 'comfortable';

  const displayRate = displayCurrency !== currency && rates?.get(displayCurrency);
  if (displayRate) {
    const displayLimit = Math.round(limitMinor * displayRate);
    const displaySpent = Math.round(spent * displayRate);
    if (Number.isSafeInteger(displayLimit) && Number.isSafeInteger(displaySpent)) {
      return {
        currency: displayCurrency, limitMinor: displayLimit, spent: displaySpent,
        remaining: displayLimit - displaySpent, tone,
      };
    }
  }
  return { currency, limitMinor, spent: roundedSpent, remaining, tone };
}
