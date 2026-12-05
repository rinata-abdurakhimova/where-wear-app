import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslator, firstBrowserLocale, interfaceLocales, languagePreferences, resolveBrowserInterface, resolveInterface, siteLanguage } from '../../../packages/i18n/locales.js';
import { accountCurrency, countryCode, countryName, profileBudget } from '../lib/account-fields.js';
import { formatDate, formatPrice } from '../lib/format.js';

test('browser priority, aliases, regional variants and right-to-left scripts', () => {
  assert.equal(new Set(interfaceLocales).size, interfaceLocales.length);
  for (const key of interfaceLocales) assert.equal(resolveInterface([key]).key, key);
  assert.deepEqual(resolveInterface(languagePreferences('en;q=0.7, ar-EG;q=0.9, xx;q=1')),
    { key: 'ar', locale: 'ar-EG', dir: 'rtl' });
  assert.equal(resolveInterface(['zh-Hant-HK']).key, 'zh-HK');
  assert.equal(resolveInterface(['zh-Hans-SG']).key, 'zh-Hans');
  assert.equal(resolveInterface(['es-MX']).key, 'es-419');
  assert.equal(resolveInterface(['iw-IL']).key, 'he');
  assert.equal(resolveInterface(['sr-Latn-RS']).key, 'sr-Latn');
  assert.equal(resolveInterface(languagePreferences('xx, pl;q=0, *;q=0.5')).key, 'en');
});

test('the browser interface language takes priority over its list of content languages', () => {
  assert.deepEqual(resolveBrowserInterface({ language: 'uk-UA', languages: ['en-US', 'uk-UA'] }),
    { key: 'uk', locale: 'uk-UA', dir: 'ltr' });
  assert.equal(resolveBrowserInterface({ language: 'und', languages: ['pl-PL', 'en-US'] }).key, 'pl');
  assert.equal(resolveBrowserInterface({ language: 'ar-EG' }).dir, 'rtl');
});

test('account language and currency override independent browser preferences', () => {
  const browser = ['fr-CA', 'en-US'];
  assert.equal(firstBrowserLocale(browser), 'fr-CA');
  assert.equal(resolveInterface([siteLanguage('uk'), ...browser]).key, 'uk');
  assert.equal(resolveInterface([siteLanguage('invalid'), ...browser]).key, 'fr-CA');
  assert.equal(accountCurrency({ language: 'uk', currency: '' }, firstBrowserLocale(browser)), 'CAD');
  assert.equal(accountCurrency({ language: 'uk', currency: 'JPY' }, firstBrowserLocale(browser)), 'JPY');
  assert.equal(accountCurrency({ country: 'PL' }, 'en'), 'PLN');
  assert.equal(accountCurrency(undefined, 'en'), 'USD');
  assert.equal(accountCurrency(undefined, 'es-419', 'MX'), 'MXN');
  assert.equal(accountCurrency(undefined, 'uk-UA'), 'UAH');
  assert.equal(accountCurrency(undefined, 'bg-BG'), 'EUR');
});

test('the saved search budget keeps its saved currency for automatic and legacy profiles', () => {
  assert.equal(profileBudget({ currency: 'UAH', budget: '1000' }, 'UAH'), '1000');
  assert.equal(profileBudget({ currency: '', budget: '90', budgetCurrency: 'CAD' }, 'CAD'), '90');
  assert.equal(profileBudget({ currency: '', budget: '90', budgetCurrency: 'CAD' }, 'USD'), '');
});

test('localized copy reorders placeholders and preserves spacing and canonical country codes', () => {
  const t = createTranslator({ 'From ': 'À partir de', 'Page {page} of {total}': 'Sur {total}, page {page}' });
  assert.equal(t('From '), 'À partir de ');
  assert.equal(t('Page {page} of {total}', { page: 2, total: 4 }), 'Sur 4, page 2');
  assert.equal(t('fallback'), 'fallback');
  assert.equal(countryCode(countryName('UA', 'fr'), 'fr'), 'UA');
  assert.equal(countryCode('Ukraine', 'ja'), 'UA');
  assert.match(formatDate('2026-12-04', 'de'), /Dez/);
  assert.equal(formatPrice(123456, 'EUR', 'de'), '1.234,56 EUR');
});
