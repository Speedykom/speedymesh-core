import Layout from '@/common/components/layout/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import {
  useGetTeamsOfOrganizationAdminQuery,
  useGetRealmRoleOfUserQuery,
} from '@/modules/admin/admin';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useTranslation } from 'react-i18next';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetTeamsOfOrganizationAdminQuery({});
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isOrganizationAdmin = roleData?.user_data.role === 'organization_admin';

  if (roleLoading) return null;

  if (!isOrganizationAdmin) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      <div>
        <PageHeading
          title={t('teamsPage.title')}
          subtitle={t('teamsPage.subtitle')}
        />

        <TeamManagement
          teams={data?.teams || []}
          organization_name={data?.organization_name || ''}
          isLoading={isLoading}
        />
      </div>
    </Layout>
  );
}
