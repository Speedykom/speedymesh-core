import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enTranslation from './common/locales/en.json';
import frTranslation from './common/locales/fr.json';

// Retrieve the language from local storage or default to 'en'
const savedLanguage =
  typeof window !== 'undefined'
    ? localStorage.getItem('language') || 'en'
    : 'en';

i18n.use(initReactI18next).init({
  resources: {
    en: {
      translation: enTranslation,
    },
    fr: {
      translation: frTranslation,
    },
  },
  lng: savedLanguage,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
