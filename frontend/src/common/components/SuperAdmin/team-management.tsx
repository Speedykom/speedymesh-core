import type { OrganizationResponse } from '@/modules/admin/interface';
import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Plus, Edit3, Eye, Trash2 } from 'lucide-react';
import DeleteTeamModal from './delete-team';
import { useState, useEffect } from 'react';
import AddTeam from './sidebars/add-team';
import EditTeam from './sidebars/edit-team';
import Link from 'next/link';

export default function TeamManagement({
  teams,
  organization_name,
}: {
  teams: OrganizationResponse['teams'];
  organization_name: OrganizationResponse['organization_name'];
}) {
  const { t } = useTranslation();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [addTeamSidebar, setAddTeamSidebar] = useState<boolean>(false);
  const [editSidebar, setEditSidebar] = useState<boolean>(false);

  useEffect(() => {
    if (addTeamSidebar || editSidebar) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [addTeamSidebar, editSidebar]);

  return (
    <div className="relative">
      <div className="flex flex-row gap-x-4 justify-between items-center py-4 mb-6">
        <h2 className="text-2xl font-bold text-primary">Team Management</h2>
        <button
          onClick={() => setAddTeamSidebar(true)}
          className="inline-flex items-center px-4 py-2 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-all duration-200 shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        >
          <Plus size={16} className="mr-2" />
          {t('organizationDetails.addTeamBtn')}
        </button>
      </div>

      <div
        className={`fixed inset-y-0 right-0 z-[10001] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
          addTeamSidebar ? 'translate-x-0 w-96' : 'translate-x-full w-0'
        }`}
      >
        <div className="h-full overflow-y-auto">
          <AddTeam
            isOpen={addTeamSidebar}
            onClose={() => setAddTeamSidebar(false)}
            organization_name={organization_name}
          />
        </div>
      </div>

      <div
        className={`fixed inset-y-0 right-0 z-[10001] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
          editSidebar ? 'translate-x-0 w-96' : 'translate-x-full w-0'
        }`}
      >
        <div className="h-full overflow-y-auto">
          <EditTeam
            isOpen={editSidebar}
            onClose={() => setEditSidebar(false)}
            selectedTeam={teamId}
          />
        </div>
      </div>

      {addTeamSidebar && (
        <div
          onClick={() => setAddTeamSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-50 z-[10000] transition-opacity duration-300"
        />
      )}

      {editSidebar && (
        <div
          onClick={() => setEditSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-50 z-[10000] transition-opacity duration-300"
        />
      )}

      <DeleteTeamModal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        teamId={teamId}
        orgId={null}
      />

      <Card className="px-0 pt-0 shadow-lg border border-gray-100 rounded-xl overflow-hidden">
        <Table className="mt-0">
          <TableHead>
            <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100">
              <TableHeaderCell className="text-gray-800 font-semibold">
                <div className="flex items-center gap-x-2">
                  {t('organizationDetails.teamHeader')}
                  <ChevronDown size={16} className="text-gray-500" />
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('teamDetails.teamAdminLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                Actions
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="border-[1px]">
            {teams.map((item, index) => (
              <TableRow
                key={item.id}
                className={`hover:bg-gray-50 transition-colors duration-150 ${
                  index % 2 === 0 ? 'bg-white' : 'bg-gray-25'
                }`}
              >
                <TableCell>
                  <div className="flex items-center gap-x-3">
                    <div className="font-semibold text-gray-800 max-w-[200px]">
                      {item.name}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-x-3">
                    <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center text-white font-semibold text-sm">
                      {item.attributes?.team_admin?.[0]?.[0] || 'U'}
                    </div>
                    <div>
                      <div className="font-medium text-gray-800">
                        {item.attributes?.team_admin?.[0]
                          ? `${item.attributes.team_admin[0].split(' ')[0]} ${item.attributes.team_admin[0].split(' ')[1] ?? ''}`.trim()
                          : '—'}
                      </div>
                      <div className="text-gray-500 text-sm">
                        {item.attributes?.team_admin?.[1]
                          ? `@${item.attributes.team_admin[1]}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setIsOpen(true);
                        setTeamId(item?.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all duration-150"
                    >
                      <Trash2 size={14} className="mr-1" />
                      {t('organizationDetails.deleteBtn')}
                    </button>
                    <Link
                      href={`/organizations/users/${item.id}/`}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-primary hover:text-primary/80 hover:bg-primary/10 rounded-lg transition-all duration-150"
                    >
                      <Eye size={14} className="mr-1" />
                      {t('organizationDetails.viewBtn')}
                    </Link>
                    <button
                      onClick={() => {
                        setEditSidebar(true);
                        setTeamId(item?.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-700 hover:bg-gray-50 rounded-lg transition-all duration-150"
                    >
                      <Edit3 size={14} className="mr-1" />
                      {t('dataContract.editDataContract.editButton')}
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
