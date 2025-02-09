import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import RequestList from '@/common/components/SuperAdmin/request-list';
import { usePermission } from '@/common/hooks/use-permission';
// import AddTeam from '@/common/components/SuperAdmin/sidebars/add-team';
import { useListTeamsQuery } from '@/modules/admin/admin';
import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
// import Image from 'next/image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa';
import { IoArrowDown } from 'react-icons/io5';
// import { TbPointFilled } from 'react-icons/tb';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  // const router = useRouter();
  // const id = router.query.id as string;
  // const { data: testData } = useListOrganizationQuery(id);
  const { data: testData } = useListTeamsQuery();
  const [sidebar, setSidebar] = useState<boolean>(false);
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('users:delete') ? (
        <>
          {sidebar && (
            <div
              onClick={() => setSidebar(false)}
              className="fixed inset-0 bg-black bg-opacity-30 z-30"
            ></div>
          )}
          <div className="flex flex-row gap-x-2 justify-between py-3">
            <div className="font-bold text-3xl text-accent">
              {t('organizationDetails.orgDetailsHeader')}
            </div>
            <div
              className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
            >
              {/* <AddTeam
            orgAdmin={testData?.organization?.organization_admin?.id}
            parent={testData?.organization?.id}
            setSidebar={setSidebar}
          /> */}
            </div>
            {/* <button
          onClick={() => setSidebar(true)}
          className="text-primary font-medium underline text-sm"
        >
          {t('organizationDetails.addTeamBtn')}
        </button> */}
          </div>
          <div className="flex flex-row gap-x-2 my-7 max-w-5xl">
            {/* <Card className="py-1 flex flex-row my-auto h-28 border-dashed border-gray-300 border-[2px] items-center gap-x-2">
          <Image src="/dummy-prp/p2.png" alt="" height={50} width={50} />
          <div className="flex flex-col">
            <div className="text-gray-500 font-light text-center text-lg">
              {t('organizationDetails.orgAdminLabel')}
            </div>
            <div className="font-bold text-2xl text-accent text-center">
              @ts-ignore
              {testData?.organization?.organization_admin?.firstName}{' '}
              @ts-ignore
              {testData?.organization?.organization_admin?.lastName}
            </div>
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.orgNameLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            @ts-ignore
            {testData?.organization?.name}
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.activeTeamsLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            @ts-ignore
            {testData?.organization?.subGroupCount}
          </div>
        </Card> */}
            {/* <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.teamMembersLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {testData?.organization?.subGroups[0]?.subGroupCount}
          </div>
        </Card> */}
          </div>
          {/* <TeamManagement /> */}
          <div>
            {/* <DeleteTeamModal
          isOpen={isOpen}
          setIsOpen={setIsOpen}
          teamId={teamId}
          orgId={null}
        /> */}
            <Card className="px-0 pb-6 pt-0">
              <Table className="mt-0">
                <TableHead className="">
                  <TableRow className="bg-gray-100 ">
                    <TableHeaderCell className="pr-60">
                      <div className="flex flex-row gap-x-2 items-center">
                        <input className="h-4 w-4" type="checkbox" />
                        <div className="text-accent flex items-center gap-x-1">
                          {t('organizationDetails.teamHeader')}{' '}
                          <IoArrowDown size={17} />
                        </div>
                      </div>
                    </TableHeaderCell>
                    {/* <TableHeaderCell className="text-accent pr-44">
                  {t('organizationDetails.statusHeader')}
                </TableHeaderCell> */}
                    {/* <TableHeaderCell className="text-accent pr-96">
                {t('organizationDetails.usersHeader')}
              </TableHeaderCell> */}
                    <TableHeaderCell></TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody className="border-[1px]">
                  {/* @ts-ignore */}
                  {testData?.organizations?.map((item) => (
                    <>
                      <TableRow>
                        <TableCell>
                          <div className="flex items-center gap-x-2 font-semibold text-sm text-accent max-w-[200px]">
                            <input className="h-4 w-4" type="checkbox" />
                            {item.name}
                          </div>
                        </TableCell>
                        <TableCell className="text-accent">
                          {/* {item.access.manage === true ? (
                        <Badge className="bg-transparent border-accent border-[1px]">
                          <div className="flex flex-row items-center gap-x-1">
                            <TbPointFilled
                              size={15}
                              className="text-secondary"
                            />
                            <span className="font-normal text-accent">
                              {t('organizationDetails.activeStatus')}
                            </span>
                          </div>
                        </Badge>
                      ) : (
                        <Badge className="bg-transparent border-accent border-[1px]">
                          <div className="flex flex-row items-center gap-x-1">
                            <TbPointFilled size={15} className="text-red-500" />
                            <span className="font-normal text-accent">
                              {t('organizationDetails.inactiveStatus')}
                            </span>
                          </div>
                        </Badge>
                      )} */}
                        </TableCell>
                        {/* <TableCell className="relative px-10 ">
                      <div className="flex flex-row relative bottom-5 right-10">
                        <Image
                          src="/dummy-prp/p1.png"
                          width="45"
                          height="45"
                          alt=""
                          className="absolute"
                        />
                        <Image
                          src="/dummy-prp/p2.png"
                          width="45"
                          height="45"
                          alt=""
                          className="absolute left-5"
                        />
                        <Image
                          src="/dummy-prp/p1.png"
                          width="45"
                          height="45"
                          alt=""
                          className="absolute left-10"
                        />
                        <Image
                          src="/dummy-prp/p2.png"
                          width="45"
                          height="45"
                          alt=""
                          className="absolute left-16"
                        />
                        <div className="p-5 rounded-full bg-gray-300 absolute left-20 top-1">
                          <div className="absolute top-2 left-3 text-gray-400 font-medium">
                            +5
                          </div>
                        </div>
                      </div>
                    </TableCell> */}
                        {/* <TableCell>5+</TableCell> */}
                        <TableCell>
                          {/* <button
                        onClick={() => {
                          setIsOpen(true);
                          setTeamId(item?.id);
                        }}
                        className="px-2 py-1 font-semibold text-accent"
                      >
                        {t('organizationDetails.deleteBtn')}
                      </button> */}
                          {/* <button className="px-2 py-1 font-semibold text-primary">
                      <Link href={'/organizations/organization/team/7'}>
                        {t('organizationDetails.viewBtn')}
                      </Link>
                    </button> */}
                        </TableCell>
                      </TableRow>
                    </>
                  ))}
                </TableBody>
              </Table>
              <div className="min-w-5xl flex justify-between flex-row mt-2 px-4">
                <button className="flex flex-row gap-x-1 items-center px-2 py-1 border-[1px] border-[#D0D5DD] rounded-md">
                  <FaArrowLeft className="text-accent" />
                  <div className="font-medium text-accent">
                    {t('paginationNextBtn')}
                  </div>
                </button>
                <div className="flex flex-row gap-x-5">
                  <div className="cursor-pointer font-bold">1</div>
                  <div className="cursor-pointer">2</div>
                  <div className="cursor-pointer">3</div>
                  <div>...</div>
                  <div className="cursor-pointer">8</div>
                  <div className="cursor-pointer">9</div>
                  <div className="cursor-pointer">10</div>
                </div>
                <button className="flex flex-row gap-x-1 items-center px-2 py-1 border-[1px] border-[#D0D5DD] rounded-md">
                  <div className="font-medium text-accent">
                    {t('paginationPrevBtn')}
                  </div>
                  <FaArrowRight className="text-accent" />
                </button>
              </div>
            </Card>
          </div>
          <div className="my-6">
            <h1 className="font-bold text-3xl text-accent">
              {t('requestList.accessManagementHeader')}
            </h1>
            <RequestList />
          </div>
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
