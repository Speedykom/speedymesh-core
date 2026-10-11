/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== 'production';

// No Content-Security-Policy here (SPEED-1307). Next resolves headers() when
// the image is built, and the image is built without any NEXT_PUBLIC_*
// value, so a policy listing the backend, Keycloak, Superset or MinIO origins
// would allow none of them. A script-src without a nonce also blocks the
// inline script _document.tsx uses to hand the browser its runtime
// configuration (window.__ENV), which sent every API call to /undefined/api/.
// src/middleware.ts builds the policy per request instead, with a nonce for
// that script (SPEED-1308).
const securityHeaders = [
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
