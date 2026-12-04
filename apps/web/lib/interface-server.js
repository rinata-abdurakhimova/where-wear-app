import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { cache } from 'react';
import { createTranslator, languagePreferences, resolveInterface } from '../../../packages/i18n/locales.js';
import messages from '../../../packages/i18n/messages.json';

const version = createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 16);

export const getInterface = cache(async () => {
  const requested = resolveInterface(languagePreferences((await headers()).get('accept-language') ?? ''));
  if (requested.key !== 'en') {
    try {
      const origin = process.env.WHERE_WEAR_API_ORIGIN ?? 'http://127.0.0.1:3000';
      const url = new URL(`/api/interface-language/${version}/${requested.key}`, origin);
      const response = await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(45_000) });
      if (response.ok) {
        const dictionary = await response.json();
        return { ...requested, messages: dictionary, t: createTranslator(dictionary) };
      }
    } catch {
      // The interface remains usable during a provider outage.
    }
  }
  const fallback = requested.key === 'en' ? requested : resolveInterface();
  return { ...fallback, messages: {}, t: createTranslator() };
});
