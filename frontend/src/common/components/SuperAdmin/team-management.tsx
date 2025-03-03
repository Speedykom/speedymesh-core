import { OrganizationResponse } from '@/modules/admin/interface';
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
import { IoArrowDown } from 'react-icons/io5';
import DeleteTeamModal from './delete-team';
import { useState } from 'react';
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

  return (
    <div>
      <div className="flex flex-row gap-x-2 justify-end py-3">
        <div
          className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${addTeamSidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
        >
          <AddTeam
            setSidebar={setAddTeamSidebar}
            organization_name={organization_name}
          />
        </div>
        <div
          className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${editSidebar ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
        >
          <EditTeam setEditSidebar={setEditSidebar} selectedTeam={teamId} />
        </div>

        {addTeamSidebar && (
          <div
            onClick={() => setAddTeamSidebar(false)}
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
          onClick={() => setAddTeamSidebar(true)}
          className="text-primary font-medium underline text-sm"
        >
          {t('organizationDetails.addTeamBtn')}
        </button>
      </div>
      <DeleteTeamModal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        teamId={teamId}
        orgId={null}
      />
      <Card className="px-0 pb-6 pt-0">
        <Table className="mt-0">
          <TableHead className="">
            <TableRow className="bg-gray-100 ">
              <TableHeaderCell className="pr-60">
                <div className="flex flex-row gap-x-2 items-center">
                  <div className="text-accent flex items-center gap-x-1">
                    {t('organizationDetails.teamHeader')}{' '}
                    <IoArrowDown size={17} />
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-black">
                {t('teamDetails.teamAdminLabel')}
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="border-[1px]">
            {teams.map((item) => (
              <>
                <TableRow>
                  <TableCell>
                    <div className="flex items-center gap-x-2 font-semibold text-sm text-accent max-w-[200px]">
                      {item.name}
                    </div>
                  </TableCell>
                  <TableHeaderCell>
                    <p className="text-black">
                      {item.attributes.team_admin[0]}
                    </p>
                  </TableHeaderCell>
                  <TableCell>
                    <button
                      onClick={() => {
                        setIsOpen(true);
                        setTeamId(item?.id);
                      }}
                      className="px-2 py-1 font-semibold text-accent"
                    >
                      {t('organizationDetails.deleteBtn')}
                    </button>
                    <button className="px-2 py-1 font-semibold text-primary">
                      <Link href={`/organizations/users/${item.id}/`}>
                        {t('organizationDetails.viewBtn')}
                      </Link>
                    </button>
                    <button
                      onClick={() => {
                        setEditSidebar(true);
                        setTeamId(item?.id);
                      }}
                      className="px-2 py-1 font-semibold text-black"
                    >
                      {t('dataContract.editDataContract.editButton')}
                    </button>
                  </TableCell>
                </TableRow>
              </>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
