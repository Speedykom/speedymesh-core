import React from 'react';
import { Building2, Users, Compass } from 'lucide-react';

/**
 * Presentation metadata for the role-aware "Review" step of the invitation
 * onboarding flow. The user-facing copy (title, subtitle, responsibilities)
 * lives in the i18n bundles under `onboarding.roles.<role>` — this only holds
 * the bits that can't sit in JSON (icons) plus the ordered list of known roles.
 */
export interface RoleMeta {
  /** Number of responsibility bullets defined in the i18n `responsibilities` array. */
  responsibilityCount: number;
  icon: React.ReactNode;
}

export const ONBOARDING_ROLE_META: Record<string, RoleMeta> = {
  organization_admin: {
    responsibilityCount: 8,
    icon: <Building2 size={20} />,
  },
  team_admin: {
    responsibilityCount: 8,
    icon: <Users size={20} />,
  },
  standard_user: {
    responsibilityCount: 8,
    icon: <Compass size={20} />,
  },
};

/** Falls back to the standard-user presentation for any unrecognised role. */
export function getRoleMeta(role: string): RoleMeta {
  return ONBOARDING_ROLE_META[role] ?? ONBOARDING_ROLE_META.standard_user;
}
