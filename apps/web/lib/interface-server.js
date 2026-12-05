import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import {
  createTranslator, firstBrowserLocale, interfaceLanguageCookie, interfacePreferenceCookie, languagePreferences, resolveInterface, siteLanguage,
} from '../../../packages/i18n/locales.js';
import messages from '../../../packages/i18n/messages.json';
import { readPreparedInterface } from '../../../packages/i18n/dictionaries/index.js';

export const interfaceVersion = createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 16);

export const getInterface = cache(async () => {
  const [requestHeaders, requestCookies] = await Promise.all([headers(), cookies()]);
  const browserLanguages = [
    requestCookies.get(interfaceLanguageCookie)?.value,
    ...languagePreferences(requestHeaders.get('accept-language') ?? ''),
  ];
  const browserLocale = firstBrowserLocale(browserLanguages);
  const preferredLanguage = siteLanguage(requestCookies.get(interfacePreferenceCookie)?.value);
  const requested = resolveInterface([preferredLanguage, ...browserLanguages]);
  const preferences = { browserLocale, preferredLanguage };
  if (requested.key !== 'en') {
    const prepared = await readPreparedInterface(requested.key);
    if (prepared) return { ...preferences, ...requested, messages: prepared, t: createTranslator(prepared) };
    try {
      const origin = process.env.WHERE_WEAR_API_ORIGIN ?? 'http://127.0.0.1:3000';
      const url = new URL(`/api/interface-language/${interfaceVersion}/${requested.key}?cached=1`, origin);
      const response = await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(2500) });
      if (response.status === 200) {
        const dictionary = await response.json();
        return { ...preferences, ...requested, messages: dictionary, t: createTranslator(dictionary) };
      }
    } catch {
      // The interface remains usable during a provider outage.
    }
  }
  const fallback = requested.key === 'en' ? requested : resolveInterface();
  return { ...preferences, ...fallback, messages: {}, t: createTranslator() };
});
