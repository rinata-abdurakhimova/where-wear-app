import assert from 'node:assert/strict';
import test from 'node:test';
import { countries, countryCode, countryName, nearbyUrl } from '../lib/account-fields.js';

test('all destination suggestions resolve back to their saved country codes', () => {
  assert.equal(countries.length, 249);
  for (const [code, name] of countries) assert.equal(countryCode(name), code, name);
  assert.equal(countryName('UA'), 'Ukraine');
  assert.equal(countryCode('  cAnAdA  '), 'CA');
  assert.equal(countryCode('jp'), 'JP');
  assert.equal(countryCode('Cote d’Ivoire'), 'CI');
  assert.equal(countryCode('U.K.'), 'GB');
  assert.equal(countryCode('ZZ'), undefined);
  assert.equal(countryCode('France or Canada'), undefined);
  assert.equal(new URL(nearbyUrl('Montréal', 'CA')).searchParams.get('query'), 'clothing stores near Montréal, Canada');
});
