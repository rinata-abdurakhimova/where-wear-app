import { fibers } from '../../../packages/ai/src/catalog-terms.js';
import { currencyFromPriceLabel, currencyToken } from './price-currency.js';

const localizedFibers = {
  UA: { cotton: 'бавовна', wool: 'вовна', linen: 'льон', cashmere: 'кашемір', silk: 'шовк' },
  DE: { cotton: 'Baumwolle', wool: 'Wolle', linen: 'Leinen', cashmere: 'Kaschmir', silk: 'Seide' },
  PL: { cotton: 'bawełna', wool: 'wełna', linen: 'len', cashmere: 'kaszmir', silk: 'jedwab' }
};

export function localizedSearchFiber(fiber, country) {
  const vocabulary = localizedFibers[country];
  return vocabulary && Object.hasOwn(vocabulary, fiber) ? vocabulary[fiber] : fiber;
}

const letters = '(?:x{0,3}s|[mм]|x{0,4}l)';
const sizeValue = `(?:w\\s*\\d{2,3}\\s*[/ ]\\s*l\\s*\\d{2,3}|(?:eu|us|uk)\\s*\\d{1,3}|${letters}|\\d{1,3})`;
const sizePattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:(?:size|розмір(?:у|і|ом)?)\\s*[:=]?\\s*(?:of\\s+)?(${sizeValue})|(?:in|у|в)\\s+(${letters}))(?![\\p{L}\\p{N}])`, 'giu');
const alternateSize = new RegExp(`^\\s*(?:or\\s+|або\\s+|чи\\s+|/)\\s*${sizeValue}(?![\\p{L}\\p{N}])`, 'iu');

export function normalizeCatalogSize(value) {
  return value.trim().replace(/\s+/g, ' ').replace(/^м$/iu, 'M');
}

export function readCatalogSize(text, warnings = []) {
  const sizes = new Set();
  let hasAlternative = false;
  for (const match of text.matchAll(sizePattern)) {
    const size = normalizeCatalogSize(match[1] ?? match[2]).toUpperCase();
    sizes.add(size);
    hasAlternative ||= alternateSize.test(text.slice(match.index + match[0].length));
  }
  if (hasAlternative || sizes.size > 1) {
    warnings.push('Choose one size to apply a size filter.');
    return undefined;
  }
  return sizes.values().next().value;
}

const money = '[-−+]?\\d+(?:[ ,.]\\d{3})*(?:[.,]\\d{1,2})?';
const knownCurrencies = new Set(Intl.supportedValuesOf('currency'));
const lowerRange = `(?<lower>(?:від|from)\\s+${money}(?:\\s*${currencyToken})?\\s+(?:до|to))`;
const budgetPattern = new RegExp([
  `(?:^|[^\\p{L}\\p{N}])(?:${lowerRange}|до|максимум|не\\s+дорожче(?:\\s+за)?|up\\s+to|under|at\\s+most|no\\s+more\\s+than|(?:бюджет|budget|(?:max(?:imum)?\\s+)?price)\\s*(?:of|до|up\\s+to|under)?\\s*[:=]?)`,
  `\\s*(?<before>${currencyToken})?\\s*(?<amount>${money})(?:\\s*(?<after>${currencyToken}))?(?![\\p{L}\\p{N}%])`
].join(''), 'giu');
function priceMinor(value) {
  if (/^[-−]/u.test(value)) return null;
  const amount = value.replace(/^\+/, '');
  const fraction = /[,.](\d{1,2})$/.exec(amount);
  const whole = fraction ? amount.slice(0, fraction.index) : amount;
  if (!/^\d+$/.test(whole) && !/^\d{1,3}([ ,.])\d{3}(?:\1\d{3})*$/.test(whole)) return null;
  const minor = Number(whole.replace(/[ ,.]/g, '')) * 100 + Number((fraction?.[1] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function readCatalogBudget(text, currency, warnings) {
  const limits = new Set();
  const normalized = text.replace(/[\u00a0\u202f]/g, ' ');
  const matches = [...normalized.matchAll(budgetPattern)];
  for (const { groups: { lower, before, amount, after }, index, 0: match } of matches) {
    const explicitCode = !after && /^\s+([A-Z]{3})(?![\p{L}\p{N}])/u.exec(normalized.slice(index + match.length))?.[1];
    const supplied = [before, after, explicitCode && knownCurrencies.has(explicitCode) ? explicitCode : undefined]
      .filter(Boolean).map((value) => currencyFromPriceLabel(value, currency));
    const minor = priceMinor(amount);
    if (minor === null) warnings.push('Enter a positive maximum price.');
    else if (!supplied.length && currency === 'UAH') warnings.push('Specify the budget currency, such as UAH or грн.');
    else if (supplied.some((value) => value !== currency)) warnings.push(`Use ${currency} for the budget. Currency is not converted.`);
    else {
      limits.add(minor);
      if (lower) warnings.push('The lower price bound is unsupported and was omitted.');
    }
  }
  if (limits.size > 1) warnings.push('Choose one maximum price to apply a budget.');
  if (matches.length && limits.size === 1 && !warnings.some((warning) => /currency|positive maximum price/i.test(warning))) {
    return limits.values().next().value;
  }
  return undefined;
}

const fiberNames = [...fibers.keys()].sort((a, b) => b.length - a.length).join('|');
const percentage = '([+−-]?\\d{1,3}(?:[.,]\\d+)?)\\s*%';
const fiberFirst = new RegExp(`(?:^|[^\\p{L}])(${fiberNames})(?!\\p{L})(?:\\s*:\\s*|\\s+)${percentage}`, 'giu');
const percentFirst = new RegExp(`(?:^|[^\\p{L}\\p{N}])${percentage}\\s*(?:of\\s+)?(${fiberNames})(?!\\p{L})`, 'giu');
const percentBeforeNumber = new RegExp(`%\\s*(\\d{1,3}(?:[.,]\\d+)?)\\s*(${fiberNames})(?!\\p{L})`, 'giu');
const namedFiber = new RegExp(`(?:^|[^\\p{L}])(${fiberNames})(?!\\p{L})`, 'iu');

export function listedMaterial(title, snippet) {
  for (const source of [snippet, title]) {
    const text = source.normalize('NFC').toLowerCase();
    const forward = [...text.matchAll(percentFirst), ...text.matchAll(percentBeforeNumber)]
      .map(([, percent, fiber]) => [fiber, percent]);
    const pairs = forward.length ? forward : [...text.matchAll(fiberFirst)].map(([, fiber, percent]) => [fiber, percent]);
    const composition = pairs.flatMap(([fiber, percent]) => {
      const amount = Number(percent.replace(',', '.'));
      return amount > 0 && amount <= 100 && fibers.get(fiber) !== 'denim' ? [`${amount}% ${fibers.get(fiber)}`] : [];
    });
    if (composition.length) return [...new Set(composition)].join(', ');
  }
  const fiber = fibers.get(namedFiber.exec(title.normalize('NFC').toLowerCase())?.[1]);
  if (fiber) return fiber === 'denim' ? fiber : `${fiber} (percentage unlisted)`;
  return '';
}

/** A fiber named without a percentage, as in "linen shirt", describes the item without setting a minimum. */
export function namedCatalogFiber(text) {
  if ([...text.matchAll(percentFirst), ...text.matchAll(fiberFirst)].length) return undefined;
  const fiber = fibers.get(namedFiber.exec(text)?.[1]);
  return fiber && fiber !== 'denim' ? fiber : undefined;
}

export function readCatalogFabric(text, warnings) {
  // In "95% cotton, 5% polyester", each percentage is tied to its following fiber.
  const forward = [...text.matchAll(percentFirst)].map(([, percent, fiber]) => [fiber, percent]);
  const pairs = forward.length ? forward : [...text.matchAll(fiberFirst)].map(([, fiber, percent]) => [fiber, percent]);
  if (!pairs.length) {
    const match = namedFiber.exec(text);
    if (match && fibers.get(match[1]) !== 'denim') warnings.push('Specify a fiber and its minimum percentage.');
    return undefined;
  }
  const criteria = new Map();
  for (const [name, amount] of pairs) {
    const fiber = fibers.get(name);
    const minPercent = Number(amount.replace(',', '.').replace('−', '-'));
    if (fiber === 'denim') warnings.push('Denim is a fabric. Use a fiber such as cotton for a percentage requirement.');
    else if (minPercent === 0) warnings.push('Fiber exclusions such as 0% polyester are unsupported.');
    else if (minPercent < 0 || minPercent > 100) warnings.push('Choose a fiber percentage from 0 to 100.');
    else criteria.set(`${fiber}:${minPercent}`, { fiber, minPercent });
  }
  if (criteria.size > 1) warnings.push('Choose one fiber and its minimum percentage.');
  return criteria.size === 1 && pairs.length === 1 ? criteria.values().next().value : undefined;
}
