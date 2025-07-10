import Layout from '@/common/components/Dashboard/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetTeamsOfOrganizationAdminQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { Users, Building, Activity } from 'lucide-react';
import TopBar from '@/common/components/Dashboard/TopBar';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data } = useGetTeamsOfOrganizationAdminQuery({});

  return (
    <Layout>
      <TopBar route="" />
      <div className="p-6 max-w-7xl mx-auto">
        <div className="flex flex-row items-center justify-between py-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-primary/80 bg-clip-text text-transparent">
              {t('organizationDetails.orgDetailsHeader')}
            </h1>
            <p className="text-gray-600 mt-2 text-lg">
              Manage your organization and teams
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('organizationDetails.orgAdminLabel')}
                </div>
                <div className="font-bold text-primary text-xl break-words">
                  {data?.user.full_name || 'Loading...'}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Users className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>

          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('organizationDetails.orgNameLabel')}
                </div>
                <div className="font-bold text-primary text-xl break-words">
                  {data?.organization_name || 'Loading...'}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Building className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>

          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('organizationDetails.activeTeamsLabel')}
                </div>
                <div className="font-bold text-primary text-xl">
                  {data?.teams_count || 0}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Activity className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>
        </div>

        <TeamManagement
          teams={data?.teams || []}
          organization_name={data?.organization_name || ''}
        />
      </div>
    </Layout>
  );
}
