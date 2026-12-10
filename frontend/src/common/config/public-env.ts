// Per-deployment public configuration, read at runtime so one frontend image
// serves every deployment.
//
// The server reads these from its own environment (the service receives
// them on the frontend service) and _document.tsx writes them into every page
// as window.__ENV, before any bundle runs. The browser reads that. Outside a
// page Next rendered (Storybook, node --test) there is no window.__ENV, and the
// values fall back to process.env.
//
// Never write process.env.NEXT_PUBLIC_<NAME> in application code: Next inlines
// that expression at build time, which is exactly what this file avoids. The
// lookup below is by computed key, which Next leaves alone.
export const PUBLIC_ENV_KEYS = [
  'NEXT_PUBLIC_ADHMAT_ENABLED',
  'NEXT_PUBLIC_ADHMAT_URL',
  'NEXT_PUBLIC_BASE_URL',
  'NEXT_PUBLIC_COHIS',
  'NEXT_PUBLIC_GIS_STUDIO_URL',
  'NEXT_PUBLIC_FRONTEND_THEME',
  'NEXT_PUBLIC_HOP_UI',
  'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID',
  'NEXT_PUBLIC_KEYCLOAK_REALM',
  'NEXT_PUBLIC_KEYCLOAK_URL',
  'NEXT_PUBLIC_MINIO_URL',
  'NEXT_PUBLIC_MODULES',
  'NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME',
  'NEXT_PUBLIC_SUPERSET_GUEST_URL',
  'NEXT_PUBLIC_SUPERSET_URL',
  'NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_BYTES',
] as const;

export type PublicEnvKey = (typeof PUBLIC_ENV_KEYS)[number];
export type PublicEnv = Partial<Record<PublicEnvKey, string>>;

declare global {
  interface Window {
    __ENV?: PublicEnv;
  }
}

const fromProcessEnv = (key: PublicEnvKey): string | undefined => {
  if (typeof process === 'undefined' || !process.env) return undefined;
  return process.env[key];
};

export const getPublicEnv = (key: PublicEnvKey): string | undefined => {
  if (typeof window !== 'undefined' && window.__ENV) {
    return window.__ENV[key];
  }
  return fromProcessEnv(key);
};

// Every key the server has a value for. Only _document.tsx calls this, on the
// server, to write window.__ENV.
export const collectPublicEnv = (): PublicEnv => {
  const env: PublicEnv = {};
  for (const key of PUBLIC_ENV_KEYS) {
    const value = fromProcessEnv(key);
    if (value !== undefined) env[key] = value;
  }
  return env;
};

// The inline script that sets window.__ENV. JSON is valid JavaScript, but a
// value containing "</script>" would end the tag early, so every "<" is
// escaped; JSON.parse and the JS parser both read < back as "<".
export const publicEnvScript = (env: PublicEnv): string =>
  `window.__ENV=${JSON.stringify(env).replace(/</g, '\\u003c')};`;
