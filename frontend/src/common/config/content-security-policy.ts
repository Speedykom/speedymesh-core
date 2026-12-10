// The portal's Content Security Policy, built per request (SPEED-1308).
//
// One frontend image serves every deployment, so the backend, Keycloak,
// Superset and MinIO origins are only known when the server runs, not when the
// image is built. headers() in next.config.js is resolved at build time
// (SPEED-1307), so src/middleware.ts calls this on every request instead, with
// the same runtime values _document.tsx hands the browser as window.__ENV.
//
// The nonce lets that window.__ENV script, and Next's own scripts, run under
// script-src 'self' without allowing any other inline script.
import type { PublicEnv } from '@/common/config/public-env';

// What the frontend service's CONTENT_SECURITY_POLICY_MODE selects. report-only
// sends the same policy as Content-Security-Policy-Report-Only, so the browser
// logs what it would block without blocking it; off sends none.
export type CspMode = 'enforce' | 'report-only' | 'off';

export const CSP_HEADER = 'Content-Security-Policy';
export const CSP_REPORT_ONLY_HEADER = 'Content-Security-Policy-Report-Only';

// The request header middleware.ts passes the nonce to _document.tsx in.
export const NONCE_HEADER = 'x-nonce';

export const cspMode = (value: string | undefined): CspMode => {
  const mode = (value || '').trim().toLowerCase();
  if (mode === 'report-only' || mode === 'off') return mode;
  return 'enforce';
};

export const cspHeaderName = (mode: CspMode): string | null => {
  if (mode === 'off') return null;
  return mode === 'report-only' ? CSP_REPORT_ONLY_HEADER : CSP_HEADER;
};

export const originOf = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    const { protocol, origin } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? origin : null;
  } catch {
    // Relative or malformed: a relative URL is same-origin, which 'self' covers
    return null;
  }
};

// The websocket origin of an http(s) URL: https://api.x -> wss://api.x
export const wsOriginOf = (url: string | undefined): string | null => {
  const origin = originOf(url);
  return origin ? origin.replace(/^http/, 'ws') : null;
};

const sources = (...values: (string | null | false | undefined)[]): string =>
  Array.from(new Set(values.filter(Boolean))).join(' ');

const moduleEnabled = (env: PublicEnv, module: string): boolean =>
  new Set(
    (env.NEXT_PUBLIC_MODULES || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
  ).has(module);

export const buildContentSecurityPolicy = ({
  env,
  nonce,
  isDev = false,
}: {
  env: PublicEnv;
  nonce: string;
  isDev?: boolean;
}): string => {
  const backend = originOf(env.NEXT_PUBLIC_BASE_URL);
  const keycloak = originOf(env.NEXT_PUBLIC_KEYCLOAK_URL);
  const gisOrigin = moduleEnabled(env, 'gis-studio')
    ? originOf(env.NEXT_PUBLIC_GIS_STUDIO_URL)
    : null;
  const gisEmbedScript = gisOrigin ? `${gisOrigin}/sdk/embed.js` : null;

  return [
    "default-src 'self'",
    // next dev evaluates its hot-reload bundles, a production build does not
    `script-src ${sources(
      "'self'",
      `'nonce-${nonce}'`,
      gisEmbedScript,
      isDev && "'unsafe-eval'"
    )}`,
    "style-src 'self' 'unsafe-inline'",
    // Dashboard and chart thumbnails arrive as data: URLs from the API
    `img-src ${sources("'self'", 'data:', 'blob:', originOf(env.NEXT_PUBLIC_MINIO_URL), backend)}`,
    "font-src 'self' data:",
    `connect-src ${sources(
      "'self'",
      backend,
      wsOriginOf(env.NEXT_PUBLIC_BASE_URL),
      keycloak,
      isDev && 'ws:'
    )}`,
    // Superset dashboards and charts and the Hop UI are embedded.
    // A Hop workspace is served under /hop/ on this origin.
    `frame-src ${sources(
      "'self'",
      originOf(env.NEXT_PUBLIC_SUPERSET_URL),
      originOf(env.NEXT_PUBLIC_SUPERSET_GUEST_URL),
      gisOrigin,
      originOf(env.NEXT_PUBLIC_HOP_UI)
    )}`,
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${sources("'self'", keycloak)}`,
  ].join('; ');
};

// 128 random bits, base64: what the CSP spec asks of a nonce
export const generateNonce = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...Array.from(bytes)));
};
