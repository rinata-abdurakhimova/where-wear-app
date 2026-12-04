import { currencies, readBudget } from '../../lib/account-fields.js';

export const maxAmountMinor = 999_999_999_999;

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

export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value) => String(value).padStart(2, '0')).join('-');
}

export function monthBounds(month) {
  if (!/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/u.test(month ?? '')) return null;
  const [year, number] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${lastDay}` };
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
  const bounds = monthBounds(day.slice(0, 7));
  return Boolean(bounds && day >= bounds.first && day <= bounds.last);
}

export function budgetSummary(settings, purchases) {
  if (!settings || settings.limitMinor === null) return null;
  const { currency, limitMinor } = settings;
  const recorded = purchases.filter((purchase) => purchase.currency === currency);
  const spent = recorded.reduce((total, purchase) => total + purchase.amountMinor, 0);
  const remaining = limitMinor - spent;
  const tone = remaining <= 0 ? 'limit' : remaining <= limitMinor / 5 ? 'near' : 'comfortable';
  return { currency, limitMinor, spent, remaining, recorded, tone };
}
