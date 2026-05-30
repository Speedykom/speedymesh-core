import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import { useMeQuery } from '@/modules/auth/auth';
import { useTranslation } from 'react-i18next';
import AccessRequestsList from '@/modules/access-request/views/list';

export default function AccessRequests() {
  const { t } = useTranslation();
  const { data: userData, isLoading } = useMeQuery('');

  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  if (isLoading) {
    return (
      <>
        <TopBar />
        <Layout>
          <div className="flex items-center justify-center min-h-screen px-4">
            <div className="text-center w-full">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
              <p className="text-gray-600">{t('common.loading')}</p>
            </div>
          </div>
        </Layout>
      </>
    );
  }

  return (
    <>
      <TopBar />
      <Layout>
        {isMemberOfTeamOrOrg ? (
          <div className="w-full p-4 md:p-6">
            <AccessRequestsList />
          </div>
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
