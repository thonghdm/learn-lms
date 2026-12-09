"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getMessages } from "./index";
import { DEFAULT_LOCALE, Locale, SUPPORTED_LOCALES } from "./types";

const STORAGE_KEY = "lets-learn-admin-locale";
const LOCALE_EVENT = "lets-learn-locale-change";

function isValidLocale(value: string | null): value is Locale {
  return value === "vi" || value === "zh-TW" || value === "en";
}

function getClientSnapshot(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isValidLocale(stored) ? stored : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

function getServerSnapshot(): Locale {
  return DEFAULT_LOCALE;
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(LOCALE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(LOCALE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useLocale() {
  const locale = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  const setLocale = useCallback((next: Locale) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access restrictions
    }
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }, []);

  const intlTag =
    SUPPORTED_LOCALES.find((item) => item.value === locale)?.intlTag ?? "vi-VN";

  return { locale, setLocale, intlTag, t: getMessages(locale) };
}
