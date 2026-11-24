import branding from '@/common/config/branding';

/**
 * What this deployment's home page (/home) shows: the dashboard, or the
 * workspace landing page (branding.home.layout). The tour only takes /home for its dashboard
 * where it is the dashboard (see aliasHolds in tourRoles.ts). Read here, apart
 * from the tour definitions, so they stay free of the deployment's config.
 */
export type HomeLayout = 'dashboard' | 'workspace';

export const homeLayout = (): HomeLayout => branding.home.layout;
