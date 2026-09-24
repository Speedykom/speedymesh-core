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

export const isAnyModuleEnabled = (
  modules: readonly FeatureModule[]
): boolean => modules.some(isModuleEnabled);

export const areAllModulesEnabled = (
  modules: readonly FeatureModule[]
): boolean => modules.every(isModuleEnabled);
