'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createTranslator, firstBrowserLocale, interfaceLanguageCookie, interfacePreferenceCookie, resolveInterface, siteLanguage,
} from '../../../packages/i18n/locales.js';
import preparedLocales from '../../../packages/i18n/dictionaries/available.json';
import { useAccount } from './account-provider';

const InterfaceContext = createContext({ locale: 'en', browserLocale: '', t: createTranslator() });

export function InterfaceProvider({ locale, messages, version, browserLocale: initialBrowserLocale, preferredLanguage, children }) {
  const router = useRouter();
  const account = useAccount();
  const preference = !account || account.error ? preferredLanguage : siteLanguage(account.profile?.language);
  const [browserLocale, setBrowserLocale] = useState(initialBrowserLocale);
  const value = useMemo(() => ({ locale, browserLocale, t: createTranslator(messages) }), [locale, browserLocale, messages]);
  useEffect(() => {
    let controller;
    let timer;

    function readBrowserLanguage() {
      controller?.abort();
      window.clearTimeout(timer);
      const browserLanguages = [navigator.language, ...(navigator.languages ?? [])];
      const browserTag = firstBrowserLocale(browserLanguages);
      setBrowserLocale(browserTag);
      const wanted = resolveInterface([preference, ...browserLanguages]);
      const secure = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${interfaceLanguageCookie}=${browserTag}; Path=/; SameSite=Lax${secure}`;
      document.cookie = `${interfacePreferenceCookie}=${preference}; Path=/; SameSite=Lax; Max-Age=${preference ? 31_536_000 : 0}${secure}`;
      if (wanted.locale === locale) return;
      if (wanted.key === 'en' || preparedLocales.includes(wanted.key)) {
        router.refresh();
        return;
      }

      controller = new AbortController();
      const { signal } = controller;
      const deadline = Date.now() + 180_000;
      const url = `/api/interface-language/${version}/${wanted.key}?prepare=1`;
      async function prepare() {
        try {
          const response = await fetch(url, { signal, cache: 'no-store' });
          if (response.status === 200) {
            if (!signal.aborted) router.refresh();
            return;
          }
          if (response.status === 404) return;
        } catch {
          if (signal.aborted) return;
        }
        if (!signal.aborted && Date.now() < deadline) timer = window.setTimeout(prepare, 3000);
      }
      void prepare();
    }

    readBrowserLanguage();
    window.addEventListener('languagechange', readBrowserLanguage);
    return () => {
      window.removeEventListener('languagechange', readBrowserLanguage);
      controller?.abort();
      window.clearTimeout(timer);
    };
  }, [locale, preference, router, version]);
  return <InterfaceContext.Provider value={value}>{children}</InterfaceContext.Provider>;
}

export function useInterface() {
  return useContext(InterfaceContext);
}
