const regionalMarkets = ['UA', 'DE', 'PL', 'GB', 'US'];

export const catalogRetailers = new Map([
  ['answear.ua', { name: 'Answear', host: 'answear.ua', markets: ['UA'], productPath: /^\/p\/[^/]+\/?$/i }],
  ['reserved.com', { name: 'Reserved', host: 'www.reserved.com', markets: ['UA'], productPath: /\/[^/]+-[a-z0-9]{5}-[a-z0-9]{3}\/?$/i }],
  ['intertop.ua', { name: 'Intertop', host: 'intertop.ua', markets: ['UA'], productPath: /\/product\/[^/]+\/?$/i }],
  ['kasta.ua', { name: 'Kasta', host: 'kasta.ua', markets: ['UA'], marketplace: true, productPath: /\/product\/[^/]+\/?$/i }],
  ['rozetka.com.ua', { name: 'Rozetka', host: 'rozetka.com.ua', markets: ['UA'], marketplace: true, productPath: /\/p\d+\/?$/i }],
  ['mango.com', { name: 'Mango', host: 'shop.mango.com', markets: ['UA', 'GB'], productPath: /\/p\/.+\/\d{8}(?:\/[a-z0-9]+){0,2}\/?$/i }],
  ['zara.com', { name: 'Zara', host: 'www.zara.com', markets: regionalMarkets, productPath: /-p\d+\.html$/i }],
  ['hm.com', { name: 'H&M', host: 'www2.hm.com', markets: regionalMarkets, productPath: /\/productpage\.\d+\.html$/i }],
  ['romanovashop.com', { name: 'Romanova Shop', host: 'romanovashop.com', markets: [],
    productPath: /^\/product\/[^/]+\/?$/i, publicCatalog: true }]
]);

export function defaultCatalogRetailers(country, catalogs) {
  return [...catalogRetailers]
    .filter(([id, retailer]) => retailer.markets.includes(country) || catalogs.has(id))
    .sort(([a], [b]) => Number(Boolean(catalogs.get(b)?.available)) - Number(Boolean(catalogs.get(a)?.available)))
    .slice(0, 5)
    .map(([id, { name, host }]) => ({ id, name, homepage: new URL('https://' + host) }));
}
