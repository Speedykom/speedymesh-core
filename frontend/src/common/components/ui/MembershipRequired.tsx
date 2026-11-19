import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { NotFound } from '@/common/components/ui/NotFound';
import { PageLoader } from '@/common/components/ui/PageLoader';

/**
 * What a page shows to someone who is not in a team or an organization yet:
 * the page exists, they need a membership, not a different address, so this
 * says so instead of "page not found". The super admin never belongs to a team,
 * and for them these pages do not exist, so they get the not-found screen.
 */
export const MembershipRequired = () => {
  const { t } = useTranslation();
  const { data: roleData, isLoading } = useGetRealmRoleOfUserQuery();

  // Wait for the role, so a super admin does not see "you are not in a team"
  // for a moment before the not-found page.
  if (isLoading) return <PageLoader />;

  if (roleData?.user_data.role === 'super_admin') return <NotFound />;

  return (
    <div
      data-testid="membership-required"
      className="w-full min-h-[60vh] flex items-center justify-center px-6 py-16"
    >
      <EmptyState
        icon={Users}
        variant="flat"
        title={t('errorPage.noMembershipTitle')}
        description={t('errorPage.noMembershipDescription')}
      />
    </div>
  );
};
