import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../../../apps/api/fixtures/catalog.json' with { type: 'json' };
import { searchCatalog } from '../../../apps/api/src/search.js';
import { validateSearch } from '../../../apps/api/src/validation.js';
import { sampleReference } from '../fixtures/reference-1px.js';
import { interpretQuery } from '../src/index.js';

const demoQuery = 'Find a red, relaxed-fit sweater in M, 100% cotton, up to 2,500 UAH.';
const demoRequirements = {
  size: 'M',
  color: 'red',
  maxPriceMinor: 250000,
  fabric: { fiber: 'cotton', minPercent: 100 }
};
const reference = sampleReference();
const unavailable = { code: 'INTERPRETATION_UNAVAILABLE' };

test('the text demo preserves explicit requirements and uses fixture mode without options', async () => {
  const expected = { requirements: demoRequirements, preferences: ['relaxed fit'], warnings: [] };
  assert.deepEqual(await interpretQuery({ query: demoQuery }), expected);
  assert.deepEqual(await interpretQuery({ query: demoQuery }, { provider: 'fixture' }), expected);
});

test('a photo can add style preferences without changing explicit text requirements', async () => {
  const result = await interpretQuery({ query: demoQuery, reference });
  assert.deepEqual(result.requirements, demoRequirements);
  assert.ok(result.preferences.includes('relaxed fit'));
  assert.ok(result.preferences.includes('ribbed'));
  assert.deepEqual(result, await interpretQuery({ query: demoQuery, reference }));
});

test('photo-only interpretation puts visible color in preferences', async () => {
  const result = await interpretQuery({ reference });
  assert.deepEqual(result.requirements, {});
  assert.ok(result.preferences.includes('red'));
  assert.deepEqual(result, await interpretQuery({ query: '   ', reference }));
});

test('an input requires at least a nonblank query or a photo', async () => {
  await assert.rejects(interpretQuery({ query: '   ' }), TypeError);
});

const maxReferenceBytes = 5 * 1024 * 1024;
for (const [label, invalidReference] of [
  ['empty bytes', { ...reference, bytes: Buffer.alloc(0) }],
  ['unsupported MIME type', { ...reference, mimeType: 'image/gif' }],
  ['over 5 MiB', { ...reference, bytes: Buffer.alloc(maxReferenceBytes + 1) }]
]) {
  test(`a photo with ${label} is rejected before invoking the provider`, async (t) => {
    const provider = { interpret: t.mock.fn() };
    await assert.rejects(interpretQuery({ query: demoQuery, reference: invalidReference }, { provider }), TypeError);
    assert.equal(provider.interpret.mock.callCount(), 0);
  });
}

test('a reference at the 5 MiB limit reaches the adapter', async (t) => {
  const fullReference = { ...reference, bytes: Buffer.alloc(maxReferenceBytes) };
  const provider = { interpret: t.mock.fn(() => ({ requirements: {}, preferences: [], warnings: [] })) };
  await interpretQuery({ reference: fullReference }, { provider });
  assert.equal(provider.interpret.mock.callCount(), 1);
  assert.equal(provider.interpret.mock.calls[0].arguments[0].reference.bytes, fullReference.bytes);
});

const ambiguousQueries = [
  ['Find a sweater under 2500.', 'maxPriceMinor', /currency/i],
  ['Find a cotton sweater.', 'fabric', /percent/i],
  ['Find a red or burgundy sweater.', 'color', /color/i],
  ['Find a sweater up to 50 USD.', 'maxPriceMinor', /UAH|currency/i]
];

for (const [query, field, warning] of ambiguousQueries) {
  test(`ambiguous or unsupported input omits ${field}: ${query}`, async () => {
    const result = await interpretQuery({ query });
    assert.equal(Object.hasOwn(result.requirements, field), false);
    assert.ok(result.warnings.some((message) => warning.test(message)));
  });
}

