function termMap(aliasesByTerm) {
  return new Map(Object.entries(aliasesByTerm).flatMap(([term, aliases]) =>
    [term, ...aliases].map((alias) => [alias, term])
  ));
}

const forms = (stem, endings) => endings.map((ending) => stem + ending);
const adjectiveEndings = ['ий', 'а', 'е', 'і', 'ого', 'ому', 'им', 'ім', 'ої', 'ій', 'ою', 'у', 'их', 'ими'];
const blueEndings = ['ій', 'я', 'є', 'і', 'ього', 'ьому', 'ім', 'ьої', 'ьою', 'ю', 'іх', 'іми'];
const materialEndings = ['', 'у', 'ом', 'і'];
const adjective = (stem) => forms(stem, adjectiveEndings);
const material = (stem, adjectiveStem) => [...forms(stem, materialEndings), ...adjective(adjectiveStem)];

export const colors = termMap({
  red: adjective('червон'),
  burgundy: ['бордо', ...adjective('бордов')],
  cream: [...adjective('кремов'), ...adjective('молочн')],
  navy: ['navy blue', 'dark blue', ...forms('темно-син', blueEndings)],
  blue: forms('син', blueEndings),
  grey: ['gray', ...adjective('сір')],
  black: adjective('чорн'),
  white: adjective('біл'),
  beige: adjective('бежев'),
  green: adjective('зелен'),
  brown: adjective('коричнев'),
  pink: adjective('рожев'),
  yellow: adjective('жовт')
});

const localizedColors = {
  UA: { red: 'червоний', burgundy: 'бордовий', cream: 'молочний', navy: 'темно-синій', blue: 'синій',
    grey: 'сірий', black: 'чорний', white: 'білий', beige: 'бежевий', green: 'зелений',
    brown: 'коричневий', pink: 'рожевий', yellow: 'жовтий' },
  DE: { red: 'rot', burgundy: 'bordeaux', cream: 'creme', navy: 'dunkelblau', blue: 'blau',
    grey: 'grau', black: 'schwarz', white: 'weiß', beige: 'beige', green: 'grün',
    brown: 'braun', pink: 'rosa', yellow: 'gelb' },
  PL: { red: 'czerwony', burgundy: 'bordowy', cream: 'kremowy', navy: 'granatowy', blue: 'niebieski',
    grey: 'szary', black: 'czarny', white: 'biały', beige: 'beżowy', green: 'zielony',
    brown: 'brązowy', pink: 'różowy', yellow: 'żółty' }
};

for (const translations of Object.values(localizedColors)) {
  for (const [canonical, translated] of Object.entries(translations)) colors.set(translated, canonical);
}

export function colorSearchTerms(color, country) {
  if (!color) return [];
  const aliases = [...colors].filter(([, canonical]) => canonical === color).map(([alias]) => alias);
  const translations = localizedColors[country];
  const localized = translations && Object.hasOwn(translations, color) ? translations[color] : null;
  return [...new Set([localized, color, ...aliases].filter(Boolean))];
}

export const fibers = termMap({
  cotton: [
    'organic cotton', 'коттон', 'котон', 'органічна бавовна', 'органічної бавовни',
    ...forms('бавовн', ['а', 'и', 'у', 'і', 'ою']), ...adjective('бавовнян')
  ],
  wool: [
    'merino wool', 'шерсть', 'шерсті', 'мериносова вовна', 'мериносової вовни',
    ...forms('вовн', ['а', 'и', 'у', 'і', 'ою']), ...adjective('вовнян')
  ],
  linen: material('льон', 'ллян'),
  cashmere: [...material('кашемір', 'кашеміров'), ...adjective('кашемірн')],
  silk: material('шовк', 'шовков'),
  acrylic: material('акрил', 'акрилов'),
  polyamide: ['nylon', 'нейлон', 'нейлону', 'поліамід', 'поліаміду'],
  polyester: [...material('поліестер', 'поліестеров'), ...adjective('поліестерн')],
  viscose: [...forms('віскоз', ['а', 'и', 'у', 'і', 'ою']), ...adjective('віскозн')],
  elastane: ['еластан', 'еластану'],
  denim: material('денім', 'денімов')
});
