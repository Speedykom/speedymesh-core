import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enTranslation from './common/locales/en.json';
import frTranslation from './common/locales/fr.json';
import { branding } from './common/config/branding';

// Retrieve the language from local storage or default to 'en'
const savedLanguage =
  typeof window !== 'undefined'
    ? localStorage.getItem('language') || 'en'
    : 'en';

// Recursively merge deployment-specific i18n overrides over the base bundle so
// a deployment can rebrand individual keys through its runtime configuration.
const deepMerge = (base: any, override: any): any => {
  if (!override || typeof override !== 'object') return base;
  const result: any = Array.isArray(base) ? [...base] : { ...base };
  for (const key of Object.keys(override)) {
    const overrideValue = override[key];
    if (
      overrideValue &&
      typeof overrideValue === 'object' &&
      !Array.isArray(overrideValue) &&
      typeof result[key] === 'object'
    ) {
      result[key] = deepMerge(result[key], overrideValue);
    } else {
      result[key] = overrideValue;
    }
  }
  return result;
};

// i18next also calls this when a call's `defaultValue` is used, and passes that
// value along. A production build shows it; a development build keeps the
// marker so a missing entry stays visible while working on the page.
export const parseMissingKey = (key: string, defaultValue?: string): string =>
  process.env.NODE_ENV === 'production'
    ? (defaultValue ?? key)
    : `⟪missing: ${key}⟫`;

i18n.use(initReactI18next).init({
  resources: {
    en: {
      translation: deepMerge(enTranslation, branding.i18nOverrides.en),
    },
    fr: {
      translation: deepMerge(frTranslation, branding.i18nOverrides.fr),
    },
  },
  lng: savedLanguage,
  fallbackLng: 'en',
  parseMissingKeyHandler: parseMissingKey,
  interpolation: {
    escapeValue: false,
    // Brand tokens available to every translation string, e.g. "{{appName}}".
    defaultVariables: {
      appName: branding.appName,
      appDomain: branding.appDomain,
    },
  },
});

export default i18n;
