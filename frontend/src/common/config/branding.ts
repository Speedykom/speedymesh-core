import { getPublicEnv } from './public-env';

// Central accessor for per-deployment branding / white-labelling.
//
// The active theme is selected at runtime by NEXT_PUBLIC_FRONTEND_THEME
// (defaults to "speedymesh"), read through public-env.ts, so one image serves
// every deployment. Each theme's branding lives in a tracked source file under
// `frontend/themes/<name>/config.json`. The registry below bundles every such
// file at build time (webpack's require.context), so publishing a new theme —
// needs no import or registry entry here. The server
// renders the selected theme into the page (_document.tsx), so there is no
// flash of another brand. Theme configuration follows BrandingConfig below.
const themeContext = require.context(
  '../../../themes',
  true,
  /^\.\/[^/]+\/config\.json$/
);
const THEME_CONFIGS: Record<string, Partial<BrandingConfig>> = {};
for (const key of themeContext.keys()) {
  const name = key.match(/^\.\/([^/]+)\/config\.json$/)?.[1];
  if (name) {
    THEME_CONFIGS[name] = themeContext(key) as Partial<BrandingConfig>;
  }
}

const DEFAULT_THEME = 'speedymesh';
const SELECTED_THEME =
  getPublicEnv('NEXT_PUBLIC_FRONTEND_THEME') || DEFAULT_THEME;

const COHIS_ENV = getPublicEnv('NEXT_PUBLIC_COHIS');
const COHIS_DEPLOYMENT_ENABLED =
  COHIS_ENV !== undefined &&
  ['1', 'true', 'yes'].includes(COHIS_ENV.toLowerCase());

export interface PartnerLogoConfig {
  enabled: boolean;
  src: string;
  alt: string;
  href: string | null;
}

export interface WorkspaceCardConfig {
  // Stable id used to key its i18n copy under workspaceHome.cards.<key>.*
  // (title/description) so display text stays in i18nOverrides rather than
  // this file.
  key: string;
  // Name of a lucide-react icon from the allowlist in WorkspaceLandingPage.
  icon: string;
  // Route the card's button navigates to, or null to render it disabled
  // ("coming soon") — e.g. for a workspace with no implementation yet.
  href: string | null;
}

export interface HomeConfig {
  // 'workspace' renders WorkspaceLandingPage (a "choose your workspace"
  // gateway) at /home instead of the role-based dashboard. Any deployment
  // can opt in purely via config — no per-deployment branch or component.
  layout: 'dashboard' | 'workspace';
  workspaceCards: WorkspaceCardConfig[];
}

export interface LandingConfig {
  // 'marketing' renders the SpeedyMesh public marketing page at `/`.
  // 'welcome' renders the simple branded welcome screen instead (LoginForm
  // + the "Powered by SpeedyMesh" / partner-logo footer, mirroring the
  // Keycloak login theme's footer). Defaults to 'welcome' so any new theme
  // gets a branded welcome page with no extra config; speedymesh opts back
  // into the marketing page explicitly.
  layout: 'marketing' | 'welcome';
}

export interface BrandingConfig {
  appName: string;
  // Full descriptive name shown under "Welcome to {appName}" on the welcome
  // landing page (e.g. appName "AU-DOHP", appFullName "African Union
  // Digital One Health Platform"). Empty means no second line.
  appFullName: string;
  appDomain: string;
  // Visual theme key — selects the active color file
  // (public/themes/<theme>-theme.css). This is branding only and is
  // intentionally independent of the deployment identity (Keycloak realm,
  // domain, DEPLOYMENT_TYPE); do not use it to derive auth/identity.
  theme: string;
  logos: {
    main: string;
    favicon: string;
    notification: string;
    drawer: string;
    // Icon shown inside the spinning PageLoader/InlineLoader. Kept separate
    // from `favicon` so a theme can tune it independently (the browser-tab
    // favicon and the in-loader mark don't always want the same crop/size).
    loader: string;
  };
  footer: {
    partnerLogo: PartnerLogoConfig;
    poweredBySpeedyMesh: boolean;
  };
  features: {
    cohis: boolean;
  };
  home: HomeConfig;
  landing: LandingConfig;
  i18nOverrides: {
    en: Record<string, unknown>;
    fr: Record<string, unknown>;
  };
}

const DEFAULTS: BrandingConfig = {
  appName: 'SpeedyMesh',
  appFullName: '',
  appDomain: 'speedymesh.io',
  theme: 'speedymesh',
  logos: {
    main: '/speedymesh/speedymesh.png',
    favicon: '/speedymesh/favicon-speedymesh.png',
    notification: '/speedymesh/notification.png',
    drawer: '/speedykom/speedykom-logo.png',
    loader: '/speedymesh/favicon-speedymesh.png',
  },
  footer: {
    partnerLogo: {
      enabled: false,
      src: '',
      alt: '',
      href: null,
    },
    poweredBySpeedyMesh: true,
  },
  features: {
    cohis: false,
  },
  home: {
    layout: 'dashboard',
    workspaceCards: [],
  },
  landing: {
    layout: 'welcome',
  },
  i18nOverrides: {
    en: {},
    fr: {},
  },
};

const raw = THEME_CONFIGS[SELECTED_THEME] ?? THEME_CONFIGS[DEFAULT_THEME];

// Shallow-merge each section over defaults so a partial config file still works.
export const branding: BrandingConfig = {
  appName: raw.appName ?? DEFAULTS.appName,
  appFullName: raw.appFullName ?? DEFAULTS.appFullName,
  appDomain: raw.appDomain ?? DEFAULTS.appDomain,
  theme: raw.theme ?? DEFAULTS.theme,
  logos: { ...DEFAULTS.logos, ...(raw.logos ?? {}) },
  footer: {
    partnerLogo: {
      ...DEFAULTS.footer.partnerLogo,
      ...(raw.footer?.partnerLogo ?? {}),
    },
    poweredBySpeedyMesh:
      raw.footer?.poweredBySpeedyMesh ?? DEFAULTS.footer.poweredBySpeedyMesh,
  },
  features: {
    ...DEFAULTS.features,
    ...(raw.features ?? {}),
    cohis:
      (raw.features?.cohis ?? DEFAULTS.features.cohis) &&
      COHIS_DEPLOYMENT_ENABLED,
  },
  home: {
    layout: raw.home?.layout ?? DEFAULTS.home.layout,
    workspaceCards: raw.home?.workspaceCards ?? DEFAULTS.home.workspaceCards,
  },
  landing: {
    layout: raw.landing?.layout ?? DEFAULTS.landing.layout,
  },
  i18nOverrides: {
    en: raw.i18nOverrides?.en ?? DEFAULTS.i18nOverrides.en,
    fr: raw.i18nOverrides?.fr ?? DEFAULTS.i18nOverrides.fr,
  },
};

/** Hook-style accessor for use inside React components. */
export const useBranding = (): BrandingConfig => branding;

export default branding;
