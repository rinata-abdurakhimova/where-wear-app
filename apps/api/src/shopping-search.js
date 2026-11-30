import { retailerDomain, retailerWebsite } from './retailer-source.js';

const languages = { UA: 'uk', DE: 'de', PL: 'pl', GB: 'en', US: 'en' };

function indexedPrice(value, currency) {
  if (typeof value !== 'string') return null;
  const markers = { UAH: /₴|UAH|грн\.?/iu, EUR: /€|EUR/iu, PLN: /zł|PLN/iu, GBP: /£|GBP/iu, USD: /\bUSD\b|US\$/iu };
  if (!markers[currency]?.test(value)) return null;
  const amount = value.replace(markers[currency], '').trim().replace(/[\s\u00a0\u202f]/g, '');
  if (!/^\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ''] = /[.,]\d{1,2}$/.test(amount) ? [amount.slice(0, amount.search(/[.,]\d{1,2}$/)), amount.slice(amount.search(/[.,]\d{1,2}$/) + 1)] : [amount];
  return { amount: Number(whole.replace(/[.,]/g, '') + '.' + fraction), currency };
}

export async function findIndexedProducts(query, country, currency, apiKey = process.env.SERPER_API_KEY) {
  if (!apiKey?.trim()) return [];
  const response = await fetch('https://google.serper.dev/shopping', {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: query, gl: country.toLowerCase(), hl: languages[country] ?? 'en' }),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) throw new Error('Product search index returned HTTP ' + response.status + '.');
  const { shopping } = await response.json();
  if (!Array.isArray(shopping)) return [];
  return shopping.slice(0, 30).flatMap((item) => {
    const website = retailerWebsite(item?.link);
    const url = website && URL.parse(item.link);
    if (!url || url.protocol !== 'https:' || url.pathname === '/' || typeof item.title !== 'string' || !item.title.trim()) return [];
    return [{
      retailer: {
        id: retailerDomain(website.hostname), homepage: website,
        name: typeof item.source === 'string' && item.source.trim() ? item.source.trim() : website.hostname
      },
      product: {
        title: item.title.trim(), permalink: url.href, imageUrl: item.imageUrl,
        price: indexedPrice(item.price, currency), indexed: true
      }
    }];
  });
}
