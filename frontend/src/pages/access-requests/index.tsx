import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import { useMeQuery } from '@/modules/auth/auth';
import { useTranslation } from 'react-i18next';
import AccessRequestsList from '@/modules/access-request/views/list';

export default function AccessRequests() {
  const { t } = useTranslation();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading) return <p>{t('loading')}</p>;

  return (
    <Layout>
      {isMemberOfTeamOrOrg ? (
        <AccessRequestsList />
      ) : (
        <div>
          {!isMemberOfTeamOrOrg && (
            <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
              {t('accessRequests.limitedAccessWarning')}
            </p>
          )}
          <Unauthorized />
        </div>
      )}
    </Layout>
  );
}
