// Curated Ukrainian and English mappings to canonical lowercase English terms.
// Add a mapping here when a new source uses a term the build rejects.

const COLORS = new Map(Object.entries({
  'червоний': 'red',
  'червона': 'red',
  'молочний': 'cream',
  'кремовий': 'cream',
  'темно-синій': 'navy',
  'синій': 'blue',
  'сірий': 'grey',
  'чорний': 'black',
  'білий': 'white',
  'бежевий': 'beige',
  'зелений': 'green',
  'коричневий': 'brown',
  red: 'red',
  cream: 'cream',
  navy: 'navy',
  blue: 'blue',
  grey: 'grey',
  gray: 'grey',
  black: 'black',
  white: 'white',
  beige: 'beige',
  green: 'green',
  brown: 'brown'
}));

const FIBERS = new Map(Object.entries({
  'бавовна': 'cotton',
  'бавовни': 'cotton',
  'органічна бавовна': 'cotton',
  'вовна': 'wool',
  'вовни': 'wool',
  'мериносова вовна': 'wool',
  'кашемір': 'cashmere',
  'акрил': 'acrylic',
  'поліамід': 'polyamide',
  'поліестер': 'polyester',
  'віскоза': 'viscose',
  'еластан': 'elastane',
  cotton: 'cotton',
  'organic cotton': 'cotton',
  wool: 'wool',
  'merino wool': 'wool',
  cashmere: 'cashmere',
  acrylic: 'acrylic',
  polyamide: 'polyamide',
  nylon: 'polyamide',
  polyester: 'polyester',
  viscose: 'viscose',
  elastane: 'elastane'
}));

const DESCRIPTORS = new Map(Object.entries({
  'вільний крій': 'relaxed fit',
  'рубчик': 'ribbed',
  'оверсайз': 'oversized',
  'класичний крій': 'regular fit',
  'relaxed fit': 'relaxed fit',
  ribbed: 'ribbed',
  oversized: 'oversized',
  'regular fit': 'regular fit',
  'crew neck': 'crew neck',
  'chunky knit': 'chunky knit',
  'waffle knit': 'waffle knit'
}));

const IN_STOCK = new Set(['в наявності', 'є в наявності', 'in stock', 'available']);
const OUT_OF_STOCK = new Set(['немає в наявності', 'закінчився', 'out of stock', 'sold out']);

// Labels such as "Основна тканина:" or "Outer:" name the measured fabric.
const COMPOSITION_PREFIX = /^(?:основна тканина|верх|outer fabric|outer|main fabric|shell)\s*:\s*/iu;

const key = (value) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();

function lookup(map, value, kind) {
  const canonical = map.get(key(value));
  if (!canonical) throw new Error(`No ${kind} mapping for "${value}".`);
  return canonical;
}

export const normalizeColor = (label) => lookup(COLORS, label, 'color');
export const normalizeFiber = (label) => lookup(FIBERS, label, 'fiber');
export const normalizeDescriptor = (label) => lookup(DESCRIPTORS, label, 'style descriptor');

/** Returns true, false, or null for a missing or unrecognized stock label. */
export function normalizeStock(label) {
  if (label === null || label === undefined) return null;
  const value = key(label);
  if (IN_STOCK.has(value)) return true;
  if (OUT_OF_STOCK.has(value)) return false;
  return null;
}

/**
 * Parses a published price such as "2 199 грн", "2 350 UAH" or "2 199,50 грн"
 * into UAH minor units. Returns null when the label is not a UAH price.
 */
export function parsePriceMinor(label) {
  if (typeof label !== 'string') return null;
  const match = /^\s*([\d\s  ]+)(?:[.,](\d{1,2}))?\s*(?:грн\.?|uah|₴)\s*$/iu.exec(label);
  if (!match) return null;
  const whole = Number(match[1].replace(/[\s  ]/gu, ''));
  const fraction = Number((match[2] ?? '0').padEnd(2, '0'));
  const minor = whole * 100 + fraction;
  return Number.isSafeInteger(minor) ? minor : null;
}

/**
 * Parses a composition label such as "Основна тканина: 80% бавовна, 20% вовна"
 * into [{ fiber, percent }]. Returns null when the label is incomplete,
 * ambiguous, uses an unknown fiber, or does not add up to 100%.
 */
export function parseComposition(label) {
  if (typeof label !== 'string' || !label.trim()) return null;
  // A comma between digits belongs to the percentage rather than the separator.
  const parts = label.replace(COMPOSITION_PREFIX, '').split(/[;/]|(?<!\d),|,(?!\d)/u)
    .map((part) => part.trim());
  const totals = new Map();

  for (const part of parts) {
    const match = /^(\d+(?:[.,]\d+)?)\s*%\s*(\p{L}[\p{L}\s-]*)$/u.exec(part);
    if (!match) return null;
    const percent = Number(match[1].replace(',', '.'));
    let fiber;
    try {
      fiber = normalizeFiber(match[2]);
    } catch {
      return null;
    }
    totals.set(fiber, (totals.get(fiber) ?? 0) + percent);
  }

  const composition = [...totals].map(([fiber, percent]) => ({ fiber, percent }));
  const total = composition.reduce((sum, entry) => sum + entry.percent, 0);
  return Math.abs(total - 100) < 1e-9 ? composition : null;
}

function toEvidence(record) {
  const { sourceUrl, checkedAt, note } = record;
  return sourceUrl && checkedAt && note ? { sourceUrl, checkedAt, note } : null;
}

/**
 * Turns the documented delivery records for one country at one level
 * (store, product, or variant) into a single { status, evidence, scope } rule.
 * Returns undefined when the level has no record, so the next level applies.
 *
 * - Conflicting statuses resolve to unknown.
 * - Restricted coverage (city, postal code, other conditions) resolves to
 *   unknown with scope "restricted" because the country-only demo cannot check it.
 * - Confirmation without complete evidence resolves to unknown.
 */
export function normalizeDeliveryRule(records) {
  if (!Array.isArray(records) || records.length === 0) return undefined;

  const statuses = new Set(records.map((record) => record.status));
  const restrictions = records.map((record) => record.restriction).filter(Boolean);
  const scope = restrictions.length > 0 ? 'restricted' : 'country';
  const evidence = toEvidence(records[0]);

  if (statuses.size > 1) {
    const sources = records.map((record) => record.sourceUrl).filter(Boolean).join(', ');
    return {
      status: 'unknown',
      scope,
      evidence: evidence && {
        ...evidence,
        note: `Sources conflict about delivery (${[...statuses].join(' vs. ')}): ${sources}.`
      },
      conflict: true
    };
  }

  const [status] = statuses;
  if (!['confirmed', 'unavailable', 'unknown'].includes(status)) {
    throw new Error(`Unknown delivery status "${status}".`);
  }
  if (scope === 'restricted') {
    return { status: 'unknown', scope, evidence, restrictions };
  }
  if (status === 'confirmed' && !evidence) {
    return { status: 'unknown', scope, evidence: null };
  }
  return { status, scope, evidence };
}

export function normalizeDeliveryByCountry(rules = {}) {
  const result = {};
  for (const [country, records] of Object.entries(rules)) {
    const rule = normalizeDeliveryRule(records);
    if (rule) result[country] = rule;
  }
  return result;
}
