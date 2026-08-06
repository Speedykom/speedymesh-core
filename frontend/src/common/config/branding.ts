// Central accessor for per-deployment branding / white-labelling.
//
// Values describe the active theme.
// Each deployment builds its own image, so branding is baked in at build time
// (type-safe, no runtime flash). Theme configuration follows BrandingConfig below.
const deploymentConfig: Record<string, any> = { theme: 'speedymesh' };

export interface PartnerLogoConfig {
  enabled: boolean;
  src: string;
  alt: string;
  href: string | null;
}

export interface BrandingConfig {
  appName: string;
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
  };
  footer: {
    partnerLogo: PartnerLogoConfig;
  };
  features: {
    cohis: boolean;
  };
  i18nOverrides: {
    en: Record<string, unknown>;
    fr: Record<string, unknown>;
  };
}

const DEFAULTS: BrandingConfig = {
  appName: 'SpeedyMesh',
  appDomain: 'speedymesh.io',
  theme: 'speedymesh',
  logos: {
    main: '/speedymesh/speedymesh.png',
    favicon: '/speedymesh/favicon-speedymesh.png',
    notification: '/speedymesh/notification.png',
    drawer: '/speedykom/speedykom-logo.png',
  },
  footer: {
    partnerLogo: {
      enabled: false,
      src: '',
      alt: '',
      href: null,
    },
  },
  features: {
    cohis: false,
  },
  i18nOverrides: {
    en: {},
    fr: {},
  },
};

const raw = deploymentConfig as Partial<BrandingConfig>;

// Shallow-merge each section over defaults so a partial config file still works.
export const branding: BrandingConfig = {
  appName: raw.appName ?? DEFAULTS.appName,
  appDomain: raw.appDomain ?? DEFAULTS.appDomain,
  theme: raw.theme ?? DEFAULTS.theme,
  logos: { ...DEFAULTS.logos, ...(raw.logos ?? {}) },
  footer: {
    partnerLogo: {
      ...DEFAULTS.footer.partnerLogo,
      ...(raw.footer?.partnerLogo ?? {}),
    },
  },
  features: { ...DEFAULTS.features, ...(raw.features ?? {}) },
  i18nOverrides: {
    en: raw.i18nOverrides?.en ?? DEFAULTS.i18nOverrides.en,
    fr: raw.i18nOverrides?.fr ?? DEFAULTS.i18nOverrides.fr,
  },
};

/** Hook-style accessor for use inside React components. */
export const useBranding = (): BrandingConfig => branding;

export default branding;
