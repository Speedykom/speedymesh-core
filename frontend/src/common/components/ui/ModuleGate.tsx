import type { ReactNode } from 'react';
import {
  areAllModulesEnabled,
  isAnyModuleEnabled,
  isModuleEnabled,
  type FeatureModule,
} from '@/common/utils/modules';

interface ModuleGateProps {
  module: FeatureModule;
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Prevents disabled module content from mounting. This is important for
 * feature APIs whose RTK Query reducer and middleware are not registered.
 */
export function ModuleGate({
  module,
  children,
  fallback = null,
}: ModuleGateProps) {
  return isModuleEnabled(module) ? <>{children}</> : <>{fallback}</>;
}

interface AnyModuleGateProps {
  modules: readonly FeatureModule[];
  children: ReactNode;
  fallback?: ReactNode;
}

export function AnyModuleGate({
  modules,
  children,
  fallback = null,
}: AnyModuleGateProps) {
  return isAnyModuleEnabled(modules) ? <>{children}</> : <>{fallback}</>;
}

interface AllModuleGateProps {
  modules: readonly FeatureModule[];
  children: ReactNode;
  fallback?: ReactNode;
}

/** Renders shared content only when every required module is enabled. */
export function AllModuleGate({
  modules,
  children,
  fallback = null,
}: AllModuleGateProps) {
  return areAllModulesEnabled(modules) ? <>{children}</> : <>{fallback}</>;
}
