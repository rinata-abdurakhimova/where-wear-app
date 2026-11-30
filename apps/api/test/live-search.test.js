import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateListing } from '../src/live-search.js';
import { searchFeatures } from '../src/listing-features.js';

const requirements = {
  size: 'M', color: 'blue', maxPriceMinor: 300000,
  fabric: { fiber: 'cotton', minPercent: 100 }, features: ['sparkle'],
};
const listing = {
  title: 'Джинси з паєтками', colors: ['сині'], sizes: ['m'], material: 'Бавовна 100%',
  price: { currency: 'UAH', amount: 2999, startingAt: false },
};

test('the Ukrainian request preserves sparkle, including when review was skipped', () => {
  assert.deepEqual(searchFeatures('джинси з блискітками'), ['sparkle']);
  assert.deepEqual(searchFeatures('джинси без блискіток'), []);
  assert.deepEqual(searchFeatures('джинси зі стразами', ['rhinestones']), ['rhinestones']);
});

test('a listing must document both the required color and decoration', () => {
  assert.deepEqual(evaluateListing(listing, requirements, 'UAH'), { filterStatus: 'supported', features: ['sparkle'] });
  assert.equal(evaluateListing({ ...listing, colors: ['коричневий'] }, requirements, 'UAH').filterStatus, 'conflict');
  assert.equal(evaluateListing({ ...listing, colors: [] }, requirements, 'UAH').filterStatus, 'unconfirmed');
  assert.equal(evaluateListing({ ...listing, title: 'Джинси barrel leg' }, requirements, 'UAH').filterStatus, 'unconfirmed');
});

test('unknown composition and a starting price cannot confirm strict filters', () => {
  assert.equal(evaluateListing({ ...listing, material: 'denim' }, requirements, 'UAH').filterStatus, 'unconfirmed');
  assert.equal(evaluateListing({ ...listing, price: { ...listing.price, startingAt: true } }, requirements, 'UAH').filterStatus, 'unconfirmed');
});
