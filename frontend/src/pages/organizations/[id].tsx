import Layout from '@/common/components/layout/Layout';
import PageHeading from '@/common/components/ui/PageHeading';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetOrganizationQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Users, Building, Activity } from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const router = useRouter();
  const id = router.query.id as string;
  const { data: teams, isLoading } = useGetOrganizationQuery({ id });

  const handleGoBack = () => {
    router.back();
  };

  return (
    <Layout>
      <TopBar />
      <div className="p-6 max-w-7xl mx-auto">
        <div className="py-4 mb-6">
          <button
            onClick={handleGoBack}
            className="inline-flex items-center px-4 py-2 text-primary font-medium text-sm hover:bg-primary/10 rounded-lg transition-all duration-200 gap-x-2 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <ArrowLeft size={20} />
            {t('pagination.back')}
          </button>
          <PageHeading
            title={t('organizationDetails.orgDetailsHeader')}
            className="mt-4 mb-0"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('organizationDetails.orgAdminLabel')}
                </div>
                <div className="font-bold text-primary text-xl">
                  {teams?.organization_admin?.[0]?.firstName}{' '}
                  {teams?.organization_admin?.[0]?.lastName}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center">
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
                <div className="font-bold text-primary text-xl">
                  {teams?.organization_name}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center">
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
                  {teams?.teams_count}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center">
                <Activity className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>
        </div>

        <TeamManagement
          teams={teams?.teams || []}
          organization_name={teams?.organization_name || ''}
          isLoading={isLoading}
        />
      </div>
    </Layout>
  );
}
