import assert from 'node:assert/strict';
import test from 'node:test';
import { readPreparedInterface } from '../../../packages/i18n/dictionaries/index.js';
import available from '../../../packages/i18n/dictionaries/available.json' with { type: 'json' };
import sources from '../../../packages/i18n/messages.json' with { type: 'json' };

test('prepared dictionaries cover the current catalog and preserve interpolation', async () => {
  assert.ok(available.includes('uk'));
  const tokens = (message) => [...message.matchAll(/\{\w+\}/g)].map(([token]) => token).sort();
  for (const locale of available) {
    const dictionary = await readPreparedInterface(locale);
    assert.deepEqual(Object.keys(dictionary).sort(), [...sources].sort());
    for (const source of sources) {
      assert.ok(dictionary[source].trim(), `${locale}: ${source}`);
      assert.deepEqual(tokens(dictionary[source]), tokens(source));
    }
  }
  assert.equal(await readPreparedInterface('en'), null);
  assert.equal(await readPreparedInterface('unsupported'), null);
});
