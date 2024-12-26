import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import DataContractList from '@/modules/data-contract/views/list';
import { useMeQuery } from '@modules/auth/auth';
import { useTranslation } from 'react-i18next';

export default function DataContracts() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading) return <p>{t('loading')}</p>;

  return (
    <Layout>
      {hasPermission('data-contract:read') && isMemberOfTeamOrOrg ? (
        <DataContractList />
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
