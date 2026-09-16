import getConfig from 'next/config';

// Keep module names consistent with the backend feature-module mapping.
export const FEATURE_MODULES = [
  'data-products',
  'data-contracts',
  'pipelines',
  'dashboards',
  'charts',
  'access-requests',
  'backups',
  'datahub',
  'dataspace',
] as const;

export type FeatureModule = (typeof FEATURE_MODULES)[number];

const _enabledModules = (() => {
  try {
    const { publicRuntimeConfig } = getConfig() ?? {};
    const raw: string = publicRuntimeConfig?.NEXT_PUBLIC_MODULES ?? '';
    if (!raw.trim()) return new Set<string>(FEATURE_MODULES);
    return new Set<string>(
      raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set<string>(FEATURE_MODULES);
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
