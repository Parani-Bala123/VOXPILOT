import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { speechLocaleForLanguage, UI_COPY } from './i18n';
import type { AppLanguage } from './i18n';
import { LanguageContext } from './languageStore';
import type { LanguageContextValue } from './languageStore';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<AppLanguage>('en');

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      speechLang: speechLocaleForLanguage(language),
      copy: UI_COPY[language],
    }),
    [language],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
