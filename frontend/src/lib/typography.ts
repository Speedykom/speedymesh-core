import localFont from 'next/font/local';

// Fonts are self-hosted (latin subset, woff2) instead of fetched from Google at
// build time — `next/font/google` needs live egress to fonts.gstatic.com, which
// makes the Docker image build fail whenever that fetch is blocked or stale.
// Refresh them with scripts/fetch-fonts.js.

// for system
const inter = localFont({
  src: [
    {
      path: '../assets/fonts/poppins-100.woff2',
      weight: '100',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-200.woff2',
      weight: '200',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-300.woff2',
      weight: '300',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-400.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-500.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-600.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-700.woff2',
      weight: '700',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-800.woff2',
      weight: '800',
      style: 'normal',
    },
    {
      path: '../assets/fonts/poppins-900.woff2',
      weight: '900',
      style: 'normal',
    },
  ],
  display: 'swap',
});

// closest public match to HP Simplified (Dalton Maag) used in the landing page
const sourceSans = localFont({
  src: [
    {
      path: '../assets/fonts/source-sans-3-300.woff2',
      weight: '300',
      style: 'normal',
    },
    {
      path: '../assets/fonts/source-sans-3-400.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../assets/fonts/source-sans-3-600.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../assets/fonts/source-sans-3-700.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  display: 'swap',
});

export { inter, sourceSans };
