import Layout from '@/common/components/layout/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetTeamsOfOrganizationAdminQuery } from '@/modules/admin/admin';
import { useTranslation } from 'react-i18next';
import { Users, Building, Activity } from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data } = useGetTeamsOfOrganizationAdminQuery({});

  return (
    <Layout>
      <TopBar route="teams" />
      <div className="p-6 max-w-7xl mx-auto">
        <PageHeading
          title={t('teamsPage.title')}
          subtitle={t('teamsPage.subtitle')}
        />

        <TeamManagement
          teams={data?.teams || []}
          organization_name={data?.organization_name || ''}
        />
      </div>
    </Layout>
  );
}
