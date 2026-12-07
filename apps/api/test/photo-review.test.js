import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyGarmentPhoto, classifyWardrobePhoto, reviewWardrobePhotoWithGemini } from '../src/photo-review.js';
import { interpretCatalog } from '../src/interpret-catalog.js';
import { editableFilters, mergeSearchFilters } from '../../web/lib/search-filters.js';
import { wardrobeReviewSecret } from '../../../packages/ai/src/wardrobe-review-secret.js';

const ranking = (first, second, score = 0.63, runnerUp = 0.18) => [
  { label: first, score }, { label: second, score: runnerUp }
];

test('photo review uses the main garment and only fills supported, editable filters', async () => {
  const reference = {};
  const review = await interpretCatalog({ query: 'red sweater in M', reference }, () =>
    classifyGarmentPhoto(reference, async (_image, labels) => {
      if (labels.includes('sweater')) return ranking('sweater', 'sweatshirt');
      if (labels.includes('yellow sweater')) return ranking('yellow sweater', 'beige sweater');
      if (labels.includes('knit sweater')) {
        assert.ok(!labels.includes('denim sweater'));
        return ranking('knit sweater', 'woven sweater');
      }
      return ranking('knitted sweater with visible loops or ribs', 'sweater with unclear fabric texture');
    }));
  assert.deepEqual(review.requirements, { size: 'M', color: 'red' });
  assert.deepEqual(review.photoFilters, { garment: 'sweater', color: 'yellow', appearance: 'knit fabric' });
  const defaults = editableFilters({ size: 'L', maxPriceMinor: 300000 });
  const filters = mergeSearchFilters(defaults, { color: '' }, new Set(['color']), review.requirements, review.photoFilters);
  assert.equal(Object.hasOwn(filters, 'garment'), false);
  assert.equal(filters.appearance, 'knit fabric');
  assert.equal(filters.color, '');
  assert.equal(filters.size, 'M');
  assert.equal(filters.budget, '3000');
  assert.equal(filters.fiber, '');
  assert.equal(mergeSearchFilters(defaults, {}, new Set(), { color: 'red' }, review.photoFilters).color, 'red');
  assert.equal(mergeSearchFilters(defaults, {}, new Set(), {}, review.photoFilters).color, 'yellow');
  assert.equal(mergeSearchFilters(defaults, {}, new Set(), review.requirements).appearance, '');
});

test('denim stays unfilled unless the garment texture corroborates it', async () => {
  const result = await classifyGarmentPhoto({}, async (_image, labels) => {
    if (labels.includes('jacket')) return ranking('jacket', 'coat');
    if (labels.includes('blue jacket')) return ranking('blue jacket', 'navy jacket');
    if (labels.includes('denim jacket')) return ranking('denim jacket', 'woven jacket');
    return ranking('unclear texture', 'denim');
  });
  assert.deepEqual(result.photoFilters, { garment: 'jacket', color: 'blue' });
});

test('wardrobe review recognizes shoes and leaves uncertain traits editable', async () => {
  const suggestions = await classifyWardrobePhoto({}, async (_image, labels) => {
    if (labels.includes('sneakers')) return ranking('sneakers', 'boots');
    if (labels.includes('black')) return ranking('black', 'grey');
    assert.ok(labels.includes('solid'));
    return ranking('solid', 'striped', 0.36, 0.34);
  });
  assert.deepEqual(suggestions, { category: 'sneakers', color: 'black', pattern: '', cut: '' });
  assert.deepEqual(await classifyWardrobePhoto({}, async () => ranking('bag', 'belt', 0.22, 0.20)), {});
});

test('Gemini wardrobe review sends the photo and accepts only supported traits for the identified item', async () => {
  const reference = { bytes: Buffer.from('example photo'), mimeType: 'image/jpeg' };
  const suggestions = await reviewWardrobePhotoWithGemini(reference, async ({ parts, responseJsonSchema }) => {
    assert.deepEqual(parts, [{ inlineData: { mimeType: 'image/jpeg', data: reference.bytes.toString('base64') } }]);
    assert.ok(responseJsonSchema.properties.category.enum.includes('sweater'));
    return { category: 'sweater', color: 'burgundy', cut: 'straight leg', pattern: 'unknown' };
  });
  assert.deepEqual(suggestions, { category: 'sweater', color: 'burgundy', cut: '', pattern: '' });
  assert.deepEqual(await reviewWardrobePhotoWithGemini(reference, async () => ({
    category: 'unknown', color: 'green', cut: 'unknown', pattern: 'solid'
  })), {});
  await assert.rejects(reviewWardrobePhotoWithGemini(reference, async () => ({})), /invalid wardrobe review/);
});

test('independently started loopback services share a secret and remote services require configuration', (t) => {
  const configured = process.env.WARDROBE_REVIEW_SECRET;
  delete process.env.WARDROBE_REVIEW_SECRET;
  t.after(() => {
    if (configured === undefined) delete process.env.WARDROBE_REVIEW_SECRET;
    else process.env.WARDROBE_REVIEW_SECRET = configured;
  });
  const root = mkdtempSync(join(tmpdir(), 'wherewear-review-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  assert.equal(wardrobeReviewSecret(root, false), undefined);
  const localSecret = wardrobeReviewSecret(root, true);
  assert.match(localSecret, /^[a-f\d]{64}$/u);
  assert.equal(wardrobeReviewSecret(root, true), localSecret);
  assert.equal(wardrobeReviewSecret(root, false), undefined);

  process.env.WARDROBE_REVIEW_SECRET = 'explicit-deployment-secret';
  assert.equal(wardrobeReviewSecret(root, true), 'explicit-deployment-secret');
  assert.equal(wardrobeReviewSecret(root, false), 'explicit-deployment-secret');
});
