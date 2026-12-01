import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchSnapshots } from '../src/search-snapshot.js';

test('identical searches share an in-flight request and keep the same cards until expiry', async () => {
  let time = 0;
  let calls = 0;
  const search = createSearchSnapshots(async () => ({
    publicSearchChecked: true, discovery: Array.from({ length: calls++ ? 2 : 10 }), unconfirmed: []
  }), { now: () => time, ttlMs: 100 });
  const request = { query: 'yellow sweater', country: 'UA', requirements: { size: 'M', color: 'yellow' } };
  const [first, second] = await Promise.all([search(request), search(request)]);
  assert.equal(first.discovery.length, 10);
  assert.equal(second.discovery.length, 10);
  assert.equal((await search({ ...request, requirements: { color: 'yellow', size: 'M' } })).discovery.length, 10);
  assert.equal(calls, 1);
  time = 101;
  assert.equal((await search(request)).discovery.length, 2);
  await search({ ...request, country: 'PL' });
  assert.equal(calls, 3);
});

test('outages do not cache an unsuccessful search', async () => {
  let calls = 0;
  const search = createSearchSnapshots(async () => ({
    publicSearchChecked: Boolean(calls++), discovery: [], unconfirmed: []
  }));
  const request = { query: 'sweater' };
  assert.equal((await search(request)).publicSearchChecked, false);
  assert.equal((await search(request)).publicSearchChecked, true);
  assert.equal((await search(request)).publicSearchChecked, true);
  assert.equal(calls, 2);
});
