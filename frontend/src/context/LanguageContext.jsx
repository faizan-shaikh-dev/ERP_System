import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LANGUAGES, translations } from '../i18n/translations.js';

const STORAGE_KEY = 'erp_lang';
const VALID_CODES = new Set(LANGUAGES.map((l) => l.code));

const LanguageContext = createContext(null);

function getByPath(obj, path) {
  const parts = path.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in cur) {
      cur = cur[part];
    } else {
      return undefined;
    }
  }
  return typeof cur === 'string' ? cur : undefined;
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_CODES.has(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    if (!VALID_CODES.has(nextLang)) return;
    setLangState(nextLang);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextLang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback((key, vars) => {
    let text = getByPath(translations[lang], key) ?? getByPath(translations.en, key) ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(`{${k}}`, String(v));
      }
    }
    return text;
  }, [lang]);

  const statusLabel = useCallback((status) => {
    const normalized = String(status ?? '').toLowerCase();
    return translations[lang]?.statuses?.[normalized]
      ?? translations.en.statuses[normalized]
      ?? String(status ?? '').replace(/_/g, ' ');
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, statusLabel, languages: LANGUAGES }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
