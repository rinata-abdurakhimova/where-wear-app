export function publicUrl(value, { local = false, optional = false } = {}) {
  if (optional && !value) return null;
  if (typeof value !== 'string' || !value || value.length > 4096) throw new Error('This item has an invalid link.');
  if (local && /^\/(?:demo\/catalog#[\w-]+|[\w-]+\.(?:jpg|png|webp))$/iu.test(value)) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('This item has an invalid link.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('This item has an invalid link.');
  }
  return url.href;
}

function normalizedListingUrl(value) {
  const url = new URL(value);
  url.hash = '';
  for (const parameter of [...url.searchParams.keys()]) {
    if (/^(?:utm_.+|srsltid|gclid|fbclid)$/iu.test(parameter)) url.searchParams.delete(parameter);
  }
  url.searchParams.sort();
  return url.href;
}

export function favoriteSnapshot(item, mode) {
  const demo = mode === 'demo';
  return {
    mode,
    sourceId: demo ? item.variantId : item.id ?? null,
    title: item.title, storeName: item.storeName, url: demo ? item.productUrl : item.url,
    imageUrl: item.imageUrl ?? null,
    priceMinor: demo ? item.priceMinor : item.price ? Math.round(item.price.amount * 100) : null,
    currency: demo ? item.currency : item.price?.currency ?? null,
    startingAt: !demo && Boolean(item.price?.startingAt),
    detail: demo ? [item.size && 'Size ' + item.size, item.color].filter(Boolean).join(' · ') : item.seller ?? '',
  };
}

export function favoriteKey({ mode, sourceId, url }) {
  return mode === 'demo' ? 'demo:' + sourceId : 'live:' + (sourceId || normalizedListingUrl(url));
}

export function validatedFavorite(item) {
  if (!item || !['demo', 'live'].includes(item.mode)) throw new Error('Choose a valid product to save.');
  const { mode, startingAt } = item;
  const local = mode === 'demo';
  const title = typeof item.title === 'string' ? item.title.trim().slice(0, 400) : '';
  const storeName = typeof item.storeName === 'string' ? item.storeName.trim().slice(0, 200) : '';
  const sourceId = typeof item.sourceId === 'string' && item.sourceId.length <= 1000 && item.sourceId.trim() || null;
  if (!title || !storeName || (local && !sourceId)) throw new Error('Choose a valid product to save.');
  const url = publicUrl(item.url, { local });
  let imageUrl = null;
  try {
    imageUrl = publicUrl(item.imageUrl, { local, optional: true });
  } catch {
    // A missing thumbnail should not prevent saving a product.
  }
  const currency = typeof item.currency === 'string' && /^[A-Z]{3}$/u.test(item.currency) ? item.currency : null;
  const priceMinor = currency && Number.isSafeInteger(item.priceMinor) && item.priceMinor >= 0 ? item.priceMinor : null;
  const detail = typeof item.detail === 'string' ? item.detail.slice(0, 150) : '';
  const key = favoriteKey({ mode, sourceId, url });
  if (key.length > 2000) throw new Error('This item has an invalid link.');
  return { key, mode, title, storeName, url, imageUrl, priceMinor, currency, startingAt: Boolean(startingAt), detail };
}
