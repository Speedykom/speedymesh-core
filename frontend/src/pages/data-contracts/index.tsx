import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import DataContractList from '@/modules/data-contract/views/list';
import { useMeQuery } from '@modules/auth/auth';
import { useTranslation } from 'react-i18next';
import { SearchProvider } from '@/common/context/SearchContext';

export default function DataContracts() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading) return <p>{t('common.loading')}</p>;

  return (
    <SearchProvider>
      <Layout>
        {hasPermission('data-contract:read') && isMemberOfTeamOrOrg ? (
          <>
            <TopBar route="data-contracts" />
            <DataContractList />
          </>
        ) : (
          <div>
            {!isMemberOfTeamOrOrg && (
              <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
                Some elements may not be visible due to limited access. You are
                not assigned to any organization or team!
              </p>
            )}
            <Unauthorized />
          </div>
        )}
      </Layout>
    </SearchProvider>
  );
}
