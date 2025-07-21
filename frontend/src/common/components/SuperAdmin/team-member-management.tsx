import type {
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
import { type Dispatch, type SetStateAction, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, HelpCircle, Trash2 } from 'lucide-react';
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

      <Card className="px-0 pt-0 shadow-lg border border-gray-100 rounded-xl overflow-hidden">
        <div className="p-6 bg-primary/5 border-b border-gray-100">
          <div className="flex items-center gap-x-3">
            <h1 className="text-xl font-bold text-primary">
              {t('organizationDetails.teamMembersLabel')}
            </h1>
            <Badge className="bg-primary/10 border-primary/20 border text-primary font-medium">
              {data?.members.length} {t('organizationDetails.usersHeader')}
            </Badge>
          </div>
        </div>

        <Table className="mt-0">
          <TableHead>
            <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100">
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('teamDetails.nameLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                <div className="flex items-center gap-x-2">
                  {t('teamDetails.statusLabel')}
                  <ChevronDown size={16} className="text-gray-500" />
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                <div className="flex items-center gap-x-2">
                  {t('teamDetails.roleLabel')}
                  <HelpCircle size={16} className="text-gray-500" />
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('teamDetails.emailLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                {t('teamDetails.teamsLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-gray-800 font-semibold">
                Actions
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data?.members.map((item, index) => (
              <TableRow
                key={item.id}
                className={`hover:bg-gray-50 transition-colors duration-150 ${
                  index % 2 === 0 ? 'bg-white' : 'bg-gray-25'
                }`}
              >
                <TableCell>
                  <div className="flex items-center gap-x-3">
                    <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center text-white font-semibold text-sm">
                      {item.firstName?.charAt(0) ||
                        item.username?.charAt(0) ||
                        'U'}
                    </div>
                    <div>
                      <div className="font-medium text-gray-800">
                        {item.firstName} {item.lastName}
                      </div>
                      <div className="text-gray-500 text-sm">
                        @{item.username}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {item.enabled === true ? (
                    <Badge className="bg-green-50 border-green-200 border text-green-700">
                      <div className="flex items-center gap-x-2">
                        <TbPointFilled size={12} className="text-green-500" />
                        <span className="font-medium text-sm">
                          {t('adminsManagement.activeLabel')}
                        </span>
                      </div>
                    </Badge>
                  ) : (
                    <Badge className="bg-red-50 border-red-200 border text-red-700">
                      <div className="flex items-center gap-x-2">
                        <TbPointFilled size={12} className="text-red-500" />
                        <span className="font-medium text-sm">
                          {t('adminsManagement.inactiveLabel')}
                        </span>
                      </div>
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                    {item.realm_roles[0].name}
                  </span>
                </TableCell>
                <TableCell className="text-gray-800">{item.email}</TableCell>
                <TableCell className="text-gray-600 text-sm">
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
                <TableCell>
                  {/* Hide delete icon if teamAdmin equals "firstName lastName" */}
                  {teamAdmin !== `${item.firstName} ${item.lastName}` && (
                    <button
                      onClick={() => {
                        setSelectedUserId(item.id);
                        setSidebar((prevState) => ({
                          ...prevState,
                          deleteMember: true,
                        }));
                      }}
                      className="inline-flex items-center p-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all duration-150"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
