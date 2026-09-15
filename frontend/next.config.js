/** @type {import('next').NextConfig} */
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
  serverRuntimeConfig: {
    NEXT_PRIVATE_BASE_URL: process.env.NEXT_PRIVATE_BASE_URL,
  },
  publicRuntimeConfig: {
    NEXT_PUBLIC_MINIO_URL: process.env.NEXT_PUBLIC_MINIO_URL,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_MODULES: process.env.NEXT_PUBLIC_MODULES,
    NEXT_PUBLIC_SUPERSET_URL: process.env.NEXT_PUBLIC_SUPERSET_URL,
    NEXT_PUBLIC_SUPERSET_GUEST_URL: process.env.NEXT_PUBLIC_SUPERSET_GUEST_URL,
    NEXT_PUBLIC_HOP_UI: process.env.NEXT_PUBLIC_HOP_UI,
    NEXT_PUBLIC_KEYCLOAK_URL: process.env.NEXT_PUBLIC_KEYCLOAK_URL,
    NEXT_PUBLIC_KEYCLOAK_REALM: process.env.NEXT_PUBLIC_KEYCLOAK_REALM,
    NEXT_PUBLIC_KEYCLOAK_CLIENT_ID: process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID,
    NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME:
      process.env.NEXT_PUBLIC_NGINX_DATAHUB_DOMAIN_NAME,
  },
};

module.exports = nextConfig;
