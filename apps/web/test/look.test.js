import assert from 'node:assert/strict';
import test from 'node:test';
import { editablePiece, looksNavy, lookTotals, pieceRequest, requestKey, runLimited } from '../lib/look.js';

const settings = { country: 'UA', currency: 'UAH', audience: '', favoriteWebsites: [] };

test('pieces use the saved clothing size only where it applies', () => {
  assert.equal(editablePiece({ name: 'Coat', category: 'coat' }, 1, 'M').size, 'M');
  assert.equal(editablePiece({ name: 'Boots', category: 'boots' }, 2, 'M').size, '');
  assert.equal(editablePiece({ name: 'Scarf', category: 'scarf' }, 3, 'M').size, '');
});

test('requests reflect corrections and ignore the card count when compared', () => {
  const piece = { ...editablePiece({ name: 'Blouse', category: 'blouse' }, 1), details: 'bow collar, puff sleeves', budget: '1500' };
  const request = pieceRequest(piece, settings, 10);
  assert.deepEqual(request.piece.details, ['bow collar', 'puff sleeves']);
  assert.equal(request.maxPriceMinor, 150000);
  assert.equal(requestKey(request), requestKey(pieceRequest(piece, settings, 20)));
  assert.notEqual(requestKey(request), requestKey(pieceRequest({ ...piece, color: 'white' }, settings, 10)));
  assert.throws(() => pieceRequest({ ...piece, name: ' ' }, settings, 10), /Name this piece/);
});

test('totals stay separate by currency and count unpriced picks', () => {
  assert.deepEqual(lookTotals([{ price: { amount: 10.5, currency: 'EUR' } }, { price: { amount: 2, currency: 'EUR' } }, { price: null }]),
    { totals: [['EUR', 1250]], unpriced: 1, startingAt: false });
});

test('navy is told from black by its blue tint', () => {
  const pixels = (...colors) => Uint8ClampedArray.from(colors.flatMap((color) => [...color, 255]));
  assert.equal(looksNavy(pixels([20, 21, 54], [25, 30, 65], [255, 255, 255])), true);
  assert.equal(looksNavy(pixels([20, 22, 28], [12, 12, 14], [40, 40, 44])), false);
  assert.equal(looksNavy(pixels([255, 255, 255], [240, 240, 240])), false);
});

test('searches run within the concurrency limit', async () => {
  let active = 0;
  let peak = 0;
  await runLimited(Array.from({ length: 5 }, () => async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active -= 1;
  }), 2);
  assert.equal(peak, 2);
});
