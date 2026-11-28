import { colors, fibers } from './catalog-terms.js';

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (pattern) => `(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`;
const terms = (map) => [...map.keys()].sort((a, b) => b.length - a.length).map(literal).join('|');

const photoMention = new RegExp(word('photos?|images?|pictures?|reference(?: image)?|фото|фотографі[яїю]|зображення|референс'), 'u');
const qualified = new RegExp(word('not|without|except|no(?! more than)|prefer|preferably|maybe|optional|не(?! більше)|без|крім|бажано|можливо'), 'u');
const choice = 'or|або|чи';
const choiceBefore = new RegExp(`${word(choice)}\\s*$`, 'u');
const choiceAfter = new RegExp(`^\\s*${word(choice)}`, 'u');
const colorPattern = new RegExp(word(terms(colors)), 'gu');
const garment = word('sweaters?|cardigans?|jumpers?|pullovers?|светр(?:а|и|ів)?|кардиган(?:а|и|ів)?|джемпер(?:а|и|ів)?');
const colorSelector = word('(?:find|show|want|need|looking for)(?: me)?(?: an?| the)?|color|colour|in|знайди|покажи|шукаю|хочу|колір');
const beforeColor = new RegExp(`${colorSelector}\\s*[:=]?\\s*$`, 'u');
const afterColor = new RegExp(`^\\s+(?:(?:ribbed|oversized|knit|wool|cotton|relaxed[- ]fit)\\s+)*${garment}`, 'u');

const fiberPattern = word(terms(fibers));
const fiberPercent = '(?<![\\d.,])(\\d{1,3}(?:[.,]\\d+)?)\\s*%';
const fiberMatch = new RegExp(`${fiberPercent}\\s*(?:of\\s+)?(${fiberPattern})|(${fiberPattern})\\s+(?:(?:at least|мінімум)\\s+)?${fiberPercent}`, 'gu');
const upperFiberBound = new RegExp(`${word('up to|at most|no more than|under|до|не більше(?: ніж)?')}\\s*$`, 'u');

const currency = '(?:₴|uah|грн)';
const amount = '(?:\\d{1,3}(?:[ ,.\u00a0\u202f]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?';
const budgetSelector = word('up to|under|at most|no more than|budget(?: of)?|max(?:imum)?(?: of)?|for|до|не більше(?: ніж)?|бюджет(?:ом)?(?: до)?|максимум|за');
const budget = new RegExp(`${budgetSelector}\\s*[:=]?\\s*(?:(${amount})\\s*${currency}(?![\\p{L}\\p{N}])|${currency}\\s*(${amount})(?![\\p{L}\\p{N}.,]))`, 'gu');

function priceInMinorUnits(value) {
  const decimal = /[.,](\d{1,2})$/.exec(value);
  const whole = decimal ? value.slice(0, decimal.index) : value;
  return Number(whole.replace(/[\s,.]/g, '')) * 100 + Number((decimal?.[1] ?? '').padEnd(2, '0'));
}

function hasChoice(clause, { 0: text, index }) {
  return choiceBefore.test(clause.slice(0, index)) || choiceAfter.test(clause.slice(index + text.length));
}

function selectsColor(clause, { 0: text, index }) {
  const before = clause.slice(0, index);
  const after = clause.slice(index + text.length);
  return (!before.trim() && !after.trim()) || beforeColor.test(before) || afterColor.test(after);
}

export function textEvidence(query) {
  // Only confirm criteria from recognizable, unambiguous clauses in the typed request.
  const clauses = query.normalize('NFC').toLowerCase().split(/[,;.!?](?!\d)|\n|\s+(?:but|але)\s+/u)
    .filter((clause) => !photoMention.test(clause));
  const explicitClauses = clauses.filter((clause) => !qualified.test(clause));

  return {
    size(value) {
      const size = value.toLowerCase();
      const label = word(literal(size));
      const isLetterSize = /^(?:x{0,3}[sl]|m|[2-9]x[sl])$/.test(size);
      const selector = word(isLetterSize ? 'size|in|розмір(?:у|ом|і)?' : 'size|розмір(?:у|ом|і)?');
      const sizePattern = `${selector}\\s*[:=]?\\s*${label}(?![-/][\\p{L}\\p{N}]|\\s+${word(choice)})`;
      const beforeGarment = `${label}(?:-sized)?\\s+${garment}`;
      const explicitSize = new RegExp(isLetterSize ? `${sizePattern}|${beforeGarment}` : sizePattern, 'gu');
      return explicitClauses.some((clause) => [...clause.matchAll(explicitSize)]
        .some((match) => !hasChoice(clause, match)));
    },
    color(value) {
      const matches = explicitClauses.flatMap((clause) => [...clause.matchAll(colorPattern)]
        .filter((match) => selectsColor(clause, match) || hasChoice(clause, match))
        .map((match) => hasChoice(clause, match) ? null : colors.get(match[0])));
      return matches.length > 0 && matches.every((term) => term === value);
    },
    maxPriceMinor(value) {
      const matches = explicitClauses.flatMap((clause) => [...clause.matchAll(budget)]
        .map((match) => hasChoice(clause, match) ? null : priceInMinorUnits(match[1] ?? match[2])));
      return matches.length > 0 && matches.every((price) => price === value);
    },
    fabric({ fiber, minPercent }) {
      const matches = explicitClauses.flatMap((clause) => [...clause.matchAll(fiberMatch)]
        .filter((match) => !upperFiberBound.test(clause.slice(0, match.index)))
        .map((match) => ({
          fiber: hasChoice(clause, match) ? null : fibers.get(match[2] ?? match[3]),
          percent: Number((match[1] ?? match[4]).replace(',', '.'))
        })));
      return matches.length > 0 && matches.every((entry) => entry.fiber === fiber && entry.percent === minPercent);
    }
  };
}
