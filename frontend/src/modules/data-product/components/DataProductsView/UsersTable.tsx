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
    return <></>;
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
