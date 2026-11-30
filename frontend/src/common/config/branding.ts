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
import type { FeatureModule } from '@/common/utils/modules';
import { logger } from '@/common/utils/logger';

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

export interface NavItemConfig {
  // Stable id, used as the React list key.
  key: string;
  // Full i18n key, e.g. 'menu.dashboards' (looked up as t(item.title)).
  title: string;
  href: string;
  // Name of a lucide-react icon from the allowlist in layout/navIcons.ts (NAV_ICONS).
  icon: string;
  // Permission scope; '' means always visible (no permission check).
  scope: string;
  // Item hidden unless the user belongs to a team or org.
  requiresMembership?: boolean;
  // Allow-list of realm roles that may see this item. Safe by construction:
  // while the role is still loading, failed to load, or is unknown, the item
  // stays hidden. Use this (not deniedRole) for anything that must never be
  // shown to the wrong user, e.g. every 'management' item.
  allowedRole?: string[];
  // Deny-list of realm roles that must NOT see this item. Correct only
  // against today's closed 4-role set (super_admin/organization_admin/
  // team_admin/standard_user — see backend/invitations/views.py
  // ROLE_PRIORITY). Unlike an allow-list, this is not safe-by-construction:
  // a role absent from the list is implicitly visible, so a new 5th realm
  // role would require every deniedRole here to be re-audited.
  deniedRole?: string[];
  // Item shown only to someone holding at least one of these realm roles,
  // checked against the full realm_roles list rather than the single primary
  // role allowedRole reads. For additive roles held alongside the primary
  // one (dataspace_user, dataspace_manager, and team_admin as a team
  // reviewer). Fails closed like allowedRole: hidden while roles are unknown.
  anyRealmRole?: string[];
  module?: FeatureModule;
  // 'main' (default) renders in the primary nav list; 'management' renders
  // in the labeled "Management" block below it (hidden entirely when empty).
  // 'dataspace' items make up the sidebar of the separate Dataspace
  // workspace (any /dataspace route), shown instead of main + management.
  section?: 'main' | 'management' | 'dataspace';
  // Active only on this exact path, not on nested routes. For a section's
  // root link (e.g. Dataspace Overview at /dataspace), which would otherwise
  // stay highlighted on every page under it.
  exact?: boolean;
  // Optional i18n key of a heading to list this item under (e.g.
  // 'menu.groups.build'). Consecutive visible items sharing
  // a group render under one heading; the heading disappears when none of its
  // items are visible. Items without a group render ungrouped.
  group?: string;
  // Shows a count of what is new next to the link. 'accessRequests' adds up
  // new requests received and answers to the user's own; 'dataProducts' adds
  // up new products from the user's team and newly granted access;
  // 'dataContracts' counts newly granted data contracts.
  badge?: 'accessRequests' | 'dataProducts' | 'dataContracts';
  // Ascending sort order within its section. The defaults leave gaps (10,
  // 20, 30, ...) so a deployment can insert an item between two existing
  // ones without renumbering the rest.
  order: number;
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
    // Small icon that sits inside the app: the spinning PageLoader/InlineLoader,
    // the collapsed sidebar and the landing page. Kept separate from `favicon`
    // (the browser-tab icon) so a theme can tune each independently.
    loader: string;
    // Square brand mark used by product surfaces that need the glyph alone,
    // independent of `logos.main`.
    mark: string;
    // PNG the backend embeds in the emails it sends (backend/mailer/brand.py).
    // Not shown by the portal; mail clients do not render SVG, so it is its
    // own file rather than `main`.
    email: string;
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
  navigation: NavItemConfig[];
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
    main: '/speedymesh/speedymesh-logo.svg',
    favicon: '/speedymesh/speedymesh-favicon.svg',
    notification: '/speedymesh/notification.png',
    drawer: '/speedykom/speedykom-logo.png',
    loader: '/speedymesh/speedymesh-mark.svg',
    mark: '/speedymesh/speedymesh-mark.svg',
    email: '/speedymesh/speedymesh-email-logo.png',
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
  navigation: [
    {
      key: 'home',
      title: 'menu.home',
      href: '/home/dashboard',
      icon: 'House',
      scope: '',
      section: 'main',
      order: 10,
    },
    {
      key: 'discover',
      title: 'menu.discover',
      href: '/discover',
      icon: 'Compass',
      scope: 'search:read',
      section: 'main',
      group: 'menu.groups.explore',
      order: 15,
    },
    {
      key: 'dashboards',
      title: 'menu.dashboards',
      href: '/dashboards',
      icon: 'LayoutDashboard',
      scope: 'dashboard:read',
      requiresMembership: true,
      deniedRole: ['organization_admin'],
      module: 'dashboards',
      section: 'main',
      group: 'menu.groups.explore',
      order: 20,
    },
    {
      key: 'charts',
      title: 'menu.charts',
      href: '/charts',
      icon: 'BarChart2',
      scope: 'chart:read',
      requiresMembership: true,
      deniedRole: ['organization_admin'],
      module: 'charts',
      section: 'main',
      group: 'menu.groups.explore',
      order: 30,
    },
    {
      key: 'dataCatalog',
      title: 'menu.dataCatalog',
      href: '/data-catalog',
      icon: 'Library',
      scope: 'data-product:read',
      requiresMembership: true,
      deniedRole: ['organization_admin'],
      section: 'main',
      group: 'menu.groups.explore',
      order: 40,
    },
    {
      key: 'dataProducts',
      title: 'menu.dataProducts',
      href: '/data-products',
      icon: 'Database',
      scope: 'data-product:read',
      requiresMembership: true,
      deniedRole: ['organization_admin', 'super_admin'],
      module: 'data-products',
      section: 'main',
      group: 'menu.groups.build',
      badge: 'dataProducts',
      order: 60,
    },
    {
      key: 'dataContracts',
      title: 'menu.dataContracts',
      href: '/data-contracts',
      icon: 'FileText',
      scope: 'data-contract:read',
      requiresMembership: true,
      deniedRole: ['organization_admin'],
      module: 'data-contracts',
      section: 'main',
      group: 'menu.groups.build',
      badge: 'dataContracts',
      order: 70,
    },
    {
      key: 'pipelines',
      title: 'menu.pipelines',
      href: '/pipelines',
      icon: 'Workflow',
      scope: 'pipeline:read',
      deniedRole: ['super_admin', 'organization_admin'],
      module: 'pipelines',
      section: 'main',
      group: 'menu.groups.build',
      order: 80,
    },
    {
      key: 'accessRequests',
      title: 'menu.accessRequests',
      href: '/access-requests',
      icon: 'Inbox',
      scope: 'data-product:read',
      requiresMembership: true,
      deniedRole: ['organization_admin'],
      module: 'access-requests',
      section: 'main',
      group: 'menu.groups.explore',
      badge: 'accessRequests',
      order: 50,
    },

    // Management items use allowedRole, not deniedRole, so they fail closed:
    // an unresolved role (loading, error, null) must hide them rather than
    // show admin links to everyone.
    {
      key: 'accounts',
      title: 'menu.accounts',
      href: '/accounts',
      icon: 'Users',
      scope: '',
      allowedRole: ['super_admin', 'organization_admin', 'team_admin'],
      section: 'management',
      group: 'managementSidebarMenu.managementBtn',
      order: 10,
    },
    {
      key: 'organizations',
      title: 'managementSidebarMenu.orgBtn',
      href: '/organizations',
      icon: 'Building2',
      scope: 'organization:read',
      allowedRole: ['super_admin'],
      section: 'management',
      group: 'managementSidebarMenu.managementBtn',
      order: 20,
    },
    {
      key: 'teams',
      title: 'managementSidebarMenu.teamsBtn',
      href: '/organizations/teams',
      icon: 'UsersRound',
      scope: 'team:read',
      allowedRole: ['organization_admin'],
      section: 'management',
      group: 'managementSidebarMenu.managementBtn',
      order: 30,
    },
    {
      key: 'audit-trail',
      title: 'menu.auditTrail',
      href: '/audit-trail',
      icon: 'ScrollText',
      scope: 'audit-log:read',
      // Under Management, after Accounts, Organizations and Teams, as in the
      // design. Every role reads the audit trail (a standard user their own
      // events), so it has no allowedRole.
      section: 'management',
      group: 'managementSidebarMenu.managementBtn',
      order: 40,
    },
    // A management page, not part of the Dataspace workspace (the host holds
    // no dataspace role), hence its own heading. Keep it the last management
    // item: Menu.tsx starts a heading where the group changes, so an
    // ungrouped item ordered after it would be drawn under this heading.
    {
      key: 'tenants',
      title: 'managementSidebarMenu.tenantsBtn',
      href: '/sovereign-tenants',
      icon: 'ShieldCheck',
      scope: '',
      allowedRole: ['super_admin'],
      module: 'dataspace',
      section: 'management',
      group: 'managementSidebarMenu.dataspaceAdminGroup',
      order: 60,
    },

    // The Dataspace workspace's own sidebar (see the switcher in SideBar.tsx).
    // Each item names the additive roles that open it (anyRealmRole), the
    // same lists the pages gate on (DATASPACE_*_ROLES in modules/dataspace/
    // roles.ts; keep the two in step), per the
    // approval-authority ADR §2: Approvals is the dataspace_manager's, Team
    // approvals the team_admin's, the rest any dataspace role's. Overview
    // needs no role of its own, but the whole
    // dataspace sidebar is hidden from someone who holds none (Menu.tsx), so
    // it is only ever listed for people who hold one.
    {
      key: 'dataspace-overview',
      title: 'dataspace.tabs.overview',
      href: '/dataspace',
      icon: 'LayoutDashboard',
      scope: '',
      module: 'dataspace',
      section: 'dataspace',
      exact: true,
      order: 10,
    },
    // No Catalogue item: browsing outside offers waits for a catalogue the
    // connector supplies (SPEED-1470), and /dataspace/catalogue redirects
    // to Requests we sent.
    {
      key: 'dataspace-requests-sent',
      title: 'dataspace.tabs.requestsSent',
      href: '/dataspace/my-requests',
      icon: 'Send',
      scope: '',
      anyRealmRole: ['dataspace_user', 'dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.getData',
      order: 30,
    },
    {
      key: 'dataspace-my-shares',
      title: 'dataspace.tabs.myShares',
      href: '/dataspace/publications',
      icon: 'Package',
      scope: '',
      anyRealmRole: ['dataspace_user', 'dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.shareData',
      order: 40,
    },
    {
      key: 'dataspace-team-approvals',
      title: 'dataspace.tabs.teamApprovals',
      href: '/dataspace/team-approvals',
      icon: 'ClipboardCheck',
      scope: '',
      anyRealmRole: ['team_admin'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.govern',
      order: 45,
    },
    {
      key: 'dataspace-approvals',
      title: 'dataspace.tabs.approvals',
      href: '/dataspace/approvals',
      icon: 'CheckSquare',
      scope: '',
      anyRealmRole: ['dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.govern',
      order: 60,
    },
    {
      key: 'dataspace-requests-received',
      title: 'dataspace.tabs.requestsReceived',
      href: '/dataspace/requests-received',
      icon: 'Inbox',
      scope: '',
      anyRealmRole: ['dataspace_user', 'dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.shareData',
      order: 50,
    },
    {
      key: 'dataspace-transfers',
      title: 'dataspace.tabs.transfers',
      href: '/dataspace/transfers',
      icon: 'ArrowLeftRight',
      scope: '',
      anyRealmRole: ['dataspace_user', 'dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.shareData',
      order: 55,
    },
    {
      key: 'dataspace-audit',
      title: 'dataspace.tabs.audit',
      href: '/dataspace/audit',
      icon: 'ScrollText',
      scope: '',
      anyRealmRole: ['dataspace_user', 'dataspace_manager'],
      module: 'dataspace',
      section: 'dataspace',
      group: 'menu.groups.govern',
      order: 70,
    },
  ],
  i18nOverrides: {
    en: {},
    fr: {},
  },
};

const raw = THEME_CONFIGS[SELECTED_THEME] ?? THEME_CONFIGS[DEFAULT_THEME];

const NAV_SECTIONS = new Set(['main', 'management', 'dataspace']);

// A theme's navigation comes from hand-written JSON, so a typo (a missing
// order, a misspelled section) would otherwise fail silently: the item sorts
// unpredictably or never renders. Drop anything malformed and warn in
// development instead. A theme that sets no navigation, or nothing valid,
// falls back to the defaults.
function resolveNavigation(items: unknown): NavItemConfig[] {
  if (!Array.isArray(items)) return DEFAULTS.navigation;
  const valid = items.filter((item): item is NavItemConfig => {
    const ok =
      typeof item === 'object' &&
      item !== null &&
      typeof item.key === 'string' &&
      typeof item.title === 'string' &&
      typeof item.href === 'string' &&
      typeof item.order === 'number' &&
      Number.isFinite(item.order) &&
      (item.section === undefined || NAV_SECTIONS.has(item.section));
    if (!ok) logger.warn('Invalid navigation item dropped');
    return ok;
  });
  return valid.length > 0 ? valid : DEFAULTS.navigation;
}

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
  // Whole-array replace, not a per-item merge (same as workspaceCards above):
  // a theme that sets navigation must supply the complete list it wants.
  navigation: resolveNavigation(raw.navigation),
  i18nOverrides: {
    en: raw.i18nOverrides?.en ?? DEFAULTS.i18nOverrides.en,
    fr: raw.i18nOverrides?.fr ?? DEFAULTS.i18nOverrides.fr,
  },
};

/** Hook-style accessor for use inside React components. */
export const useBranding = (): BrandingConfig => branding;

export default branding;
