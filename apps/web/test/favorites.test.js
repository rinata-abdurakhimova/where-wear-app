import assert from 'node:assert/strict';
import test from 'node:test';
import { favoriteKey, favoriteSnapshot, validatedFavorite } from '../lib/favorites.js';

test('live favorites key by stable retailer ID or a normalized variant link', () => {
  const result = { title: 'Wide-leg jeans', storeName: 'Shop', url: 'https://shop.example.com/item?utm_source=x&size=M#top' };
  const snapshot = favoriteSnapshot(result, 'live');
  assert.equal(favoriteKey(snapshot), 'live:https://shop.example.com/item?size=M');
  assert.equal(favoriteKey({ ...snapshot, sourceId: 'stable-id' }), 'live:stable-id');
  assert.equal(validatedFavorite(snapshot).priceMinor, null);
  assert.throws(() => validatedFavorite({ ...snapshot, url: 'javascript:alert(1)' }));
});

test('legacy demo variants retain their identity, local links, and saved price', () => {
  const item = validatedFavorite(favoriteSnapshot({
    variantId: 'M-red', title: 'Red sweater', storeName: 'Demo Store',
    productUrl: '/demo/catalog#demo-cotton', imageUrl: '/cranberry-sweater.webp',
    size: 'M', color: 'red', priceMinor: 250000, currency: 'UAH',
  }, 'demo'));
  assert.equal(item.key, 'demo:M-red');
  assert.equal(item.url, '/demo/catalog#demo-cotton');
  assert.equal(item.imageUrl, '/cranberry-sweater.webp');
  assert.equal(item.priceMinor, 250000);
  assert.equal(item.detail, 'Size M · red');
});
