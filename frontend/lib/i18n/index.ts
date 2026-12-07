import { en } from './locales/en';
import { vi } from './locales/vi';
import { zhTW } from './locales/zh-TW';
import { Locale, Messages } from './types';

export const dictionaries: Record<Locale, Messages> = {
  vi,
  'zh-TW': zhTW,
  en,
};

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale] ?? dictionaries.vi;
}

export * from './types';
