import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeColor,
  normalizeDeliveryRule,
  normalizeStock,
  parseComposition,
  parsePriceMinor
} from '../src/normalize.js';

const evidence = {
  sourceUrl: 'https://store.example/shipping',
  checkedAt: '2026-11-28T09:00:00Z',
  note: 'Ships to Ukraine.'
};

describe('parsePriceMinor', () => {
  it('reads Ukrainian and English UAH labels as minor units', () => {
    assert.equal(parsePriceMinor('2 199 грн'), 219900);
    assert.equal(parsePriceMinor('2 199,50 грн'), 219950);
    assert.equal(parsePriceMinor('2 350 UAH'), 235000);
    assert.equal(parsePriceMinor('2500 ₴'), 250000);
  });

  it('rejects other currencies and malformed labels', () => {
    assert.equal(parsePriceMinor('59 EUR'), null);
    assert.equal(parsePriceMinor('price on request'), null);
    assert.equal(parsePriceMinor(null), null);
  });
});

describe('parseComposition', () => {
  it('parses exact fiber percentages in Ukrainian and English', () => {
    assert.deepEqual(parseComposition('Основна тканина: 100% бавовна'), [{ fiber: 'cotton', percent: 100 }]);
    assert.deepEqual(parseComposition('80% бавовна, 20% вовна'), [
      { fiber: 'cotton', percent: 80 },
      { fiber: 'wool', percent: 20 }
    ]);
    assert.deepEqual(parseComposition('Outer: 100% organic cotton'), [{ fiber: 'cotton', percent: 100 }]);
  });

  it('returns null for incomplete or ambiguous labels', () => {
    assert.equal(parseComposition('Бавовна з додаванням інших волокон'), null);
    assert.equal(parseComposition('70% cotton'), null);
    assert.equal(parseComposition('50% cotton, 50% mystery fiber'), null);
    assert.equal(parseComposition(''), null);
  });

  it('distinguishes Ukrainian decimal commas from fiber separators', () => {
    assert.deepEqual(parseComposition('Основна тканина: 97,5% бавовна,2,5% еластан'), [
      { fiber: 'cotton', percent: 97.5 },
      { fiber: 'elastane', percent: 2.5 }
    ]);
  });
});

describe('term normalization', () => {
  it('maps colors to lowercase English and rejects unmapped terms', () => {
    assert.equal(normalizeColor('Червоний'), 'red');
    assert.equal(normalizeColor('Navy'), 'navy');
    assert.throws(() => normalizeColor('фуксія'), /No color mapping/);
  });

  it('keeps unknown stock explicit', () => {
    assert.equal(normalizeStock('В наявності'), true);
    assert.equal(normalizeStock('Немає в наявності'), false);
    assert.equal(normalizeStock(null), null);
    assert.equal(normalizeStock('Очікується'), null);
  });
});

describe('normalizeDeliveryRule', () => {
  it('returns undefined when a level has no record', () => {
    assert.equal(normalizeDeliveryRule([]), undefined);
    assert.equal(normalizeDeliveryRule(undefined), undefined);
  });

  it('keeps confirmed and unavailable rules with evidence', () => {
    assert.deepEqual(normalizeDeliveryRule([{ status: 'confirmed', ...evidence }]), {
      status: 'confirmed', scope: 'country', evidence
    });
    assert.equal(normalizeDeliveryRule([{ status: 'unavailable', ...evidence }]).status, 'unavailable');
  });

  it('resolves confirmation without evidence to unknown', () => {
    assert.deepEqual(normalizeDeliveryRule([{ status: 'confirmed', sourceUrl: evidence.sourceUrl }]), {
      status: 'unknown', scope: 'country', evidence: null
    });
  });

  it('resolves restricted coverage to unknown and keeps the restriction', () => {
    const rule = normalizeDeliveryRule([{ status: 'confirmed', restriction: 'Kyiv only.', ...evidence }]);
    assert.equal(rule.status, 'unknown');
    assert.equal(rule.scope, 'restricted');
    assert.deepEqual(rule.restrictions, ['Kyiv only.']);
  });

  it('resolves conflicting records to unknown', () => {
    const rule = normalizeDeliveryRule([
      { status: 'confirmed', ...evidence },
      { status: 'unavailable', ...evidence, sourceUrl: 'https://store.example/product' }
    ]);
    assert.equal(rule.status, 'unknown');
    assert.equal(rule.conflict, true);
    assert.match(rule.evidence.note, /conflict/);
  });
});
