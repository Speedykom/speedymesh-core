/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== 'production';

function originOf(url) {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function wsOriginOf(url) {
  const origin = originOf(url);
  return origin ? origin.replace(/^http/, 'ws') : null;
}

const backendOrigin = originOf(process.env.NEXT_PUBLIC_BASE_URL);
const backendWsOrigin = wsOriginOf(process.env.NEXT_PUBLIC_BASE_URL);
const keycloakOrigin = originOf(process.env.NEXT_PUBLIC_KEYCLOAK_URL);
const supersetGuestOrigin = originOf(
  process.env.NEXT_PUBLIC_SUPERSET_GUEST_URL
);
const supersetOrigin = originOf(process.env.NEXT_PUBLIC_SUPERSET_URL);
const minioOrigin = originOf(process.env.NEXT_PUBLIC_MINIO_URL);

const connectSrc = [
  "'self'",
  backendOrigin,
  backendWsOrigin,
  keycloakOrigin,
  isDev && 'ws:',
].filter(Boolean);

const frameSrc = ["'self'", supersetGuestOrigin, supersetOrigin].filter(
  Boolean
);
const imgSrc = ["'self'", 'data:', 'blob:', minioOrigin].filter(Boolean);

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imgSrc.join(' ')}`,
  "font-src 'self'",
  `connect-src ${connectSrc.join(' ')}`,
  `frame-src ${frameSrc.join(' ')}`,
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  !isDev && {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
].filter(Boolean);

const nextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    // Lets next/image serve trusted static SVG brand assets (e.g. a theme's
    // logo) without rasterizing them — SVGs stay crisp at any size instead
    // of going soft after the optimizer's raster resize/recompress pass.
    // Safe here since these are our own tracked files, never user uploads.
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  // No runtime config here: the browser reads its configuration at runtime
  // through src/common/config/public-env.ts.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

module.exports = nextConfig;
