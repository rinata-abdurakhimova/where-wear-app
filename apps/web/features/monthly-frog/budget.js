import { currencies, readBudget } from '../../lib/account-fields.js';
import { defaultRateCurrency, loadComparisonRates } from '../../lib/comparison-currency.js';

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

export async function loadBudgetRates(currency, options) {
  if (currency === defaultRateCurrency) return loadComparisonRates(currency, options);
  const defaultRates = await loadComparisonRates(defaultRateCurrency, options).catch(() => null);
  const baseRate = defaultRates?.get(currency);
  if (!baseRate) return loadComparisonRates(currency, options);

  // Rebase Frankfurter's default table to the saved budget currency.
  const rates = new Map([[defaultRateCurrency, 1 / baseRate]]);
  for (const [quote, rate] of defaultRates) rates.set(quote, rate / baseRate);
  return rates;
}

export function budgetSummary(settings, purchases, month, rates, displayCurrency) {
  if (settings?.limitMinor == null || !purchases || !month) return null;
  const { currency, limitMinor } = settings;
  const monthPrefix = month + '-';
  const totals = new Map();
  for (const purchase of purchases) {
    if (!purchase.purchasedOn.startsWith(monthPrefix) || purchase.amountMinor === 0) continue;
    totals.set(purchase.currency, (totals.get(purchase.currency) ?? 0) + purchase.amountMinor);
  }

  let spent = 0;
  let approximate = false;
  for (const [purchaseCurrency, amountMinor] of totals) {
    // Quotes give the number of units of each currency per unit of the budget currency.
    const rate = purchaseCurrency === currency ? 1 : rates?.get(purchaseCurrency);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    spent += amountMinor / rate;
    approximate ||= purchaseCurrency !== currency;
  }
  if (!Number.isFinite(spent)) return null;

  // Keep the limit state stable when switching display currencies. Ignore only floating-point noise.
  const tolerance = Number.EPSILON * Math.max(limitMinor, spent) * 4;
  let balance = limitMinor - spent;
  if (Math.abs(balance) <= tolerance) {
    balance = 0;
    spent = limitMinor;
  }
  const balanceSign = Math.sign(balance);
  const tone = balance <= 0 ? 'limit' : balance <= limitMinor / 5 + tolerance ? 'near' : 'comfortable';

  const displayRate = displayCurrency !== currency && rates?.get(displayCurrency);
  if (displayRate) {
    const displayLimit = Math.round(limitMinor * displayRate);
    const displaySpent = Math.round(spent * displayRate);
    if (Number.isSafeInteger(displayLimit) && Number.isSafeInteger(displaySpent)) {
      return {
        currency: displayCurrency, limitMinor: displayLimit, spent: displaySpent,
        remaining: displayLimit - displaySpent, balanceSign, tone, approximate: true,
      };
    }
  }
  const roundedSpent = Math.round(spent);
  return { currency, limitMinor, spent: roundedSpent, remaining: limitMinor - roundedSpent, balanceSign, tone, approximate };
}
