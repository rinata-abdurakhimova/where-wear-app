import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePurchaseCard, purchaseCardFromFavorite, purchaseShoppingSearch } from '../features/purchases/purchase-card.js';

test('a live purchase preserves the original Shopping offer and its displayed details', () => {
  const link = 'https://www.google.com/search?ibp=oshop&prds=offer%3A123&hl=uk#offer-2';
  const card = normalizePurchaseCard({ mode: 'live', match: 'confirmed', destination: 'UA', requestedFeatures: ['Wool'],
    listing: { id: 'live-offer-123', title: 'Wool coat', storeName: 'Example shop', url: link,
      googleShopping: true, imageUrl: 'https://example.com/coat.jpg', imageUrls: ['https://example.com/back.jpg'],
      price: { amount: 2499, currency: 'UAH', startingAt: true }, sizes: ['M', 'L'], colors: ['Black'],
      material: 'Wool', features: ['Lined'], inStock: true, deliveryCountry: 'UA', checkedAt: '2026-12-04T12:00:00Z',
      delivery: { status: 'confirmed', carrier: 'Nova Post', businessDays: '2–3', sourceUrl: 'https://example.com/delivery' } } });
  assert.equal(card.listing.url, link);
  assert.equal(card.listing.googleShopping, true);
  assert.equal(card.listing.price.startingAt, true);
  assert.deepEqual(card.listing.sizes, ['M', 'L']);
  assert.deepEqual(card.listing.imageUrls, ['https://example.com/back.jpg']);
  assert.equal(card.listing.delivery.sourceUrl, 'https://example.com/delivery');
  assert.deepEqual(normalizePurchaseCard(card), card);
});

test('demo product cards retain evidence and reject unsafe offer URLs', () => {
  const listing = { title: 'Sweater', storeName: 'Demo store', variantId: 'demo-sweater-m',
    productUrl: '/demo/catalog#sweater', imageUrl: '/cranberry-sweater.webp', priceMinor: 250000, currency: 'UAH',
    size: 'M', color: 'red', composition: [{ fiber: 'cotton', percent: 100 }],
    sizeEvidence: { sourceUrl: '/demo/catalog#sweater-size', checkedAt: '2026-12-04T12:00:00Z' } };
  const card = normalizePurchaseCard({ mode: 'demo', listing });
  assert.equal(card.listing.imageUrl, '/cranberry-sweater.webp');
  assert.equal(card.listing.sizeEvidence.sourceUrl, '/demo/catalog#sweater-size');
  assert.deepEqual(card.listing.composition, listing.composition);
  assert.equal(normalizePurchaseCard({ mode: 'demo', listing: { ...listing, productUrl: 'javascript:alert(1)' } }), null);
});

test('saved favorites keep their retailer link and old purchases can search by title', () => {
  const link = 'https://example.com/product?variant=23&ref=partner';
  const card = purchaseCardFromFavorite({ key: 'live:product-23', mode: 'live', title: 'Wool coat',
    storeName: 'Example shop', url: link, currency: 'UAH', priceMinor: 249900, detail: 'Example seller' });
  assert.equal(card.listing.url, link);
  assert.equal(card.listing.id, 'product-23');
  assert.equal(card.listing.seller, 'Example seller');
  assert.equal(card.listing.price.amount, 2499);
  const fallback = new URL(purchaseShoppingSearch('Coat & belt'));
  assert.equal(fallback.searchParams.get('tbm'), 'shop');
  assert.equal(fallback.searchParams.get('q'), 'Coat & belt');
});
