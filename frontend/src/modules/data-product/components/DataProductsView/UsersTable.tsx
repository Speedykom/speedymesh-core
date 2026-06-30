import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { ShieldOff } from 'lucide-react';

interface DataProductUserInstance {
  username: string;
  permissions: string[];
  user_teams: string[];
  user_organizations: string[];
}

interface UsersTableProps {
  data: DataProductUserInstance[] | undefined;
  isLoading: boolean;
}

export default function UsersTable({ data, isLoading }: UsersTableProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <div className="w-7 h-7 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[300px] flex items-center justify-center">
        <div className="flex flex-col items-center text-center w-[380px] px-4">
          <div className="w-20 h-20 bg-teal-50 rounded-[16px] flex items-center justify-center mb-6">
            <ShieldOff className="w-10 h-10 text-teal-600" />
          </div>
          <h3
            className="text-[22px] font-normal leading-8 text-[#1f2937] mb-3"
            style={{ letterSpacing: '-0.6px' }}
          >
            {t('dataProductsGovernance.noUsersTitle') || 'No Users With Access'}
          </h3>
          <p className="text-[14px] text-[#6b7280] leading-6">
            {t('dataProductsGovernance.noUsersDesc') ||
              'No users have been granted access to this data product yet.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-full">
      <div className="overflow-auto max-h-[250px]">
        <Table className="h-full">
          <TableHead>
            <TableRow className="p-0">
              <TableHeaderCell className="text-xs text-black font-semibold">
                {t('dataProductsGovernance.usersNameFeature')}
              </TableHeaderCell>
              <TableHeaderCell className="text-xs text-black font-semibold">
                {t('dataProductsGovernance.usersAccessRightFeature')}
              </TableHeaderCell>
              <TableHeaderCell className="text-xs text-black font-semibold">
                {t('dataProductsGovernance.usersTeamsFeature')}
              </TableHeaderCell>
              <TableHeaderCell className="text-xs text-black font-semibold">
                {t('dataProductsGovernance.usersOrganizationsFeature')}
              </TableHeaderCell>
            </TableRow>
          </TableHead>

          <TableBody className="overflow-y-scroll">
            {data?.map((user: DataProductUserInstance, k: number) => (
              <TableRow key={k}>
                <TableCell className="flex gap-x-2 text-xs items-center">
                  <Image
                    src="/dummy-prp/p1.png"
                    alt="idk"
                    width={17}
                    height={17}
                    priority
                    className="rounded-full"
                  />{' '}
                  {user.username}
                </TableCell>
                <TableCell className="text-xs">{user.permissions[0]}</TableCell>
                <TableCell className="text-xs">
                  {user.user_teams.join(', ')}
                </TableCell>
                <TableCell className="text-xs">
                  {user.user_organizations.join(', ')}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
