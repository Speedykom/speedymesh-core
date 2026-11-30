// Tailwind config for the SpeedyMesh Keycloak login theme.
//
// Used at image build time to compile keycloak/theme/speedymesh/login/resources/css/login-tailwind.css.
// Colours map onto the brand tokens declared in brand/tokens.css (mounted per
// deployment), so `text-primary` / `bg-primary` / `hover:bg-primary-hover`
// resolve at runtime without hardcoding any brand colour in the theme.
// Font is the self-hosted Inter bundled under login/resources/fonts/.
const c = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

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
  // Scan every login template: they all import template.ftl, which carries the
  // shared layout classes. Scanning the whole directory also covers per-page
  // classes defined directly in login.ftl etc.
  content: ['./theme/speedymesh/login/**/*.ftl'],
  theme: {
    extend: {
      colors: {
        primary: scale('primary'),
      },
    },
    fontFamily: {
      sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'Noto Sans', 'sans-serif', 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'],
      mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'Liberation Mono', 'Courier New', 'monospace'],
    },
  },
};
