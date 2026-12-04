import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCardEvidence } from '../lib/card-evidence.js';

test('card updates preserve existing delivery evidence and label photographic color separately', () => {
  const delivery = { scope: 'product', status: 'confirmed', sourceUrl: 'https://store.com/p/1' };
  const listing = {
    id: 'card', delivery, deliveryCountry: 'PL', colors: [], sizes: [],
    unconfirmedFields: ['stock', 'color', 'size', 'delivery', 'fabric']
  };
  const check = {
    done: true,
    evidence: new Map([['card', { scope: 'retailer', status: 'confirmed' }]]),
    facts: new Map([['card', { sizes: ['38'], photoColor: 'black', inStock: false }]])
  };
  const card = applyCardEvidence(listing, 'PL', check);
  assert.equal(card.delivery, delivery);
  assert.equal(card.inStock, false);
  assert.deepEqual(card.sizes, ['38']);
  assert.deepEqual(card.colors, []);
  assert.equal(card.photoColor, 'black');
  assert.deepEqual(card.unconfirmedFields, ['fabric']);
  assert.equal(applyCardEvidence(listing, 'PL', { done: true }).delivery, delivery);
});

test('an explicit product-level restriction overrides store-wide delivery', () => {
  const listing = { id: 1, delivery: { scope: 'retailer', status: 'confirmed' }, deliveryCountry: 'PL' };
  const restriction = { scope: 'product', status: 'unavailable', sourceUrl: 'https://store.com/p/1' };
  const card = applyCardEvidence(listing, 'PL', { done: true, evidence: new Map([[1, restriction]]) });
  assert.equal(card.delivery, restriction);
  assert.equal(card.deliveryCountry, null);
});

test('an unknown product delivery status does not hide published store delivery', () => {
  const listing = { id: 1, delivery: { scope: 'product', status: 'unknown' } };
  const policy = { scope: 'retailer', status: 'confirmed', sourceUrl: 'https://store.com/delivery' };
  const card = applyCardEvidence(listing, 'PL', { done: true, evidence: new Map([[1, policy]]) });
  assert.equal(card.delivery, policy);
  assert.equal(card.deliveryCountry, 'PL');
});
