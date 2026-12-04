'use client';

import { createContext, useContext, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createTranslator } from '../../../packages/i18n/locales.js';

const InterfaceContext = createContext({ locale: 'en', t: createTranslator() });

export function InterfaceProvider({ locale, messages, children }) {
  const router = useRouter();
  const value = useMemo(() => ({ locale, t: createTranslator(messages) }), [locale, messages]);
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener('languagechange', refresh);
    return () => window.removeEventListener('languagechange', refresh);
  }, [router]);
  return <InterfaceContext.Provider value={value}>{children}</InterfaceContext.Provider>;
}

export function useInterface() {
  return useContext(InterfaceContext);
}
