import { accessoryTerms, garmentTerms, jewelryTypes } from '../../../packages/ai/src/garment-terms.js';

const appearanceTerms = {
  'knit fabric': ['в’язаний', /knit\p{L}*|ribbed|трикотаж\p{L}*|в[’'ʼ]яз(?:ан|к)\p{L}*|strick\p{L}*|dzianin\p{L}*/iu],
  denim: ['денім', /denim|jeans|джинс\p{L}*|денім\p{L}*|dżins\p{L}*/iu],
  'fleece-like fabric': ['фліс', /fleece|фліс\p{L}*/iu],
  'lace-like fabric': ['мереживо', /lace|мережив\p{L}*|spitze|koronk\p{L}*/iu],
  'satin-like fabric': ['сатин', /satin|сатин\p{L}*|атласн\p{L}*|satyn\p{L}*/iu],
  'velvet-like fabric': ['оксамит', /velvet|velour|оксамит\p{L}*|велюр\p{L}*|samt|aksamit\p{L}*/iu],
  'leather-like material': ['шкіра', /leather|шкірян\p{L}*|шкіра|leder|skórzan\p{L}*/iu],
  'woven fabric': ['тканий', /woven|ткан(?:ий|а|е|і)|gewebt\p{L}*|tkan\p{L}*/iu],
  'jersey-like fabric': ['джерсі', /jersey|джерсі|трикотаж\p{L}*|dzianin\p{L}*/iu]
};

const word = (pattern) => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'iu');
const phrase = (text) => word(text.match(/[\p{L}\p{N}]+/gu)?.join('[^\\p{L}\\p{N}]+') || '(?!)');
const appearances = Object.entries(appearanceTerms).map(([name, [uk, pattern]]) => ({
  name, uk, pattern: word(pattern.source)
}));

export function appearanceKeyword(appearance, country) {
  const term = appearances.find(({ name }) => name === appearance);
  if (!term) return appearance;
  return country === 'UA' ? term.uk : appearance.split(/[- ]/u)[0];
}

export function appearanceMatch(appearance, title, description) {
  if (!appearance) return 0;
  const term = appearances.find(({ name }) => name === appearance);
  if (!term) return phrase(appearance).test(`${title} ${description}`) ? 1 : 0;
  const match = term.pattern.exec(title);
  if (match) return /(?:^|\s)(?:no|without|без)\s*$/iu.test(title.slice(0, match.index)) ? -1 : 2;
  // These fabric names describe distinct surfaces when used as the leading fabric descriptor.
  const distinct = ['denim', 'fleece-like fabric', 'satin-like fabric', 'velvet-like fabric', 'leather-like material'];
  if (distinct.includes(appearance) && appearances.some(({ name, pattern }) => name !== appearance &&
      distinct.includes(name) && pattern.test(title))) return -1;
  return term.pattern.test(description) ? 1 : 0;
}

// Pieces that can mention another accessory, as in "bag with a chain" or "earrings with pendants".
const competingTerms = [...garmentTerms, ...accessoryTerms.filter(({ en }) => en === 'bag' || jewelryTypes.includes(en))];

const jacketNames = word('bombers?|puffers?|бомбер\\p{L}*|пуховик\\p{L}*|дублянк\\p{L}*|косух\\p{L}*');

export function indexedGarmentMatches(title, terms, aliases) {
  if (!terms.pattern) return true;
  const text = title.replace(/(?<=\p{L})[-–](?=\p{L})/gu, ' ');
  if (terms.en === 'shirt' && garmentTerms.find(({ en }) => en === 't-shirt').pattern.test(text)) return false;
  // Ukrainian denim adjectives often modify a different garment, such as a denim jacket.
  const garmentTitle = text.replace(/(?:^|[^\p{L}])джинсов\p{L}*/giu, ' ');
  if (accessoryTerms.includes(terms)) {
    // "Coat with a belt" is a coat. "Top" is skipped because it also describes bags, as in "top handle".
    const position = garmentTitle.search(terms.pattern);
    return position >= 0 && !competingTerms.some(({ en, pattern }) => {
      const garment = en === 'top' || en === terms.en ? -1 : garmentTitle.search(pattern);
      return garment >= 0 && garment < position;
    });
  }
  if (terms.pattern.test(garmentTitle) || (terms.en === 'jacket' && jacketNames.test(garmentTitle))) return true;
  return aliases.some((alias) => phrase(alias).test(garmentTitle));
}
