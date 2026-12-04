import { readBudget } from '../../lib/account-fields.js';

const maxAmountMinor = 999_999_999_999;

export function validPurchaseAmount(amount) {
  return Number.isSafeInteger(amount) && amount >= 0 && amount <= maxAmountMinor;
}

export function readPurchaseAmount(value) {
  try {
    const amount = readBudget(value.trim().replace(',', '.'));
    if (validPurchaseAmount(amount)) return amount;
  } catch {
    // Report invalid values in terms of the amount paid.
  }
  throw new Error('Enter a valid amount paid with up to two decimal places.');
}

export function validPurchaseDay(day) {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function localPurchaseDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((value) => String(value).padStart(2, '0')).join('-');
}

export function purchaseProduct(value) {
  const key = value?.key;
  const title = typeof value?.title === 'string' ? value.title.trim() : '';
  if (typeof key !== 'string' || key.length > 2000 || !/^(?:live|demo):.+/us.test(key) || !title || title.length > 400) {
    return null;
  }
  return { key, title };
}

export function purchaseIdentity(key) {
  return 'wherewear-purchase:' + key;
}

// The first 128 bits of the product digest form a deterministic UUIDv8.
export function purchaseId(digest) {
  const bytes = Uint8Array.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
