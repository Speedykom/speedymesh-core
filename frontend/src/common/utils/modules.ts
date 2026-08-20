import getConfig from 'next/config';

export const FEATURE_MODULES = [
  'data-products',
  'data-contracts',
  'pipelines',
  'dashboards',
  'charts',
  'access-requests',
  'backups',
  // Superset / DataHub surfaces are gated by the same names the backend uses
  // in CONTROLLABLE_APPS so a deployment's NEXT_PUBLIC_MODULES stays in sync
  // with its SUPERSET_ENABLED / DATAHUB_ENABLED state (SPEED-681).
  'superset',
  'datahub',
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

// Case-insensitive so module names can be supplied as 'Superset'/'superSet'
// and still match the canonical lowercase names above.
export const isModuleEnabled = (module: string): boolean =>
  _enabledModules.has(module.trim().toLowerCase());
