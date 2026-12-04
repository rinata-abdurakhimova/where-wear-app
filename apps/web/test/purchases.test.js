import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import test from 'node:test';
import { favoriteSnapshot, validatedFavorite } from '../lib/favorites.js';
import { purchaseId, purchaseIdentity, purchaseProduct, readPurchaseAmount, validPurchaseDay } from '../features/purchases/purchases.js';

test('demo search cards and saved favorites identify the same purchase', async () => {
  const card = favoriteSnapshot({ variantId: 'demo-sweater-m', title: 'Cotton sweater', storeName: 'Demo shop',
    productUrl: '/demo/catalog#sweater', priceMinor: 250000, currency: 'UAH' }, 'demo');
  const saved = validatedFavorite(card);
  const product = purchaseProduct(saved);
  assert.deepEqual(product, { key: 'demo:demo-sweater-m', title: 'Cotton sweater' });
  assert.equal(saved.sourceId, undefined);
  const identity = purchaseIdentity(product.key);
  const clientDigest = new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(identity)));
  const serverDigest = createHash('sha256').update(identity).digest();
  assert.equal(purchaseId(clientDigest), purchaseId(serverDigest));
  assert.notEqual(purchaseId(serverDigest), purchaseId(createHash('sha256')
    .update(purchaseIdentity('demo:demo-sweater-l')).digest()));
});

test('amount paid accepts a decimal comma and rejects invalid prices and dates', () => {
  assert.equal(readPurchaseAmount('2250,50'), 225050);
  assert.equal(readPurchaseAmount('0'), 0);
  assert.throws(() => readPurchaseAmount('1.001'));
  assert.throws(() => readPurchaseAmount('10000000000'));
  assert.equal(validPurchaseDay('2028-02-29'), true);
  assert.equal(validPurchaseDay('2026-02-31'), false);
});
