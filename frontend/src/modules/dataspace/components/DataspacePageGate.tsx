import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, Lock } from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { useDataspaceRoles } from '../hooks';
import { dataspaceAccess } from '../roles';

// For a team admin who holds neither dataspace role: Team approvals is theirs,
// but nothing on the Overview is. A permissions message, not an error. Someone
// with no dataspace role at all never gets here: the section is hidden.
export function NoDataspaceRole() {
  const { t } = useTranslation();
  return (
    <EmptyState
      variant="flat"
      icon={Lock}
      title={t('dataspace.overview.noRoleTitle')}
      description={t('dataspace.overview.noRoleDescription')}
    />
  );
}

export function DataspaceSuspended() {
  const { t } = useTranslation();
  return (
    <EmptyState
      variant="flat"
      icon={Ban}
      title={t('dataspace.overview.suspendedTitle')}
      description={t('dataspace.overview.suspendedDescription')}
    />
  );
}

interface DataspacePageGateProps {
  // Realm roles that open this page (see roles.ts); omit for any dataspace
  // role. Pass the same list the page's sidebar item uses.
  allowedRoles?: readonly string[];
  children: ReactNode;
}

/**
 * Wraps every dataspace page (inside Layout). Renders TopBar plus the page
 * only once the viewer's roles allow it; see dataspaceAccess() for the order
 * of the other states. Like ModuleGate, nothing below mounts while the
 * module is off.
 */
export function DataspacePageGate({
  allowedRoles,
  children,
}: DataspacePageGateProps) {
  const access = dataspaceAccess(useDataspaceRoles(), allowedRoles);

  if (access === 'off' || access === 'denied') return <Unauthorized />;

  return (
    <>
      <TopBar />
      {access === 'suspended' && <DataspaceSuspended />}
      {access === 'loading' && <PageLoader />}
      {access === 'allowed' && children}
    </>
  );
}
