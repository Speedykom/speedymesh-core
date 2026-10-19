export const languages = [
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'French' },
];

export const defaultLanguage = 'en';

// Keycloak's `locale` token claim holds the language the user picked on the
// login page (e.g. "fr" or "pt-BR"). Returns a supported 2-letter code, or
// undefined when the claim is missing or not a language the app ships.
export const languageFromLocaleClaim = (
  locale: unknown
): string | undefined => {
  if (typeof locale !== 'string') return undefined;
  const code = locale.slice(0, 2).toLowerCase();
  return languages.some((language) => language.code === code)
    ? code
    : undefined;
};
