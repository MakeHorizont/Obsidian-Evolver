
import { en } from '../locales/en';
import { ru } from '../locales/ru';
import { zh } from '../locales/zh';
import { es } from '../locales/es';
import { hi } from '../locales/hi';

export type LanguageCode = 'en' | 'ru' | 'zh' | 'es' | 'hi';

export const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
  { code: 'zh', label: '中文' },
  { code: 'es', label: 'Español' },
  { code: 'hi', label: 'हिन्दी' },
];

const dictionaries: Record<LanguageCode, typeof en> = {
  en, ru, zh, es, hi
};

export const getTranslation = (lang: LanguageCode) => {
  return dictionaries[lang] || dictionaries['en'];
};
