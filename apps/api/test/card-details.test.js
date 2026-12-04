import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { cardListingColor, cardTitleSize, createPhotoColorReader, describeCard, readIndexedCardFacts } from '../src/card-details.js';
import { createDeliveryJobs } from '../src/delivery-jobs.js';
import { darkPantsColor } from '../src/photo-color.js';

test('card details retain explicitly published colors and sizes without interpreting model numbers as sizes', () => {
  assert.equal(cardListingColor('Le Privé Jeans Noir czarne jeansy damskie'), 'black');
  assert.equal(cardListingColor('Jeansy damskie czarny / niebieski'), undefined);
  assert.equal(cardTitleSize('Karve jeans czarne spodnie damskie XS/34'), 'XS/34');
  assert.equal(cardTitleSize("Prettylittlething Women's Us 6 Black 5 Pocket Skinny Jeans"), 'US 6');
  assert.equal(cardTitleSize('Express Skinny High Rise Jeans Women 8 Long Black'), '8 LONG');
  assert.equal(cardTitleSize('Calvin Klein Jeansy Signature 90s'), undefined);
  assert.equal(cardTitleSize('ONLY Czarny denim Rozmiar: Lx34'), 'LX34');
  assert.equal(cardTitleSize('ONLY Czarny denim Rozmiar 32/33'), '32/33');
  assert.equal(cardTitleSize('Bootcut High Waist Jeans 1359081002'), undefined);
  const card = describeCard({ title: 'Czarne jeansy damskie rozmiar 40', colors: [], sizes: [] });
  assert.deepEqual(card.sizes, ['40']);
  assert.deepEqual(card.colors, ['black']);
  assert.equal(card.audience, 'women');
  assert.equal(card.sizeEvidence, 'title');
  assert.equal(card.inStock, undefined);
  assert.equal(describeCard({ title: 'Dr. Denim Jeansy Dixy czarny', googleShopping: true, material: 'denim' }).material, '');
});

test('unambiguous black trousers can be identified locally without confusing dark blue or a dark backdrop', () => {
  const photo = (garment, backdrop) => {
    const width = 32, height = 48;
    const pixels = Array.from({ length: width * height }, (_, index) => {
      const x = index % width;
      return (x >= 8 && x <= 13) || (x >= 18 && x <= 23) ? garment : backdrop;
    });
    return { width, height, data: Uint8Array.from(pixels.flat()) };
  };
  assert.equal(darkPantsColor(photo([32, 31, 34], [235, 233, 231])), 'black');
  assert.equal(darkPantsColor(photo([32, 40, 65], [235, 233, 231])), undefined);
  assert.equal(darkPantsColor(photo([32, 31, 34], [49, 49, 49])), undefined);
});

test('indexed product facts require literal sizes and a real offer availability label', async () => {
  const url = new URL('https://www2.hm.com/pl_pl/productpage.1359081002.html');
  const result = await readIndexedCardFacts({ title: 'Bootcut jeans' }, url, AbortSignal.timeout(1000), async (request) => {
    assert.equal(request.url, url.href);
    return { sizes: ['34', '36', '99'], sizesQuote: 'Wybierz rozmiar: 34, 36, 38', stockQuote: 'Sprawdź dostępność',
      colorQuote: 'Kolor: Czarny' };
  });
  assert.deepEqual(result.sizes, ['34', '36']);
  assert.deepEqual(result.colors, ['black']);
  assert.equal(result.inStock, undefined);
  const model = await readIndexedCardFacts({}, url, AbortSignal.timeout(1000), async () => ({
    sizes: ['38'], sizesQuote: 'Modelka nosi rozmiar 38', stockQuote: '', colorQuote: ''
  }));
  assert.equal(model, null);
});

test('photo checking can return only real image indexes and recognized colors', async () => {
  const reader = createPhotoColorReader({
    readPhoto: async (url) => url && { inlineData: { mimeType: 'image/jpeg', data: 'eA==' } },
    generate: async ({ parts }) => {
      assert.equal(parts.length, 2);
      return { items: [{ index: 0, color: 'black' }, { index: 1, color: 'white' }, { index: 0, color: 'not-a-color' }] };
    }
  });
  assert.deepEqual(await reader([{ imageUrl: 'https://images.shop.com/1' }, {}], AbortSignal.timeout(1000)), [
    { index: 0, color: 'black' }
  ]);
});

test('popular policies reach every matching card before unrelated work finishes', async () => {
  const cards = [...Array.from({ length: 9 }, (_, index) => ({
    id: 'slow' + index, title: 'Jeans', imageUrl: null
  })), ...[1, 2].map((index) => ({
    id: 'hm' + index, title: 'Jeans', imageUrl: 'https://images.shop.com/' + index
  }))];
  const proof = { scope: 'retailer', status: 'confirmed', sourceUrl: 'https://www2.hm.com/pl_pl/customer-service/shippinganddelivery.modal.html' };
  let release, checks = 0;
  const slow = new Promise((resolve) => { release = resolve; });
  const jobs = createDeliveryJobs({
    forSearch: () => Object.assign(() => null, {
      policyTarget: (card) => ({ key: card.id.startsWith('hm') ? 'hm' : card.id, known: card.id.startsWith('hm'), store: {} }),
      checkPolicy: async (target) => {
        if (target.key !== 'hm') return slow;
        checks++;
        return proof;
      },
      checkProduct: async (card, report) => {
        if (card.id.startsWith('slow')) return slow;
        report({ sizes: ['38'] });
        return null;
      }
    }),
    readPhotoColors: async () => [{ index: 0, color: 'black' }]
  });

  try {
    const result = jobs.start({ mode: 'live', country: 'PL', discovery: cards });
    assert.deepEqual(result.discovery, cards);
    let update;
    for (let attempt = 0; attempt < 30; attempt++) {
      update = jobs.read(result.deliveryCheckId);
      if (update.updates.length === 2 && update.facts?.length) break;
      await delay(10);
    }
    assert.equal(update.done, false);
    assert.deepEqual(update.updates, [['hm1', proof], ['hm2', proof]]);
    assert.equal(update.facts?.[0]?.[1].photoColor, 'black');
    assert.equal(checks, 1);
  } finally {
    release(null);
  }
});
