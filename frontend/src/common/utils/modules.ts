import type { GetServerSideProps } from 'next';
import { getPublicEnv } from '@/common/config/public-env';

// Keep module names consistent with the backend feature-module mapping.
//
// CORE_MODULES are the modules every usable deployment serves: they have no
// feature flag and every manifest turns them on. They are also the fail-closed
// default (SPEED-933): an empty or absent module list must never be read as
// "everything on".
//
// Flag: NEXT_PUBLIC_MODULES. Owner: Dhia Kassab. Removal: none — the
// fail-closed default is permanent, so there is no temporary override to
// retire. Enable a gated module by listing it, or
// by turning on its feature flag in the deployment manifest.
export const CORE_MODULES = [
  'data-products',
  'data-contracts',
  'pipelines',
  'dashboards',
  'charts',
  'access-requests',
] as const;

export const FEATURE_MODULES = [
  ...CORE_MODULES,
  'backups',
  'datahub',
  'dataspace',
  'gis-studio',
  'mcp',
] as const;

export type CoreModule = (typeof CORE_MODULES)[number];
export type FeatureModule = (typeof FEATURE_MODULES)[number];

const _enabledModules = (() => {
  try {
    const raw: string = getPublicEnv('NEXT_PUBLIC_MODULES') ?? '';
    if (!raw.trim()) return new Set<string>(CORE_MODULES);
    return new Set<string>(
      raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set<string>(CORE_MODULES);
  }
})();

// Case-insensitive so deployment configuration remains forgiving while the
// application only uses the canonical module names listed above.
export const isModuleEnabled = (module: string): boolean =>
  _enabledModules.has(module.trim().toLowerCase());

/**
 * A page's `getServerSideProps` for a feature module's route: answers 404 when
 * the module is off, so the page never mounts, nothing it would query is
 * called, and a direct link looks exactly like a route that does not exist.
 * The sidebar hides the same entries by the same flag.
 */
export const notFoundUnlessModuleEnabled =
  (module: FeatureModule): GetServerSideProps =>
  async () =>
    isModuleEnabled(module) ? { props: {} } : { notFound: true };

export const isAnyModuleEnabled = (
  modules: readonly FeatureModule[]
): boolean => modules.some(isModuleEnabled);

export const areAllModulesEnabled = (
  modules: readonly FeatureModule[]
): boolean => modules.every(isModuleEnabled);
