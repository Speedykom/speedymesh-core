import { useListOrganizationsQuery } from '@/modules/admin/admin';
import {
  Table,
  Badge,
  TableHead,
  TableHeaderCell,
  Card,
  TableRow,
  TableCell,
  TableBody,
} from '@tremor/react';
import Link from 'next/link';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TbPointFilled } from 'react-icons/tb';
import DeleteTeamModal from './delete-team';
import AddAdminSidebar from './sidebars/add-admin';
import EditOrgSidebar from './sidebars/edit-org';
import OrganizationsMap from './organizations-map';

export default function OrganizationList() {
  const { t } = useTranslation();
  const { data: testData } = useListOrganizationsQuery() as {
    data?: { organizations: any[] };
  };
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [sidebar, setSidebar] = useState<boolean>(false);
  const [editSidebar, setEditSidebar] = useState<boolean>(false);
  const [selectedOrg, setSelectedOrg] = useState<string | null>(null);
  const orgAdminIds =
    testData?.organizations?.map((item) => item.organization_admin?.id) || [];
  return (
    <div>
      <div className="flex flex-row gap-x-2 justify-end py-3">
        <div
          className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
        >
          <AddAdminSidebar
            setSidebar={setSidebar}
            sidebar={sidebar}
            orgAdminIds={orgAdminIds}
          />
        </div>
        <div
          className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${editSidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
        >
          <EditOrgSidebar
            setEditSidebar={setEditSidebar}
            selectedOrg={selectedOrg}
          />
        </div>

        {sidebar && (
          <div
            onClick={() => setSidebar(false)}
            className="fixed inset-0 bg-black bg-opacity-30 z-30"
          ></div>
        )}
        {editSidebar && (
          <div
            onClick={() => setEditSidebar(false)}
            className="fixed inset-0 bg-black bg-opacity-30 z-30"
          ></div>
        )}
        <button
          onClick={() => setSidebar(true)}
          className="text-primary font-medium underline text-sm"
        >
          {t('adminsManagement.createOrgBtn')}
        </button>
      </div>
      <DeleteTeamModal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        orgId={selectedOrg}
        teamId={null}
      />
      <Card className="px-0 pt-0">
        <Table className="mt-0">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell className="text-accent">
                {t('adminsManagement.organizationHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('adminsManagement.statusHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('adminsManagement.adminHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('adminsManagement.numberOfTeamsHeader')}
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="border-[1px]">
            {/* @ts-ignore */}
            {testData?.organizations?.map((item) => (
              <>
                <TableRow>
                  <TableCell className="text-accent">{item?.name}</TableCell>
                  <TableCell className="text-accent">
                    {item?.access?.manage === true ? (
                      <Badge className="bg-transparent border-accent border-[1px]">
                        <div className="flex flex-row items-center gap-x-1">
                          <TbPointFilled size={15} className="text-secondary" />
                          <span className="font-normal text-accent">
                            {t('adminsManagement.activeLabel')}
                          </span>
                        </div>
                      </Badge>
                    ) : (
                      <Badge className="bg-transparent border-accent border-[1px]">
                        <div className="flex flex-row items-center gap-x-1">
                          <TbPointFilled size={15} className="text-red-500" />
                          <span className="font-normal text-accent">
                            {t('adminsManagement.inactiveLabel')}
                          </span>
                        </div>
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-accent">
                    <div className="flex flex-row gap-x-2 items-center">
                      <div className="flex flex-row">
                        <div>
                          <div className="text-accent font-medium">
                            {item?.organization_admin?.firstName}{' '}
                            {item?.organization_admin?.lastName}
                          </div>
                          <div className="text-gray-500">
                            {item?.organization_admin?.email}
                          </div>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="space-x-1">
                    {item?.subGroupCount}
                  </TableCell>
                  <TableCell className="space-x-4">
                    <button
                      disabled={true}
                      onClick={() => {
                        setIsOpen(true);
                        setSelectedOrg(item?.id);
                      }}
                      className="px-2 py-1 font-semibold text-accent "
                    >
                      {1 && !t('adminsManagement.deleteBtn')}
                    </button>
                    <button className="px-2 py-1 font-semibold text-primary">
                      <Link href={`/organizations/${item?.id}`}>
                        {t('adminsManagement.viewBtn')}
                      </Link>
                    </button>
                    <button
                      onClick={() => {
                        setEditSidebar(true);
                        setSelectedOrg(item?.id);
                      }}
                      className="px-2 py-1 font-semibold text-accent"
                    >
                      {t('adminsManagement.edit')}
                    </button>
                  </TableCell>
                </TableRow>
              </>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Card className="my-2">
        <div className="text-xl  text-accent font-semibold my-3">
          {t('OrgMap.title')}
        </div>
        <div className="">
          <OrganizationsMap />
        </div>
      </Card>
    </div>
  );
}
