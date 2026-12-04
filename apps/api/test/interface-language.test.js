import test from 'node:test';
import assert from 'node:assert/strict';
import { createInterfaceTranslations, translateInterfaceBatch } from '../src/interface-language.js';

test('Gemini interface translations must keep placeholders and every source message', async () => {
  const source = ['Your search', 'Page {page}'];
  const translate = async ({ parts }) => {
    assert.deepEqual(JSON.parse(parts[0].text), source);
    return { translations: ['Votre recherche', 'Page {page}'] };
  };
  assert.deepEqual(await translateInterfaceBatch('fr', source, translate),
    { 'Your search': 'Votre recherche', 'Page {page}': 'Page {page}' });
  await assert.rejects(translateInterfaceBatch('fr', source, async () => ({ translations: ['A', 'B'] })),
    /Invalid translated interface message/);
});

test('requests for the same language share one dictionary and unsupported languages skip Gemini', async () => {
  let calls = 0;
  const load = createInterfaceTranslations(async (_locale, source) => {
    calls++;
    return Object.fromEntries(source.map((value) => [value, value]));
  });
  const pending = load('ja');
  assert.equal(load('ja'), pending);
  assert.equal(load('en'), null);
  assert.equal(load('xx'), null);
  assert.equal((await pending)['Your search'], 'Your search');
  const batches = calls;
  await load('ja');
  assert.equal(calls, batches);
});
