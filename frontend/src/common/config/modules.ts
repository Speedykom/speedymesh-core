import getConfig from 'next/config';

const { publicRuntimeConfig } = getConfig();

const rawModules =
  (publicRuntimeConfig?.NEXT_PUBLIC_MODULES as string | undefined) ||
  process.env.NEXT_PUBLIC_MODULES ||
  '';

const enabledModules = new Set(
  rawModules
    .split(',')
    .map((moduleName) => moduleName.trim().toLowerCase())
    .filter(Boolean)
);

export const isModuleEnabled = (moduleName: string): boolean =>
  enabledModules.has(moduleName.toLowerCase());

export const getEnabledModules = (): string[] => Array.from(enabledModules);
