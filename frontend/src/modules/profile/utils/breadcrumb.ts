import type { ProfileHeader, ProfileType } from '../interface';

export function profileBreadcrumbLabel(
  profile: Pick<ProfileHeader, 'name'> | null | undefined
): string | undefined {
  return profile?.name || undefined;
}

export function profileBreadcrumbMiddle(
  type: ProfileType,
  organizationsLabel: string
): { label: string; href: string }[] | null {
  return type === 'organization'
    ? [{ label: organizationsLabel, href: '/organizations' }]
    : null;
}
