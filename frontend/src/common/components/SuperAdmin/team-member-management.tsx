import {
  TeamMemberOfTeamAdminResponse,
  TeamMemberResponse,
} from '@/modules/admin/interface';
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
import React, { Dispatch, SetStateAction, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AiOutlineQuestionCircle } from 'react-icons/ai';
import { IoArrowDown } from 'react-icons/io5';
import { RiDeleteBin6Line } from 'react-icons/ri';
import { TbPointFilled } from 'react-icons/tb';
import DeleteUserDialog from './delete-user';

export default function TeamMemberManagement({
  setSidebar,
  sidebar,
  data,
  teamAdmin,
}: {
  setSidebar: Dispatch<
    SetStateAction<{
      addMember: boolean;
      deleteMember: boolean;
      editTeamMember: boolean;
    }>
  >;
  data: TeamMemberResponse | TeamMemberOfTeamAdminResponse;
  sidebar: {
    addMember: boolean;
    deleteMember: boolean;
    editTeamMember: boolean;
  };
  teamAdmin: string;
}) {
  const { t } = useTranslation();
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  return (
    <div>
      <DeleteUserDialog
        isOpen={sidebar.deleteMember}
        setSidebar={setSidebar}
        userId={selectedUserId}
        teamId={data?.team?.id}
      />
      <Card className="px-0 py-6">
        <div className="flex gap-x-2 px-4">
          <h1 className="font-semibold text-xl text-accent">
            {t('organizationDetails.teamMembersLabel')}
          </h1>
          <Badge className="font-normal bg-[#F9F5FF] border-[#E4E7EC] border-[1px] text-[#6941C6] ">
            {data?.members.length} {t('organizationDetails.usersHeader')}
          </Badge>
        </div>
        <Table className="mt-5">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell>
                <div className="flex flex-row gap-x-2 items-center">
                  <div className="text-accent">
                    {t('teamDetails.nameLabel')}
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell>
                <div className="text-accent flex items-center gap-x-1">
                  {t('teamDetails.statusLabel')} <IoArrowDown size={17} />
                </div>
              </TableHeaderCell>
              <TableHeaderCell>
                <div className="text-accent flex items-center gap-x-1">
                  {t('teamDetails.roleLabel')}{' '}
                  <AiOutlineQuestionCircle size={17} />
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('teamDetails.emailLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('teamDetails.teamsLabel')}
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data?.members.map((item) => (
              <>
                <TableRow>
                  <TableCell>
                    <div className="flex flex-row gap-x-2 items-center">
                      <div className="flex flex-row gap-x-2 items-center">
                        <div>
                          <div className="text-accent font-medium">
                            {item.firstName} {item.lastName}
                          </div>
                          <div className="text-gray-500">@{item.username}</div>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-accent">
                    {item.enabled === true ? (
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
                    {item.realm_roles[0].name}
                  </TableCell>
                  <TableCell className="text-accent">{item.email}</TableCell>
                  <TableCell className="text-accent">
                    {new Date(item?.createdTimestamp)
                      .toLocaleString('en-US', {
                        month: '2-digit',
                        day: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      })
                      .replace(',', '')}
                  </TableCell>
                  <TableCell className="space-x-2 flex flex-row">
                    {/* Hide delete icon if teamAdmin equals "firstName lastName" */}
                    {teamAdmin !== `${item.firstName} ${item.lastName}` && (
                      <RiDeleteBin6Line
                        onClick={() => {
                          setSelectedUserId(item.id);
                          setSidebar((prevState) => ({
                            ...prevState,
                            deleteMember: true,
                          }));
                        }}
                        size={27}
                        className="text-gray-500 cursor-pointer"
                      />
                    )}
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
