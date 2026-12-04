function terms(entries) {
  return entries.map(([pattern, en, ...uk]) => ({
    pattern: new RegExp(String.raw`(?:^|[^\p{L}])(?:` + pattern.source + String.raw`)(?!\p{L})`, 'iu'),
    en,
    uk
  }));
}

// Retailer catalogs expect short garment keywords, often in the storefront's language.
export const garmentTerms = terms([
  [/sweaters?|jumpers?|pullovers?|светр\p{L}*|джемпер\p{L}*|пуловер\p{L}*/, 'sweater', 'светр', 'джемпер', 'пуловер'],
  [/cardigans?|кардиган\p{L}*/, 'cardigan', 'кардиган'],
  [/hoodies|hoodie|худі/, 'hoodie', 'худі'],
  [/sweatshirts?|світшот\p{L}*/, 'sweatshirt', 'світшот'],
  [/t[- ]?shirts?|tees?|футболк\p{L}*/, 't-shirt', 'футболка'],
  [/shirts?|сорочк\p{L}*|рубашк\p{L}*|вишиванк\p{L}*/, 'shirt', 'сорочка'],
  [/blouses?|блуз\p{L}*/, 'blouse', 'блуза'],
  [/dresses|dress|сукн\p{L}*|платт\p{L}*/, 'dress', 'сукня'],
  [/skirts?|спідниц\p{L}*/, 'skirt', 'спідниця'],
  [/jeans|джинс\p{L}*/, 'jeans', 'джинси'],
  [/trousers|pants|штан\p{L}*|брюк\p{L}*/, 'trousers', 'штани'],
  [/shorts|шорт\p{L}*/, 'shorts', 'шорти'],
  [/jackets?|куртк\p{L}*|жакет\p{L}*/, 'jacket', 'жакет'],
  [/coats?|пальт\p{L}*/, 'coat', 'пальто'],
  [/tank[ -]tops?|tops?|майк\p{L}*|топ(?:и|а|ів|ом)?/, 'top', 'топ', 'майка']
]);

// Shoes and accessories for Shop the Look. Photo review and text interpretation use garmentTerms only.
export const accessoryTerms = terms([
  [/sneakers?|trainers|кросівк\p{L}*|кед(?:и|ів)/, 'sneakers', 'кросівки', 'кеди'],
  [/boots?|черевик\p{L}*|чобот\p{L}*|чобіт|ботильйон\p{L}*/, 'boots', 'черевики', 'чоботи'],
  [/sandals?|сандал\p{L}*|босоніжк\p{L}*/, 'sandals', 'босоніжки', 'сандалі'],
  [/shoes?|loafers?|heels|pumps|туфл\p{L}*|лофер\p{L}*|балетк\p{L}*/, 'shoes', 'туфлі', 'лофери'],
  [/(?:hand)?bags?|totes?|backpacks?|clutch(?:es)?|сумк\p{L}*|сумочк\p{L}*|рюкзак\p{L}*|клатч\p{L}*/, 'bag', 'сумка'],
  [/scarf|scarfs|scarves|shawls?|шарф\p{L}*|хустк\p{L}*|палантин\p{L}*/, 'scarf', 'шарф', 'хустка'],
  [/hats?|beanies?|caps?(?!\s+sleeve)|berets?|шапк\p{L}*|кепк\p{L}*|капелюх\p{L}*|берет\p{L}*/, 'hat', 'шапка', 'капелюх'],
  [/belts?|ремінь|ремен\p{L}*|пояс(?:и|а)?/, 'belt', 'ремінь', 'пояс'],
  [/necklaces?|chokers?|pendants?|намист\p{L}*|кольє|підвіск\p{L}*|кулон\p{L}*|чокер\p{L}*|ланцюж\p{L}*/, 'necklace', 'намисто', 'кольє', 'підвіска'],
  [/earrings?|сереж\p{L}*|сережок|кульчик\p{L}*/, 'earrings', 'сережки'],
  [/bracelets?|bangles?|браслет\p{L}*/, 'bracelet', 'браслет'],
  [/rings?|каблучк\p{L}*|каблучок|перстен\p{L}*|перстн\p{L}*/, 'ring', 'каблучка', 'перстень'],
  [/jewell?ery|brooch(?:es)?|прикрас\p{L}*|брошк\p{L}*/, 'jewelry', 'прикраси'],
  [/watch(?:es)?|годинник\p{L}*/, 'watch', 'годинник'],
  [/gloves?|mittens?|рукавичк\p{L}*/, 'gloves', 'рукавички'],
  [/sunglasses|окуляр\p{L}*/, 'sunglasses', 'сонцезахисні окуляри'],
  [/tights|колгот\p{L}*/, 'tights', 'колготки']
]);

export const jewelryTypes = ['necklace', 'earrings', 'bracelet', 'ring', 'jewelry'];

export const pieceTerms = [...garmentTerms, ...accessoryTerms];
