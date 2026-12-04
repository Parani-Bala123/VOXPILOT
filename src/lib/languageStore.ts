import { createContext, useContext } from 'react';
import { UI_COPY } from './i18n';
import type { AppLanguage } from './i18n';

export interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  speechLang: string;
  copy: (typeof UI_COPY)['en'];
}

export const LanguageContext = createContext<LanguageContextValue | null>(null);

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'en',
      setLanguage: () => {},
      speechLang: 'en-IN',
      copy: UI_COPY.en,
    };
  }
  return ctx;
}
