import getConfig from 'next/config';

export const FEATURE_MODULES = [
  'data-products',
  'data-contracts',
  'pipelines',
  'dashboards',
  'charts',
  'access-requests',
  'backups',
] as const;

export type FeatureModule = (typeof FEATURE_MODULES)[number];

const _enabledModules = (() => {
  try {
    const { publicRuntimeConfig } = getConfig() ?? {};
    const raw: string = publicRuntimeConfig?.NEXT_PUBLIC_MODULES ?? '';
    if (!raw.trim()) return new Set<string>(FEATURE_MODULES);
    return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
  } catch {
    return new Set<string>(FEATURE_MODULES);
  }
})();

export const isModuleEnabled = (module: string): boolean =>
  _enabledModules.has(module);
