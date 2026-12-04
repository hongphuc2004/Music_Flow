/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../locales/i18n';

export const LanguageContext = createContext({
  language: 'vi',
  setLanguage: () => {},
  t: (key, defaultText) => defaultText || key,
  i18n,
});

export const useLanguage = () => useContext(LanguageContext);

export function LanguageProvider({ children }) {
  const { t: i18nTranslate, i18n: i18nInstance } = useTranslation();
  const [language, setLanguageState] = useState(() => {
    return localStorage.getItem('musicflow_language') || i18nInstance.language || 'vi';
  });

  const setLanguage = useCallback((lang) => {
    setLanguageState(lang);
    localStorage.setItem('musicflow_language', lang);
    i18nInstance.changeLanguage(lang);
    document.documentElement.lang = lang;
  }, [i18nInstance]);

  useEffect(() => {
    document.documentElement.lang = language;
    if (i18nInstance.language !== language) {
      i18nInstance.changeLanguage(language);
    }
  }, [language, i18nInstance]);

  const t = useCallback((key, defaultOrOptions = '') => {
    const isOptions = defaultOrOptions && typeof defaultOrOptions === 'object';
    const res = isOptions ? i18nTranslate(key, defaultOrOptions) : i18nTranslate(key);
    const defaultText = isOptions ? '' : defaultOrOptions;
    if (res === key && defaultText) {
      return defaultText;
    }
    return res || defaultText || key;
  }, [i18nTranslate]);

  const value = useMemo(() => ({
    language,
    setLanguage,
    t,
    i18n: i18nInstance,
  }), [language, setLanguage, t, i18nInstance]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}
