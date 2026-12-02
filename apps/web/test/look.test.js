import assert from 'node:assert/strict';
import test from 'node:test';
import { styleFirst, darkColors, darkTint, editablePiece, lookTotals, pieceRequest, requestKey, runLimited } from '../lib/look.js';

const settings = { country: 'UA', currency: 'UAH', audience: '', favoriteWebsites: [] };

test('pieces use the saved clothing size only where it applies', () => {
  assert.equal(editablePiece({ name: 'Coat', categories: ['coat'] }, 1, 'M').size, 'M');
  assert.equal(editablePiece({ name: 'Boots', categories: ['boots'] }, 2, 'M').size, '');
  assert.equal(editablePiece({ name: 'Scarf', categories: ['scarf'] }, 3, 'M').size, '');
});

test('requests reflect corrections and ignore the card count when compared', () => {
  const piece = { ...editablePiece({ name: 'Blouse', categories: ['blouse'] }, 1), details: 'bow collar, puff sleeves', budget: '1500' };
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

test('two readings of a piece stay editable and reach the request', () => {
  const piece = editablePiece({ name: 'Jeans', categories: ['jeans'], colors: ['navy', 'black'], cuts: ['baggy', 'straight-leg'], patterns: ['solid'] }, 1);
  assert.equal(piece.cut, 'baggy or straight-leg');
  assert.deepEqual(pieceRequest(piece, settings, 10).piece,
    { name: 'Jeans', categories: ['jeans'], colors: ['navy', 'black'], cuts: ['baggy', 'straight-leg'], patterns: ['solid'], details: [] });
  assert.deepEqual(pieceRequest({ ...piece, color: '', category: 'other', otherCategory: 'top' }, settings, 10).piece.categories, ['other']);
  assert.deepEqual(pieceRequest({ ...piece, color: '' }, settings, 10).piece.colors, []);
  assert.throws(() => pieceRequest({ ...piece, cut: 'a or b or c' }, settings, 10), /up to two/);
});

test('navy and black stay together unless the blue tint settles it', () => {
  const pixels = (...colors) => Uint8ClampedArray.from(colors.flatMap((color) => [...color, 255]));
  assert.deepEqual(darkColors(['black'], darkTint(pixels([20, 21, 54], [25, 30, 65], [255, 255, 255]))), ['navy']);
  assert.deepEqual(darkColors(['black'], darkTint(pixels([20, 22, 28], [12, 12, 14], [40, 40, 44]))), ['black']);
  assert.deepEqual(darkColors(['black'], darkTint(pixels([20, 22, 36], [22, 24, 38]))), ['navy', 'black']);
  assert.deepEqual(darkColors(['navy'], 0), ['navy', 'black']);
  assert.deepEqual(darkColors(['black', 'brown'], 30), ['black', 'brown']);
  assert.equal(darkTint(pixels([255, 255, 255], [240, 240, 240])), null);
});

test('listings naming the wanted cut lead without reordering the rest', () => {
  const cards = [{ listing: { id: 1 } }, { listing: { id: 2, styleMatch: true } }, { listing: { id: 3, styleMatch: false } },
    { listing: { id: 4, styleMatch: true }, match: 'similar' }];
  assert.deepEqual(styleFirst(cards).map(({ listing }) => listing.id), [2, 1, 4, 3]);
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
