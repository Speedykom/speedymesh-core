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
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { TbPointFilled } from 'react-icons/tb';
import { Plus, Edit3, Eye, Trash2 } from 'lucide-react';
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

  useEffect(() => {
    if (sidebar || editSidebar) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [sidebar, editSidebar]);

  return (
    <div className="relative">
      <div className="flex flex-row gap-x-4 justify-end py-4">
        <button
          onClick={() => setSidebar(true)}
          className="inline-flex items-center px-4 py-2 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-all duration-200 shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        >
          <Plus size={16} className="mr-2" />
          {t('adminsManagement.createOrgBtn')}
        </button>

        <div
          className={`fixed inset-y-0 right-0 z-[60] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
            sidebar ? 'translate-x-0 w-96' : 'translate-x-full w-0'
          }`}
        >
          <div className="h-full overflow-y-auto">
            <AddAdminSidebar
              setSidebar={setSidebar}
              sidebar={sidebar}
              orgAdminIds={orgAdminIds}
            />
          </div>
        </div>

        <div
          className={`fixed inset-y-0 right-0 z-[60] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
            editSidebar ? 'translate-x-0 w-96' : 'translate-x-full w-0'
          }`}
        >
          <div className="h-full overflow-y-auto">
            <EditOrgSidebar
              setEditSidebar={setEditSidebar}
              sidebar={editSidebar}
              selectedOrg={selectedOrg}
            />
          </div>
        </div>

        {sidebar && (
          <div
            onClick={() => setSidebar(false)}
            className="fixed inset-0 bg-black bg-opacity-50 z-[55] transition-opacity duration-300"
          />
        )}

        {editSidebar && (
          <div
            onClick={() => setEditSidebar(false)}
            className="fixed inset-0 bg-black bg-opacity-50 z-[55] transition-opacity duration-300"
          />
        )}
      </div>
      <DeleteTeamModal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        orgId={selectedOrg}
        teamId={null}
      />

      <Card className="px-0 pt-0 shadow-lg border border-gray-100 rounded-xl overflow-hidden">
        <Table className="mt-0">
          <TableHead className="">
            <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100">
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('adminsManagement.organizationHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('adminsManagement.statusHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('adminsManagement.adminHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('adminsManagement.numberOfTeamsHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                Actions
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="border-[1px]">
            {testData?.organizations?.map((item, index) => (
              <TableRow
                key={item?.id}
                className={`hover:bg-gray-50 transition-colors duration-150 ${
                  index % 2 === 0 ? 'bg-white' : 'bg-gray-25'
                }`}
              >
                <TableCell className="text-gray-800 font-medium">
                  {item?.name}
                </TableCell>
                <TableCell className="text-gray-800">
                  {item?.access?.manage === true ? (
                    <Badge className="bg-green-50 border-green-200 border-[1px] text-green-700">
                      <div className="flex flex-row items-center gap-x-2">
                        <TbPointFilled size={12} className="text-green-500" />
                        <span className="font-medium text-sm">
                          {t('adminsManagement.activeLabel')}
                        </span>
                      </div>
                    </Badge>
                  ) : (
                    <Badge className="bg-red-50 border-red-200 border-[1px] text-red-700">
                      <div className="flex flex-row items-center gap-x-2">
                        <TbPointFilled size={12} className="text-red-500" />
                        <span className="font-medium text-sm">
                          {t('adminsManagement.inactiveLabel')}
                        </span>
                      </div>
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-gray-800">
                  <div className="flex flex-row gap-x-3 items-center">
                    <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-white font-semibold text-sm">
                      {item?.organization_admin?.firstName?.charAt(0) || 'A'}
                    </div>
                    <div>
                      <div className="text-gray-800 font-medium">
                        {item?.organization_admin?.firstName}{' '}
                        {item?.organization_admin?.lastName}
                      </div>
                      <div className="text-gray-500 text-sm">
                        {item?.organization_admin?.email}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-gray-800 font-medium">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                    {item?.subGroupCount} {t('adminsManagement.teamsLabel')}
                  </span>
                </TableCell>
                <TableCell className="space-x-2">
                  <div className="flex items-center gap-2">
                    <button
                      disabled={true}
                      onClick={() => {
                        setIsOpen(true);
                        setSelectedOrg(item?.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Trash2 size={14} className="mr-1" />
                      {/* {t('adminsManagement.deleteBtn')} */}
                    </button>
                    <Link
                      href={`/organizations/${item?.id}`}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-primary hover:text-primary/80 hover:bg-primary/10 rounded-lg transition-all duration-150"
                    >
                      <Eye size={14} className="mr-1" />
                      {t('adminsManagement.viewBtn')}
                    </Link>
                    <button
                      onClick={() => {
                        setEditSidebar(true);
                        setSelectedOrg(item?.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-700 hover:bg-gray-50 rounded-lg transition-all duration-150"
                    >
                      <Edit3 size={14} className="mr-1" />
                      {t('adminsManagement.edit')}
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card className="my-6 shadow-lg border border-gray-100 rounded-xl overflow-hidden">
        <div className="p-6 bg-primary/5 border-b border-gray-100">
          <h3 className="text-xl font-bold text-primary">
            {t('OrgMap.title')}
          </h3>
          <p className="text-gray-600 text-sm mt-1">
            {t('OrgMap.geographicDistribution')}
          </p>
        </div>
        <div className="p-6">
          <OrganizationsMap />
        </div>
      </Card>
    </div>
  );
}
