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
  yellow: [...adjective('жовт'), ...adjective('лимонн'), ...adjective('жовто-лимонн'), 'lemon yellow'],
  orange: adjective('помаранчев'),
  purple: adjective('фіолетов')
});

export const fibers = termMap({
  cotton: [
    'organic cotton', 'коттон', 'котон', 'органічна бавовна', 'органічної бавовни',
    ...forms('бавовн', ['а', 'и', 'у', 'і', 'ою']), ...adjective('бавовнян')
  ],
  wool: [
    'merino wool', 'шерсть', 'шерсті', 'мериносова вовна', 'мериносової вовни', 'меріно вовна', 'мерино вовна',
    ...forms('вовн', ['а', 'и', 'у', 'і', 'ою']), ...adjective('вовнян')
  ],
  linen: material('льон', 'ллян'),
  cashmere: [...material('кашемір', 'кашеміров'), ...adjective('кашемірн')],
  silk: material('шовк', 'шовков'),
  acrylic: [...material('акрил', 'акрилов'), ...material('акріл', 'акрілов')],
  polyamide: ['nylon', 'нейлон', 'нейлону', 'поліамід', 'поліаміду'],
  polyester: [...material('поліестер', 'поліестеров'), ...adjective('поліестерн')],
  viscose: [...forms('віскоз', ['а', 'и', 'у', 'і', 'ою']), ...adjective('віскозн')],
  elastane: ['еластан', 'еластану'],
  denim: material('денім', 'денімов')
});
