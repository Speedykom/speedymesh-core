// ---------------------------------------------------------------------------
// Brand color theming via CSS Custom Properties.
//
// Colors are NOT hardcoded here — each token maps to a CSS variable holding
// RGB channels (e.g. `--color-primary-500: 86 160 154`). The actual values
// live in per-deployment theme files (public/themes/<deployment>-theme.css),
// loaded at runtime by _document based on the deployment type. This lets a
// deployment be re-themed without rebuilding.
//
// The `<alpha-value>` placeholder keeps Tailwind opacity modifiers working
// (e.g. `bg-primary/10`, `ring-primary/20`).
// ---------------------------------------------------------------------------
const c = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

// Build a 50..950 ramp (+ DEFAULT/hover) of CSS-variable references.
const scale = (name) => ({
  50: c(`${name}-50`),
  100: c(`${name}-100`),
  200: c(`${name}-200`),
  300: c(`${name}-300`),
  400: c(`${name}-400`),
  500: c(`${name}-500`),
  600: c(`${name}-600`),
  700: c(`${name}-700`),
  800: c(`${name}-800`),
  900: c(`${name}-900`),
  950: c(`${name}-950`),
  DEFAULT: c(name),
  hover: c(`${name}-hover`),
});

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
        // All values reference CSS variables defined in the active
        // deployment theme (public/themes/<deployment>-theme.css).
        tremor: {
          brand: {
            primary: c('tremor-brand-primary'),
            faint: c('tremor-brand-faint'),
            muted: c('tremor-brand-muted'),
            subtle: c('tremor-brand-subtle'),
            DEFAULT: c('tremor-brand-default'),
            emphasis: c('tremor-brand-emphasis'),
            inverted: c('tremor-brand-inverted'),
          },
          background: {
            muted: c('tremor-background-muted'),
            subtle: c('tremor-background-subtle'),
            DEFAULT: c('tremor-background-default'),
            emphasis: c('tremor-background-emphasis'),
          },
          border: {
            DEFAULT: c('tremor-border-default'),
          },
          ring: {
            DEFAULT: c('tremor-ring-default'),
          },
          content: {
            subtle: c('tremor-content-subtle'),
            DEFAULT: c('tremor-content-default'),
            emphasis: c('tremor-content-emphasis'),
            strong: c('tremor-content-strong'),
            inverted: c('tremor-content-inverted'),
          },
        },
        primary: scale('primary'),
        secondary: scale('secondary'),
        bright: {
          DEFAULT: c('bright'),
          hover: c('bright-hover'),
        },
        accent: {
          DEFAULT: c('accent'),
          hover: c('accent-hover'),
        },
        success: {
          DEFAULT: c('success'),
          hover: c('success-hover'),
        },
        warning: {
          DEFAULT: c('warning'),
          hover: c('warning-hover'),
        },
        danger: {
          DEFAULT: c('danger'),
          hover: c('danger-hover'),
        },
        info: {
          DEFAULT: c('info'),
          hover: c('info-hover'),
        },
        purple: {
          DEFAULT: 'rgb(var(--color-purple) / <alpha-value>)',
        },
        'success-muted': {
          DEFAULT: c('success-muted'),
        },
        'warning-muted': {
          DEFAULT: c('warning-muted'),
        },
        'danger-muted': {
          DEFAULT: c('danger-muted'),
        },
        // Soft and accent colours for status tiles and cards.
        'warning-soft': {
          DEFAULT: c('warning-soft'),
        },
        'warning-surface': {
          DEFAULT: c('warning-surface'),
        },
        'warning-accent': {
          DEFAULT: c('warning-accent'),
        },
        cost: {
          DEFAULT: c('cost'),
          soft: c('cost-soft'),
          surface: c('cost-surface'),
          accent: c('cost-accent'),
        },

        // Flat semantic tokens. Deliberately not scale()d --
        // these name a role (a surface, a border, a text weight), not a hue
        // with ten steps, so a flat DEFAULT/hover pair is the whole shape.
        surface: {
          DEFAULT: c('surface'),
          muted: c('surface-muted'),
        },
        fg: {
          DEFAULT: c('fg'),
          muted: c('fg-muted'),
          subtle: c('fg-subtle'),
        },
        border: {
          DEFAULT: c('border'),
          strong: c('border-strong'),
        },
        'focus-ring': {
          DEFAULT: c('focus-ring'),
        },

        // Neutral text/border tokens with no existing named equivalent
        // (distinct from the tremor-content/-border scale, which is a
        // separate cooler-gray scale used by Tremor components).
        ink: {
          DEFAULT: c('ink'),
        },
        muted: {
          DEFAULT: c('muted'),
        },
        hairline: {
          DEFAULT: c('hairline'),
        },

        // Light tint pairs backing the "purple"/"blue" Status pill variants
        // (see common/components/ui/Status.tsx) — kept as dedicated tokens
        // rather than opacity modifiers on `purple`/`info` because those
        // brand colors are too saturated to reproduce the same pastel tint.
        'status-purple': {
          bg: c('status-purple-bg'),
          border: c('status-purple-border'),
        },
        'status-blue': {
          bg: c('status-blue-bg'),
          border: c('status-blue-border'),
        },

        // Loading-skeleton placeholder fill and ReactFlow canvas background
        // (data-product lists/cards and the lineage graph).
        skeleton: {
          DEFAULT: c('skeleton'),
        },
        canvas: {
          DEFAULT: c('canvas'),
        },

        // Hero band background on the workspace landing page.
        'landing-hero': {
          DEFAULT: c('landing-hero'),
        },

        // Stat-card accent pair (icon + its 10%-opacity chip background),
        // reused across the home dashboard and data-contract stat rows.
        'stat-navy': {
          DEFAULT: c('stat-navy'),
        },
        'stat-violet': {
          DEFAULT: c('stat-violet'),
        },

        // Text color paired with default-palette pill backgrounds
        // (blue-100/orange-100, or purple-50 for the SuperAdmin request
        // count badge) in the data-contract and SuperAdmin badges.
        'pill-blue': {
          DEFAULT: c('pill-blue'),
        },
        'pill-orange': {
          DEFAULT: c('pill-orange'),
        },
        'pill-purple': {
          DEFAULT: c('pill-purple'),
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
      mono: [
        'ui-monospace',
        'SFMono-Regular',
        'Menlo',
        'Monaco',
        'Consolas',
        'Liberation Mono',
        'Courier New',
        'monospace',
      ],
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