test('a provider object receives the query and reference using the shared input shape', async () => {
  const expected = { requirements: demoRequirements, preferences: ['relaxed fit'], warnings: [] };
  const provider = {
    interpret(input) {
      assert.equal(this, provider);
      assert.deepEqual(input, { query: demoQuery, reference });
      return expected;
    }
  };
  assert.deepEqual(await interpretQuery({ query: demoQuery, reference }, { provider }), expected);
});

test('a provider cannot add a hard color to a mixed request that specifies only a size', async () => {
  const provider = { interpret: () => ({
    requirements: { size: 'M', color: 'red' }, preferences: ['ribbed'], warnings: []
  }) };
  const result = await interpretQuery({ query: 'Find a sweater in M.', reference }, { provider });
  assert.deepEqual(result.requirements, { size: 'M' });
  assert.deepEqual(result.preferences, ['ribbed']);
  assert.ok(result.warnings.some((warning) => /color.*text/i.test(warning)));
});

test('mixed requests omit unconfirmed size, color, budget and fiber even when some values occur in the text', async () => {
  const provider = { interpret: () => ({
    requirements: demoRequirements, preferences: [], warnings: []
  }) };
  const query = 'Find a sweater in XL, red or burgundy, 80% cotton, up to 3000 UAH. The photo looks red.';
  const result = await interpretQuery({ query, reference }, { provider });
  assert.deepEqual(result.requirements, {});
  assert.equal(result.warnings.length, 4);
});

test('mixed requests keep a selected size and ignore color mentioned only in a photo description', async () => {
  const provider = { interpret: () => ({
    requirements: { size: 'M', color: 'red' }, preferences: ['red'], warnings: []
  }) };
  const result = await interpretQuery({ query: 'Find a sweater in M. The reference is red.', reference }, { provider });
  assert.deepEqual(result.requirements, { size: 'M' });
  assert.deepEqual(result.preferences, ['red']);
});

test('mixed requests do not use an incidental color or number as a hard filter', async () => {
  const provider = { interpret: () => ({
    requirements: { size: '10', color: 'red' }, preferences: [], warnings: []
  }) };
  const query = 'Find a sweater I can order in 10 days. My room is red.';
  const result = await interpretQuery({ query, reference }, { provider });
  assert.deepEqual(result.requirements, {});
});

test('a mixed request confirms fabric and budget in the same clause', async () => {
  const requirements = { color: 'red', size: 'M', fabric: { fiber: 'cotton', minPercent: 80 }, maxPriceMinor: 250050 };
  const provider = { interpret: () => ({ requirements, preferences: [], warnings: [] }) };
  const query = 'Find a red M sweater with at least 80% cotton and up to UAH 2,500.50.';
  const result = await interpretQuery({ query, reference }, { provider });
  assert.deepEqual(result.requirements, requirements);
  assert.deepEqual(result.warnings, []);
});

test('localized provider terms normalize for catalog search and match the control query', async () => {
  const provider = { interpret: () => ({
    requirements: { ...demoRequirements, color: 'червоний', fabric: { fiber: 'бавовна', minPercent: 100 } },
    preferences: [], warnings: []
  }) };
  const query = 'Знайди червоний светр розміру M, 100% бавовна, до 2500 грн';
  const result = await interpretQuery({ query, reference }, { provider });
  assert.deepEqual(result.requirements, demoRequirements);
  assert.deepEqual(result.warnings, []);
  const searchRequest = validateSearch({
    country: 'UA', currency: 'UAH', storeIds: catalog.stores.map(({ id }) => id), ...result
  }, catalog.stores);
  assert.deepEqual(searchCatalog(catalog, searchRequest).results.map(({ variantId }) => variantId), ['demo-cotton-red-m']);
});

