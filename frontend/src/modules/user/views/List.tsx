import {
  Card,
  Table,
  Button,
  TableBody,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableCell,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { useListAccountsQuery } from '@/modules/admin/admin';

export const UserList = () => {
  const router = useRouter();
  const { t } = useTranslation();
  const { data } = useListAccountsQuery();

  return (
    <div className="">
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('appAccounts')}</h2>
          <p className="my-2 text-gray-600">{t('viewAndManage')}</p>
        </div>
        <Button
          className="bg-primary text-white border-0"
          onClick={() => router.push('/users/add')}
        >
          {t('newUser')}
        </Button>
      </nav>
      <div>
        <Card className="bg-white">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>{t('fullName')}</TableHeaderCell>
                <TableHeaderCell>{t('username')}</TableHeaderCell>
                <TableHeaderCell>{t('email')}</TableHeaderCell>
                <TableHeaderCell>{t('status')}</TableHeaderCell>
                <TableHeaderCell>{t('user.userRole')}</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data?.users?.map((user) => (
                <TableRow key={user.id} className="hover:bg-gray-50">
                  <TableCell className="whitespace-nowrap text-sm font-medium text-gray-900">
                    {user.firstName} {user.lastName}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-gray-500">
                    {user.username}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-gray-500">
                    {user.email}
                    {user.emailVerified ? (
                      <span className="ml-2 text-green-600 text-xs">✓</span>
                    ) : (
                      <span className="ml-2 text-red-600 text-xs">✗</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {user.enabled ? (
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">
                        Active
                      </span>
                    ) : (
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">
                        Disabled
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-gray-500">
                    {user.realm_role &&
                      user.realm_role.map((role, index) => (
                        <span
                          key={index}
                          className="px-2 py-1 mr-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800"
                        >
                          {role}
                        </span>
                      ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>{' '}
    </div>
  );
};
