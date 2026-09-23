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
  // No runtime config here: the browser reads its configuration at runtime
  // through src/common/config/public-env.ts.
};

module.exports = nextConfig;