test('normalizes colloquial and catalog aliases and omits unmapped terms with warnings', async () => {
  const interpretTerms = (color, fiber) => interpretQuery({ query: demoQuery }, { provider: {
    interpret: () => ({
      requirements: { size: 'M', color, fabric: { fiber, minPercent: 100 } },
      preferences: ['ribbed'], warnings: ['Keep this warning.']
    })
  } });
  for (const [color, fiber, expectedColor, expectedFiber] of [
    ['рожевий', 'коттон', 'pink', 'cotton'], ['чорний', 'вовна', 'black', 'wool'],
    ['білий', 'льон', 'white', 'linen'], ['зелений', 'кашемір', 'green', 'cashmere'],
    ['синій', 'віскоза', 'blue', 'viscose'], ['бежевий', 'нейлон', 'beige', 'polyamide'],
    ['gray', 'organic cotton', 'grey', 'cotton']
  ]) {
    const result = await interpretTerms(color, fiber);
    assert.deepEqual(result.requirements, { size: 'M', color: expectedColor, fabric: { fiber: expectedFiber, minPercent: 100 } });
    assert.deepEqual(result.warnings, ['Keep this warning.']);
  }
  const unknown = await interpretTerms('невідомий', 'made up fiber');
  assert.deepEqual(unknown.requirements, { size: 'M' });
  assert.deepEqual(unknown.preferences, ['ribbed']);
  assert.equal(unknown.warnings[0], 'Keep this warning.');
  assert.ok(unknown.warnings.some((warning) => /color.*catalog/i.test(warning)));
  assert.ok(unknown.warnings.some((warning) => /fiber.*catalog/i.test(warning)));
});

test('zero and 100 are valid fiber percentage boundaries, and price may be zero', async () => {
  for (const minPercent of [0, 100]) {
    const result = {
      requirements: { maxPriceMinor: 0, fabric: { fiber: 'cotton', minPercent } },
      preferences: [],
      warnings: []
    };
    const provider = { interpret: () => result };
    const query = `Free sweater with at least ${minPercent}% cotton.`;
    assert.deepEqual(await interpretQuery({ query }, { provider }), result);
  }
});

const invalidRequirements = [
  ['uppercase color', { color: 'Red' }],
  ['uppercase fiber', { fabric: { fiber: 'Cotton', minPercent: 100 } }],
  ['fractional price', { maxPriceMinor: 250000.5 }],
  ['price as text', { maxPriceMinor: '250000' }],
  ['negative price', { maxPriceMinor: -1 }],
  ['fiber percentage below zero', { fabric: { fiber: 'cotton', minPercent: -1 } }],
  ['fiber percentage above 100', { fabric: { fiber: 'cotton', minPercent: 101 } }],
  ['fiber without a percentage', { fabric: { fiber: 'cotton' } }],
  ['null instead of an omitted color', { color: null }],
  ['destination selected by the model', { country: 'UA' }]
];

for (const [label, requirements] of invalidRequirements) {
  test(`rejects provider output with ${label}`, async () => {
    const provider = { interpret: () => ({ requirements, preferences: [], warnings: [] }) };
    await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
  });
}

test('rejects missing or malformed response fields and product facts outside the schema', async () => {
  const invalidResults = [
    null,
    [],
    { preferences: [], warnings: [] },
    { requirements: {}, preferences: [] },
    { requirements: {}, preferences: 'ribbed', warnings: [] },
    { requirements: {}, preferences: [], warnings: [1] },
    { requirements: {}, preferences: [], warnings: [], productUrl: 'https://example.com' }
  ];
  for (const result of invalidResults) {
    const provider = { interpret: () => result };
    await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
  }
});

test('rejects hard requirements inferred from a photo alone', async () => {
  const provider = {
    interpret: () => ({ requirements: { color: 'red' }, preferences: [], warnings: [] })
  };
  await assert.rejects(interpretQuery({ reference }, { provider }), unavailable);
});

test('provider failures reject instead of returning inferred criteria or a fixture', async () => {
  const provider = {
    async interpret() {
      throw new Error('Provider offline');
    }
  };
  await assert.rejects(interpretQuery({ query: demoQuery }, { provider }), unavailable);
});
