import Layout from '@/common/components/Dashboard/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetOrganizationQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { IoReturnUpBack } from 'react-icons/io5';

export default function OrganizationDetails() {
  const { t } = useTranslation();

  const router = useRouter();
  const id = router.query.id as string;
  const { data: teams } = useGetOrganizationQuery({ id });

  const handleGoBack = () => {
    router.back();
  };

  return (
    <Layout>
      <div className="flex flex-row gap-x-2 justify-between py-3">
        <button
          onClick={handleGoBack}
          className="flex items-center text-accent font-medium text-sm hover:underline gap-x-2"
        >
          <IoReturnUpBack size={25} /> {t('back')}
        </button>
        <div className="font-bold text-xl text-accent">
          {t('organizationDetails.orgDetailsHeader')}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 my-7 max-w-5xl">
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('organizationDetails.orgAdminLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {teams?.organization_admin?.[0]?.firstName}{' '}
            {teams?.organization_admin?.[0]?.lastName}
          </div>
        </Card>
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('organizationDetails.orgNameLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {teams?.organization_name}
          </div>
        </Card>
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('organizationDetails.activeTeamsLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {teams?.teams_count}
          </div>
        </Card>
      </div>
      <TeamManagement
        teams={teams?.teams || []}
        organization_name={teams?.organization_name || ''}
      />
    </Layout>
  );
}
