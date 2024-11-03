import Layout from '@/common/components/Dashboard/Layout';
import AddTeam from '@/common/components/SuperAdmin/sidebars/add-team';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useListOrganizationQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function OrganizationsIndexPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const id = router.query.id as string;
  const { data: testData } = useListOrganizationQuery(id);
  const [sidebar, setSidebar] = useState<boolean>(false);
  return (
    <Layout>
      {sidebar && (
        <div
          onClick={() => setSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-30 z-30"
        ></div>
      )}
      <div className="flex flex-row gap-x-2 justify-between py-3">
        <div className="font-bold text-xl text-accent">
          {t('organizationDetails.orgDetailsHeader')}
        </div>
        <div
          className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
        >
          <AddTeam
            /* @ts-ignore */
            orgAdmin={testData?.organization?.organization_admin?.id}
            /* @ts-ignore */
            parent={testData?.organization?.id}
            setSidebar={setSidebar}
          />
        </div>
        <button
          onClick={() => setSidebar(true)}
          className="text-primary font-medium underline text-sm"
        >
          {t('organizationDetails.addTeamBtn')}
        </button>
      </div>
      <div className="flex flex-row gap-x-2 my-7 max-w-5xl">
        <Card className="py-1 flex flex-row my-auto h-28 border-dashed border-gray-300 border-[2px] items-center gap-x-2">
          <Image src="/dummy-prp/p2.png" alt="" height={50} width={50} />
          <div className="flex flex-col">
            <div className="text-gray-500 font-light text-center text-lg">
              {t('organizationDetails.orgAdminLabel')}
            </div>
            <div className="font-bold text-2xl text-accent text-center">
              {/* @ts-ignore */}
              {testData?.organization?.organization_admin?.firstName}{' '}
              {/* @ts-ignore */}
              {testData?.organization?.organization_admin?.lastName}
            </div>
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.orgNameLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {/* @ts-ignore */}
            {testData?.organization?.name}
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.activeTeamsLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {/* @ts-ignore */}
            {testData?.organization?.subGroupCount}
          </div>
        </Card>
        {/* <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.teamMembersLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {testData?.organization?.subGroups[0]?.subGroupCount}
          </div>
        </Card> */}
      </div>
      <TeamManagement />
    </Layout>
  );
}
