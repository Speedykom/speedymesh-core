import { useGetDataProductUsersQuery } from '@/modules/data-product/data-product';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';

interface DataProductUserInstance {
  username: string;
  permissions: string[];
  user_teams: string[];
  user_organizations: string[];
}

export default function UsersTable() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading } = useGetDataProductUsersQuery({
    dp_id: router.query.id,
  });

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
                {t('dataProductsGovernance.usersAccessRightsFeature')}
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
                <TableCell className="text-xs">
                  {user.permissions.join(', ')}
                </TableCell>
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
