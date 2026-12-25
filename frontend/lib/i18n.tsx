'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import en from '@/messages/en.json';
import ar from '@/messages/ar.json';

export type Locale = 'en' | 'ar';
const catalogs: Record<Locale, unknown> = { en, ar };

type I18n = { locale: Locale; setLocale: (l: Locale) => void; t: (key: string, vars?: Record<string, string | number>) => string };
const Ctx = createContext<I18n>({ locale: 'en', setLocale: () => undefined, t: (k) => k });

function lookup(catalog: unknown, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en');
  useEffect(() => {
    const saved = localStorage.getItem('iron-locale');
    if (saved === 'ar' || saved === 'en') setLocaleState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    localStorage.setItem('iron-locale', l);
  }, []);
  const t = useCallback((key: string, vars?: Record<string, string | number>) => {
    let text = lookup(catalogs[locale], key) ?? lookup(catalogs.en, key) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, String(v));
    return text;
  }, [locale]);
  return <Ctx.Provider value={{ locale, setLocale, t }}>{children}</Ctx.Provider>;
}

export function useLocale() { return useContext(Ctx); }

export function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  return (
    <button type="button" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
      aria-label={locale === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-sm font-bold hover:bg-surface">
      {locale === 'ar' ? 'EN' : 'عربي'}
    </button>
  );
}
