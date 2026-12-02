import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleReference } from '../fixtures/reference-1px.js';
import { detectLook, localizePiece } from '../src/look.js';

test('outfit detection sends one inline photo and cleans each piece', async () => {
  const reference = sampleReference();
  const { pieces } = await detectLook(reference, async ({ parts }) => {
    assert.equal(parts.length, 1);
    assert.equal(parts[0].inlineData.mimeType, reference.mimeType);
    return { pieces: [
      { name: ' Blouse ', category: 'blouse', color: 'white', cut: 'Relaxed Fit', pattern: '', details: ['Bow collar', 'bow collar', 3], box: [10, 20, 400, 600] },
      { name: 'Watch', category: 'gadget', color: 'unknown', box: [500, 0, 100, 10] },
      { name: '' }, null
    ] };
  });
  assert.deepEqual(pieces, [
    { name: 'Blouse', category: 'blouse', color: 'white', cut: 'relaxed fit', pattern: '', details: ['bow collar'], box: [10, 20, 400, 600] },
    { name: 'Watch', category: 'other', color: '', cut: '', pattern: '', details: [], box: null }
  ]);
});

test('an outfit has at most eight pieces and malformed output is unavailable', async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({ name: `Piece ${index}`, category: 'top' }));
  assert.equal((await detectLook(sampleReference(), async () => ({ pieces: many }))).pieces.length, 8);
  await assert.rejects(detectLook(sampleReference(), async () => ({})), { code: 'INTERPRETATION_UNAVAILABLE' });
});

test('localization keeps only requested traits', async () => {
  const piece = { name: 'Blouse', category: 'blouse', color: 'white', cut: '', pattern: '', details: ['bow collar'] };
  const result = await localizePiece({ country: 'UA', piece }, async () => ({
    query: ' біла блуза з бантом ', traits: [{ trait: 'bow collar', terms: ['З бантом', 'x'] }, { trait: 'invented', terms: ['abc'] }]
  }));
  assert.deepEqual(result, { query: 'біла блуза з бантом', traits: [{ trait: 'bow collar', terms: ['з бантом'] }] });
  await assert.rejects(localizePiece({ country: 'UA', piece }, async () => ({ query: '', traits: [] })), { code: 'INTERPRETATION_UNAVAILABLE' });
});
