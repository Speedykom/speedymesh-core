// ---------------------------------------------------------------------------
// Brand color theming, driven by the runtime configuration (`theme.primary`).
// Tailwind compiles colors at build time, so changing the config requires a
// dev-server restart / rebuild — same as the rest of the branding setup.
// ---------------------------------------------------------------------------
const deploymentConfig = { theme: 'speedymesh' };

const DEFAULT_PRIMARY = '#56A09A';
const DEFAULT_PRIMARY_HOVER = '#3d7972';

const primary = deploymentConfig?.theme?.primary || DEFAULT_PRIMARY;
const primaryHover =
  deploymentConfig?.theme?.primaryHover || mixBlack(primary, 0.18);

function hexToRgb(hex) {
  const h = hex.replace('#', '').trim();
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const to = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

// Mix a color toward white by `ratio` (0..1) — produces lighter tints.
function mixWhite(hex, ratio) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex({
    r: r + (255 - r) * ratio,
    g: g + (255 - g) * ratio,
    b: b + (255 - b) * ratio,
  });
}

// Mix a color toward black by `ratio` (0..1) — produces darker shades.
function mixBlack(hex, ratio) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex({ r: r * (1 - ratio), g: g * (1 - ratio), b: b * (1 - ratio) });
}

// Build a Tailwind 50..950 ramp from a single base color. The ratios are
// calibrated so the default brand (#56A09A) reproduces its original hand-tuned
// palette closely, and any other brand color yields a coherent, monotonic ramp.
function buildScale(base) {
  return {
    50: mixWhite(base, 0.92),
    100: mixWhite(base, 0.82),
    200: mixWhite(base, 0.62),
    300: mixWhite(base, 0.4),
    400: mixWhite(base, 0.18),
    500: base,
    600: mixBlack(base, 0.18),
    700: mixBlack(base, 0.32),
    800: mixBlack(base, 0.45),
    900: mixBlack(base, 0.55),
    950: mixBlack(base, 0.72),
  };
}

const primaryScale = deploymentConfig?.theme?.primaryScale || buildScale(primary);

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx}',

    // Path to the tremor module
    './node_modules/@tremor/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    transparent: 'transparent',
    current: 'currentColor',
    extend: {
      keyframes: {
        hide: {
          from: { opacity: '1' },
          to: { opacity: '0' },
        },
        slideLeftAndFade: {
          from: { opacity: '0', transform: 'translateX(6px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
      },
      animation: {
        hide: 'hide 150ms cubic-bezier(0.16, 1, 0.3, 1)',
        slideLeftAndFade:
          'slideLeftAndFade 150ms cubic-bezier(0.16, 1, 0.3, 1)',
      },

      colors: {
        // light mode
        tremor: {
          brand: {
            primary: primary,
            faint: mixWhite(primary, 0.88),
            muted: primaryScale[200],
            subtle: primaryScale[300],
            DEFAULT: primary,
            emphasis: primaryHover,
            inverted: '#ffffff', // white
          },
          background: {
            muted: '#f9fafb', // gray-50
            subtle: '#f3f4f6', // gray-100
            DEFAULT: '#ffffff', // white
            emphasis: '#374151', // gray-700
          },
          border: {
            DEFAULT: '#e5e7eb', // gray-200
          },
          ring: {
            DEFAULT: '#e5e7eb', // gray-200
          },
          content: {
            subtle: '#9ca3af', // gray-400
            DEFAULT: '#6b7280', // gray-500
            emphasis: '#374151', // gray-700
            strong: '#111827', // gray-900
            inverted: '#ffffff', // white
          },
        },
        primary: {
          ...primaryScale,
          DEFAULT: primary,
          hover: primaryHover,
        },
        secondary: {
          50: '#f5f5f7',
          100: '#eaeaee',
          200: '#d9d9e1',
          300: '#bfbfcc',
          400: '#9f9fb2',
          500: '#737791',
          600: '#676882',
          700: '#5a5a6d',
          800: '#4c4c5b',
          900: '#42424d',
          950: '#2a2a32',
          DEFAULT: '#737791',
          hover: '#5a5a6d',
        },
        bright: {
          DEFAULT: mixWhite(primary, 0.88),
          hover: primaryScale[100],
        },
        accent: {
          DEFAULT: primary,
          hover: primaryHover,
        },
        success: {
          DEFAULT: '#28a745', // green
          hover: '#218838',
        },
        warning: {
          DEFAULT: '#ffc107', // yellow
          hover: '#e0a800',
        },
        danger: {
          DEFAULT: '#dc3545', // red
          hover: '#c82333',
        },
        info: {
          DEFAULT: primary,
          hover: primaryHover,
        },
      },

      boxShadow: {
        // light
        'tremor-input': '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        'tremor-card':
          '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
        'tremor-dropdown':
          '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
      },

      borderRadius: {
        'tremor-small': '0.375rem',
        'tremor-default': '0.5rem',
        'tremor-full': '9999px',
      },

      fontSize: {
        'tremor-label': ['0.75rem'],
        'tremor-default': ['0.875rem', { lineHeight: '1.25rem' }],
        'tremor-title': ['1.125rem', { lineHeight: '1.75rem' }],
        'tremor-metric': ['1.875rem', { lineHeight: '2.25rem' }],
      },
    },

    fontFamily: {
      body: [
        'Inter',
        'ui-sans-serif',
        'system-ui',
        '-apple-system',
        'system-ui',
        'Segoe UI',
        'Roboto',
        'Helvetica Neue',
        'Arial',
        'Noto Sans',
        'sans-serif',
        'Apple Color Emoji',
        'Segoe UI Emoji',
        'Segoe UI Symbol',
        'Noto Color Emoji',
      ],
      sans: [
        'Inter',
        'ui-sans-serif',
        'system-ui',
        '-apple-system',
        'system-ui',
        'Segoe UI',
        'Roboto',
        'Helvetica Neue',
        'Arial',
        'Noto Sans',
        'sans-serif',
        'Apple Color Emoji',
        'Segoe UI Emoji',
        'Segoe UI Symbol',
        'Noto Color Emoji',
      ],
    },
  },
  safelist: [
    {
      pattern:
        /^(bg-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern:
        /^(text-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern:
        /^(border-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern:
        /^(ring-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
    {
      pattern:
        /^(stroke-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
    {
      pattern:
        /^(fill-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
  ],
  plugins: [require('@headlessui/tailwindcss')],
};
