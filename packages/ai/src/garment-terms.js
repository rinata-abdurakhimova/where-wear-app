// Retailer catalogs expect short garment keywords, often in the storefront's language.
export const garmentTerms = [
  [/sweaters?|jumpers?|pullovers?|светр\p{L}*|джемпер\p{L}*|пуловер\p{L}*/, 'sweater', 'светр', 'джемпер', 'пуловер'],
  [/cardigans?|кардиган\p{L}*/, 'cardigan', 'кардиган'],
  [/hoodies|hoodie|худі/, 'hoodie', 'худі'],
  [/sweatshirts?|світшот\p{L}*/, 'sweatshirt', 'світшот'],
  [/t[- ]?shirts?|tees?|футболк\p{L}*/, 't-shirt', 'футболка'],
  [/shirts?|сорочк\p{L}*/, 'shirt', 'сорочка'],
  [/blouses?|блуз\p{L}*/, 'blouse', 'блуза'],
  [/dresses|dress|сукн\p{L}*|платт\p{L}*/, 'dress', 'сукня'],
  [/skirts?|спідниц\p{L}*/, 'skirt', 'спідниця'],
  [/jeans|джинс\p{L}*/, 'jeans', 'джинси'],
  [/trousers|pants|штан\p{L}*|брюк\p{L}*/, 'trousers', 'штани'],
  [/shorts|шорт\p{L}*/, 'shorts', 'шорти'],
  [/jackets?|куртк\p{L}*|жакет\p{L}*/, 'jacket', 'жакет'],
  [/coats?|пальт\p{L}*/, 'coat', 'пальто'],
  [/tank[ -]tops?|tops?|майк\p{L}*|топ(?:и|а|ів|ом)?/, 'top', 'топ', 'майка']
].map(([pattern, en, ...uk]) => ({
  pattern: new RegExp(String.raw`(?:^|[^\p{L}])(?:` + pattern.source + String.raw`)(?!\p{L})`, 'iu'),
  en,
  uk
}));
