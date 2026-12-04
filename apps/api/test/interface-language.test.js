import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { createInterfaceTranslations, interfaceVersion, translateInterfaceBatch } from '../src/interface-language.js';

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
  assert.equal(load.cached('ja'), undefined);
  assert.equal(load('en'), null);
  assert.equal(load('xx'), null);
  const dictionary = await pending;
  assert.equal(dictionary['Your search'], 'Your search');
  assert.equal(load.cached('ja'), dictionary);
  const batches = calls;
  await load('ja');
  assert.equal(calls, batches);
});

test('a malformed Gemini batch is split without discarding a requested language', async () => {
  let split = false;
  const load = createInterfaceTranslations((locale, batch) => translateInterfaceBatch(locale, batch, async () => {
    if (batch.length > 100 && batch.includes('Your search')) {
      split = true;
      return { translations: [] };
    }
    return { translations: batch.map((message) => message === 'Your search' ? 'Ваш пошук' : message) };
  }));
  assert.equal((await load('uk'))['Your search'], 'Ваш пошук');
  assert.equal(split, true);
});

test('temporarily unavailable translations retry without restarting the other batches', async () => {
  const attempts = new Map();
  const load = createInterfaceTranslations(async (_locale, batch) => {
    const attempt = (attempts.get(batch[0]) ?? 0) + 1;
    attempts.set(batch[0], attempt);
    if (batch.includes('Your search') && attempt === 1) throw Object.assign(new Error('Unavailable'), { status: 503 });
    return Object.fromEntries(batch.map((message) => [message, message === 'Your search' ? 'Ваш пошук' : message]));
  });
  assert.equal((await load('uk'))['Your search'], 'Ваш пошук');
  assert.equal([...attempts.values()].filter((count) => count > 1).length, 1);
});

test('browser language preparation returns immediately and serves the same cached dictionary on refresh', async (context) => {
  let complete;
  const ready = new Promise((resolve) => { complete = resolve; });
  const load = createInterfaceTranslations(async (_locale, batch) => {
    await ready;
    return Object.fromEntries(batch.map((message) => [message, message === 'Your search' ? 'Ваш пошук' : message]));
  });
  const server = createApp({ loadInterface: load }).listen(0, '127.0.0.1');
  context.after(() => { complete(); server.close(); });
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/interface-language/${interfaceVersion}/uk`;
  assert.equal((await fetch(url + '?cached=1')).status, 204);
  assert.equal((await fetch(url + '?prepare=1')).status, 202);
  assert.equal((await fetch(url + '?cached=1')).status, 204);
  complete();
  await load('uk');
  assert.equal((await fetch(url + '?prepare=1')).status, 200);
  const response = await fetch(url + '?cached=1');
  assert.equal(response.status, 200);
  assert.equal((await response.json())['Your search'], 'Ваш пошук');
});
