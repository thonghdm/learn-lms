export type Locale = 'vi' | 'zh-TW';

export const DEFAULT_LOCALE: Locale = 'vi';

export const SUPPORTED_LOCALES: { value: Locale; label: string; shortLabel: string; intlTag: string }[] = [
  { value: 'vi', label: 'Tiếng Việt', shortLabel: 'VI', intlTag: 'vi-VN' },
  { value: 'zh-TW', label: '繁體中文', shortLabel: '繁中', intlTag: 'zh-TW' },
];
