import Layout from '@/common/components/layout/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetTeamsOfOrganizationAdminQuery } from '@/modules/admin/admin';
import { useTranslation } from 'react-i18next';
import { Users, Building, Activity } from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data } = useGetTeamsOfOrganizationAdminQuery({});

  return (
    <Layout>
      <TopBar route="teams" />
      <div className="p-6 max-w-7xl mx-auto">
        <div className="py-4 mb-8">
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('teamsPage.title')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('teamsPage.subtitle')}
          </p>
        </div>

        <TeamManagement
          teams={data?.teams || []}
          organization_name={data?.organization_name || ''}
        />
      </div>
    </Layout>
  );
}
