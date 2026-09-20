import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { useMeQuery } from '@/modules/auth/auth';
import AccessRequestsList from '@/modules/access-request/views/list';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useTranslation } from 'react-i18next';

export default function AccessRequests() {
  const { t } = useTranslation();
  const { data: userData, isLoading } = useMeQuery('');

  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  return (
    <>
      <TopBar />
      <Layout>
        {isLoading ? (
          <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : isMemberOfTeamOrOrg ? (
          <AccessRequestsList />
        ) : (
          <div className="w-full min-h-screen">
            <div className="w-full bg-amber-50 border-b border-amber-200 p-4">
              <p className="text-amber-800 text-center text-sm sm:text-base px-2">
                {t('myAccessRequests.limitedAccessWarning')}
              </p>
            </div>
            <Unauthorized />
          </div>
        )}
      </Layout>
    </>
  );
}
