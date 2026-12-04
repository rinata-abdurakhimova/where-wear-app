import { publicUrl } from '../../lib/favorites.js';

const countryCode = /^[A-Z]{2}$/u;
const currencyCode = /^[A-Z]{3}$/u;
const matchTypes = ['confirmed', 'possible', 'similar'];

function text(value, length = 300) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}

function list(value, normalize, maximum = 24) {
  return Array.isArray(value) ? value.slice(0, maximum).map((item) => normalize(item)).filter(Boolean) : [];
}

function url(value, local = false) {
  try {
    return publicUrl(value, { local, optional: true });
  } catch {
    return null;
  }
}

function timestamp(value) {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null;
}

function country(value) {
  return typeof value === 'string' && countryCode.test(value) ? value : null;
}

function evidence(value) {
  const sourceUrl = url(value?.sourceUrl, true);
  const checkedAt = timestamp(value?.checkedAt);
  return sourceUrl && checkedAt ? { sourceUrl, checkedAt, note: text(value.note, 500) } : null;
}

function minorPrice(value, currency) {
  return typeof currency === 'string' && currencyCode.test(currency) && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function listedPrice(value) {
  const { amount, currency, startingAt } = value ?? {};
  if (typeof amount !== 'number' || amount < 0 || minorPrice(Math.round(amount * 100), currency) === null) return null;
  return { amount, currency, startingAt: Boolean(startingAt) };
}

function composition(value) {
  return list(value, (component) => {
    const fiber = text(component?.fiber);
    const percent = component?.percent;
    return fiber && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? { fiber, percent } : null;
  });
}

function delivery(value) {
  if (!value) return null;
  return { status: text(value.status), carrier: text(value.carrier), businessDays: text(String(value.businessDays ?? ''), 60),
    scope: text(value.scope), sourceUrl: url(value.sourceUrl) };
}

export function normalizePurchaseCard(value) {
  const { listing, mode } = value ?? {};
  if (!listing || (mode !== 'demo' && mode !== 'live')) return null;
  const demo = mode === 'demo';
  const link = url(demo ? listing.productUrl : listing.url, demo);
  const title = text(listing.title, 400);
  const storeName = text(listing.storeName, 200);
  if (!link || !title || !storeName) return null;

  const details = { title, storeName, imageUrl: url(listing.imageUrl, demo) };
  if (demo) return { mode, listing: {
    ...details, productUrl: link, variantId: text(listing.variantId, 1000), size: text(listing.size), color: text(listing.color), detail: text(listing.detail),
    priceMinor: minorPrice(listing.priceMinor, listing.currency), currency: text(listing.currency, 3),
    composition: composition(listing.composition), sizeChartUrl: url(listing.sizeChartUrl, true),
    sizeEvidence: evidence(listing.sizeEvidence), compositionEvidence: evidence(listing.compositionEvidence),
    deliveryEvidence: evidence(listing.deliveryEvidence),
  } };

  return { mode, match: matchTypes.includes(value.match) ? value.match : null,
    destination: country(value.destination),
    requestedFeatures: list(value.requestedFeatures, text), listing: {
      ...details, url: link, id: text(listing.id, 1000) || null, imageUrls: list(listing.imageUrls, (image) => url(image), 8),
      price: listedPrice(listing.price), sizes: list(listing.sizes, text), colors: list(listing.colors, text),
      material: text(listing.material, 500), features: list(listing.features, text), inStock: listing.inStock === true,
      deliveryCountry: country(listing.deliveryCountry),
      delivery: delivery(listing.delivery), audience: text(listing.audience), seller: text(listing.seller),
      affiliate: Boolean(listing.affiliate), checkedAt: timestamp(listing.checkedAt), stale: Boolean(listing.stale),
      unconfirmedFields: list(listing.unconfirmedFields, text), similarReason: text(listing.similarReason, 500),
      requestedFeatures: Array.isArray(listing.requestedFeatures) ? list(listing.requestedFeatures, text) : null,
      matchedTraits: list(listing.matchedTraits, text), googleShopping: Boolean(listing.googleShopping),
      stockSource: text(listing.stockSource),
    },
  };
}

export function purchaseCardFromFavorite(item) {
  const { mode, url: link, priceMinor, currency, startingAt, detail, ...listing } = item;
  if (mode === 'demo') return normalizePurchaseCard({ mode, listing: {
    ...listing, productUrl: link, variantId: item.key.slice(5), priceMinor, currency, detail,
  } });

  const safeLink = url(link);
  if (!safeLink) return null;
  const target = new URL(safeLink);
  const googleShopping = ['www.google.com', 'google.com', 'shopping.google.com'].includes(target.hostname) &&
    (target.pathname.startsWith('/shopping') || target.searchParams.get('tbm') === 'shop' || target.searchParams.get('udm') === '28');
  const price = priceMinor == null ? null : { amount: priceMinor / 100, currency, startingAt };
  const sourceId = item.key.slice(5);
  const id = /^https?:\/\//u.test(sourceId) ? null : sourceId;
  return normalizePurchaseCard({ mode, listing: { ...listing, id, url: safeLink, seller: detail, price, googleShopping } });
}

export function purchaseShoppingSearch(title) {
  const target = new URL('https://www.google.com/search');
  target.searchParams.set('tbm', 'shop');
  target.searchParams.set('q', title);
  return target.href;
}
