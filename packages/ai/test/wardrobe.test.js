import assert from 'node:assert/strict';
import test from 'node:test';
import { liveCatalogCards, measurementFields, personalizeResults, wardrobeSearchColor } from '../src/wardrobe.js';

test('wardrobe ranking changes order within live groups and preserves listing evidence', () => {
  const skinny = { title: 'Skinny jeans', id: 'skinny', colors: ['black'], price: { amount: 1200 }, filterStatus: 'supported' };
  const straight = { title: 'Джинси прямого крою', id: 'straight', colors: ['blue'], filterStatus: 'supported' };
  const wide = { title: 'Wide-leg jeans', id: 'wide', colors: ['blue'], delivery: { status: 'confirmed' } };
  const possible = { title: 'Wide-leg jeans', id: 'possible', unconfirmedFields: ['size'] };
  const similar = { title: 'Wide-leg jeans', id: 'alternative', similarReason: 'Different material' };
  const baseline = { mode: 'live', discovery: [skinny, straight, wide], unconfirmed: [possible], similar: [similar], listingsChecked: 5 };
  const ordered = personalizeResults(baseline, { styles: ['wide-leg'], colors: ['Сині'] }, [
    { category: 'jeans', cut: 'straight leg', color: 'blue', size_on_label: 'XL', measurements: { inseam: 85 } },
  ]);
  assert.deepEqual(ordered, { ...baseline, discovery: [
    { ...wide, wardrobeColorMatch: true }, { ...straight, wardrobeColorMatch: true }, skinny
  ] });
  assert.deepEqual(baseline.discovery, [skinny, straight, wide]);
  assert.equal(ordered.discovery[0].delivery, wide.delivery);
});

test('black jeans in the wardrobe put a possible black pair above confirmed blue pairs', () => {
  const wardrobe = [{ category: 'jeans', color: 'black', cut: 'wide leg', pattern: 'solid' }];
  const blue = { title: 'Сині широкі однотонні джинси', colors: ['blue'] };
  const black = { title: 'Чорні джинси', unconfirmedFields: ['stock'] };
  const alternative = { title: 'Чорні джинси зі стразами', similarReason: 'Different size' };
  const response = { mode: 'live', discovery: [blue], unconfirmed: [black], similar: [alternative] };
  const ranked = personalizeResults(response, { colors: ['blue'] }, wardrobe);
  assert.deepEqual(liveCatalogCards(ranked), [
    { listing: { ...black, wardrobeColorMatch: true }, match: 'possible' },
    { listing: blue, match: 'confirmed' },
    { listing: alternative, match: 'similar' },
  ]);
  assert.deepEqual(liveCatalogCards(response, 1), [{ listing: blue, match: 'confirmed' }]);
  assert.equal(wardrobeSearchColor('джинси', undefined, wardrobe), 'black');
  assert.equal(wardrobeSearchColor('джинси', undefined, [...wardrobe, { category: 'jeans', color: 'navy' }]), undefined);
});

test('complementary pieces break ties and unknown traits retain the original order', () => {
  const vivid = { title: 'Red jeans', color: 'red' };
  const unknown = { title: 'Jeans' };
  const neutral = { title: 'Black jeans', color: 'black' };
  const result = { results: [vivid, unknown, neutral] };
  assert.deepEqual(personalizeResults(result, null, []).results, result.results);
  assert.deepEqual(personalizeResults(result, null, [{ category: 'shirt', color: 'purple' }]).results, [neutral, vivid, unknown]);
});

test('measurements are specific to the wardrobe category', () => {
  assert.deepEqual(measurementFields('sneakers'), ['insoleLength', 'insoleWidth']);
  assert.deepEqual(measurementFields('bag'), ['width', 'height', 'depth']);
  assert.ok(measurementFields('jeans').includes('inseam'));
  assert.ok(!measurementFields('skirt').includes('inseam'));
  assert.deepEqual(measurementFields(''), []);
});
