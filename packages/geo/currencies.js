export const shoppingCurrencies = Object.freeze([
  'AED', 'ARS', 'AUD', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY', 'COP', 'CZK', 'DKK', 'EGP', 'EUR',
  'GBP', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KRW', 'MXN', 'MYR', 'NOK', 'NZD',
  'PEN', 'PHP', 'PLN', 'RON', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'UAH', 'USD', 'VND', 'ZAR',
]);

export const defaultShoppingCurrency = 'UAH';

const countriesByCurrency = {
  AED: 'AE', ARS: 'AR', AUD: 'AU CX CC HM KI NF NR TV', BRL: 'BR', CAD: 'CA', CHF: 'CH LI', CLP: 'CL',
  CNY: 'CN', COP: 'CO', CZK: 'CZ', DKK: 'DK FO GL', EGP: 'EG',
  EUR: 'AD AT AX BE BG CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT',
  GBP: 'GB GG IM JE', HKD: 'HK', HUF: 'HU', IDR: 'ID', ILS: 'IL', INR: 'IN', ISK: 'IS', JPY: 'JP',
  KRW: 'KR', MXN: 'MX', MYR: 'MY', NOK: 'NO SJ', NZD: 'NZ CK NU PN TK', PEN: 'PE', PHP: 'PH',
  PLN: 'PL', RON: 'RO', SAR: 'SA', SEK: 'SE', SGD: 'SG', THB: 'TH', TRY: 'TR', TWD: 'TW', UAH: 'UA',
  USD: 'US AS EC FM GU IO MH MP PR PW SV TC TL UM VG VI', VND: 'VN', ZAR: 'ZA',
};

const currenciesByCountry = new Map(Object.entries(countriesByCurrency)
  .flatMap(([currency, countries]) => countries.split(' ').map((country) => [country, currency])));

export function currencyForCountry(country) {
  return currenciesByCountry.get(country);
}

export function suggestedCurrency(browserLocale, deliveryCountry) {
  let locale;
  try {
    if (browserLocale) locale = new Intl.Locale(browserLocale);
  } catch {
    // A malformed locale still allows a suggestion based on delivery country.
  }
  return currencyForCountry(locale?.region) ??
    currencyForCountry(deliveryCountry) ??
    (!locale?.region ? currencyForCountry(locale?.maximize().region) : undefined) ??
    defaultShoppingCurrency;
}
