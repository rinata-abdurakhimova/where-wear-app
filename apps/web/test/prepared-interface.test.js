import assert from 'node:assert/strict';
import test from 'node:test';
import { readPreparedInterface } from '../../../packages/i18n/dictionaries/index.js';
import { interfaceLocales } from '../../../packages/i18n/locales.js';
import available from '../../../packages/i18n/dictionaries/available.json' with { type: 'json' };
import sources from '../../../packages/i18n/messages.json' with { type: 'json' };

test('prepared dictionaries cover the current catalog and preserve interpolation', async () => {
  assert.deepEqual(available, interfaceLocales.filter((locale) => locale !== 'en'));
  const tokens = (message) => [...message.matchAll(/\{\w+\}/g)].map(([token]) => token).sort();
  const headings = ['Your search', 'Search results', 'What are you looking for?', 'Finding a sweater online'];
  for (const locale of available) {
    const dictionary = await readPreparedInterface(locale);
    assert.deepEqual(Object.keys(dictionary).sort(), [...sources].sort());
    for (const source of sources) {
      assert.ok(dictionary[source].trim(), `${locale}: ${source}`);
      assert.deepEqual(tokens(dictionary[source]), tokens(source));
    }
    for (const source of headings) {
      assert.notEqual(dictionary[source].trim().toLowerCase(), source.toLowerCase(), `${locale}: ${source}`);
    }
  }
  assert.equal(await readPreparedInterface('en'), null);
  assert.equal(await readPreparedInterface('unsupported'), null);
});
