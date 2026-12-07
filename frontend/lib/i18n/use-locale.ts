'use client';

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LOCALE, Locale, SUPPORTED_LOCALES } from './types';

const STORAGE_KEY = 'lets-learn-admin-locale';
const LOCALE_EVENT = 'lets-learn-locale-change';

function isValidLocale(value: string | null): value is Locale {
  return value === 'vi' || value === 'zh-TW';
}

export function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isValidLocale(stored)) {
        setLocaleState(stored);
      }
    } catch {
      // Ignore storage access restrictions
    }

    const onChange = (event: Event) => {
      const next = (event as CustomEvent<Locale>).detail;
      if (isValidLocale(next)) setLocaleState(next);
    };
    window.addEventListener(LOCALE_EVENT, onChange);
    return () => window.removeEventListener(LOCALE_EVENT, onChange);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access restrictions
    }
    window.dispatchEvent(new CustomEvent<Locale>(LOCALE_EVENT, { detail: next }));
  }, []);

  const intlTag =
    SUPPORTED_LOCALES.find(item => item.value === locale)?.intlTag ?? 'vi-VN';

  return { locale, setLocale, intlTag };
}
