'use client';

import { createContext, useContext, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createTranslator, interfaceLanguageCookie, resolveBrowserInterface } from '../../../packages/i18n/locales.js';
import preparedLocales from '../../../packages/i18n/dictionaries/available.json';

const InterfaceContext = createContext({ locale: 'en', t: createTranslator() });

export function InterfaceProvider({ locale, messages, version, children }) {
  const router = useRouter();
  const value = useMemo(() => ({ locale, t: createTranslator(messages) }), [locale, messages]);
  useEffect(() => {
    let controller;
    let timer;

    function readBrowserLanguage() {
      controller?.abort();
      window.clearTimeout(timer);
      const wanted = resolveBrowserInterface(navigator);
      const secure = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${interfaceLanguageCookie}=${wanted.locale}; Path=/; SameSite=Lax${secure}`;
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
  }, [locale, router, version]);
  return <InterfaceContext.Provider value={value}>{children}</InterfaceContext.Provider>;
}

export function useInterface() {
  return useContext(InterfaceContext);
}
