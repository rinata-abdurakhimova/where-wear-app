import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleReference } from '../fixtures/reference-1px.js';
import { detectLook, localizePiece } from '../src/look.js';
import { pieceVariants } from '../src/look-terms.js';

test('outfit detection sends one inline photo and cleans each piece', async () => {
  const reference = sampleReference();
  const { pieces } = await detectLook(reference, async ({ parts }) => {
    assert.equal(parts.length, 1);
    assert.equal(parts[0].inlineData.mimeType, reference.mimeType);
    return { pieces: [
      { name: ' Blouse ', categories: ['blouse', 'shirt', 'top'], colors: ['white', 'mauve', 'cream'], cuts: ['Relaxed Fit', 'relaxed fit'], patterns: [''], details: ['Bow collar', 'bow collar', 3], box: [10, 20, 400, 600] },
      { name: 'Watch', categories: ['gadget'], colors: 'unknown', box: [500, 0, 100, 10] },
      { name: '' }, null
    ] };
  });
  assert.deepEqual(pieces, [
    { name: 'Blouse', categories: ['blouse', 'shirt'], colors: ['white', 'cream'], cuts: ['relaxed fit'], patterns: [], details: ['bow collar'], box: [10, 20, 400, 600] },
    { name: 'Watch', categories: ['other'], colors: [], cuts: [], patterns: [], details: [], box: null }
  ]);
});

test('an outfit has at most eight pieces and malformed output is unavailable', async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({ name: `Piece ${index}`, categories: ['top'] }));
  assert.equal((await detectLook(sampleReference(), async () => ({ pieces: many }))).pieces.length, 8);
  await assert.rejects(detectLook(sampleReference(), async () => ({})), { code: 'INTERPRETATION_UNAVAILABLE' });
});

test('localization keeps only requested traits', async () => {
  const piece = { name: 'Blouse', categories: ['blouse'], colors: ['white'], cuts: [], patterns: [], details: ['bow collar'] };
  const result = await localizePiece({ country: 'UA', piece }, async () => ({
    queries: [' біла блуза з бантом '], simpler: ' біла блуза ', avoid: ['unused'], traits: [{ trait: 'bow collar', terms: ['З бантом', 'x'] }, { trait: 'invented', terms: ['abc'] }]
  }));
  assert.deepEqual(result, { queries: ['біла блуза з бантом'], simpler: 'біла блуза', avoid: [],
    traits: [{ trait: 'bow collar', group: 'bow collar', terms: ['з бантом'] }] });
  await assert.rejects(localizePiece({ country: 'UA', piece }, async () => ({ queries: [''], traits: [] })), { code: 'INTERPRETATION_UNAVAILABLE' });
});

test('uncertain properties become variants that use every option', () => {
  const piece = { categories: ['jeans'], colors: ['navy', 'black'], cuts: ['baggy', 'straight-leg'], patterns: ['solid'] };
  assert.deepEqual(pieceVariants(piece).map(({ color, cut }) => `${color} ${cut}`),
    ['navy baggy', 'black baggy', 'navy straight-leg', 'black straight-leg']);
  const all = pieceVariants({ ...piece, categories: ['jeans', 'trousers'], patterns: ['solid', 'faded'] });
  assert.equal(all.length, 4);
  for (const key of ['category', 'color', 'cut', 'pattern']) assert.equal(new Set(all.map((variant) => variant[key])).size, 2);
  assert.equal(pieceVariants({ categories: ['bag'], colors: [], cuts: [], patterns: [] }).length, 1);
});

test('outerwear linings and cropped jackets do not become second options', async () => {
  const { pieces } = await detectLook(sampleReference(), async () => ({ pieces: [
    { name: 'Jacket', categories: ['jacket', 'coat'], cuts: ['cropped', 'oversized'], patterns: ['solid', 'animal print'] },
    { name: 'Top', categories: ['top', 'blouse'], patterns: ['solid', 'ribbed'] }
  ] }));
  assert.deepEqual(pieces.map(({ categories, patterns }) => [categories, patterns]),
    [[['jacket'], ['solid']], [['top', 'blouse'], ['solid', 'ribbed']]]);
});

test('detail guidance is added only for accessories and outerwear', async () => {
  const instructionsFor = async (category) => {
    let sent;
    await localizePiece({ country: 'UA', piece: { name: 'Piece', categories: [category], colors: [], cuts: [], patterns: [], details: [] } },
      async ({ instructions }) => { sent = instructions; return { queries: ['q'], simpler: '', traits: [], avoid: [] }; });
    return sent;
  };
  const top = await instructionsFor('top');
  assert.equal(await instructionsFor('jeans'), top);
  for (const category of ['earrings', 'jacket']) assert.ok((await instructionsFor(category)).startsWith(top + '\n'));
});
