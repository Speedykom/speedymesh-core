import {
  Card,
  Table,
  Button,
  TableBody,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableCell,
  Flex,
  Text,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useListAccountsQuery } from '@/modules/admin/admin';
import { useState } from 'react';
import { CreateUserSidebar } from './addUserSidebar';
import { DeleteUserModal } from './DeleteUserModal';
import { DisableUserModal } from './DisableUserModal';
import { EnableUserModal } from './EnableUserModal';
import { Dialog } from '@headlessui/react';

// Helper function to check if user is an active admin based on roles
const isActiveAdmin = (user: { realm_role?: string[] }): boolean => {
  if (!user.realm_role || !Array.isArray(user.realm_role)) {
    return false;
  }

  const roles = user.realm_role;
  const isTeamAdmin = roles.includes('team_admin');
  const isOrgAdmin = roles.includes('organization_admin');

  // For team admins and org admins, we assume they're active if they have the role
  // The backend will still do the proper validation to check actual assignments
  return isTeamAdmin || isOrgAdmin;
};

export const UserList = () => {
  const { t } = useTranslation();
  const { data, refetch } = useListAccountsQuery();
  const [sidebar, setSidebar] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const usersPerPage = 10;
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDisableModalOpen, setIsDisableModalOpen] = useState(false);
  const [isEnableModalOpen, setIsEnableModalOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Calculate pagination
  const totalUsers = data?.users?.length || 0;
  const totalPages = Math.ceil(totalUsers / usersPerPage);
  const indexOfLastUser = currentPage * usersPerPage;
  const indexOfFirstUser = indexOfLastUser - usersPerPage;
  const currentUsers =
    data?.users?.slice(indexOfFirstUser, indexOfLastUser) || [];

  const handleDisableClick = (userId: string) => {
    setSelectedUserId(userId);
    setIsDisableModalOpen(true);
  };

  const handleDisableSuccess = async () => {
    // Manually refetch the data after successful disabling
    await refetch();
  };

  const handleEnableClick = (id: string) => {
    setSelectedUserId(id);
    setIsEnableModalOpen(true);
  };

  const handleEnableSuccess = async () => {
    // Manually refetch the data after successful enabling
    await refetch();
  };

  const handleDeleteClick = (userId: string) => {
    setSelectedUserId(userId);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteSuccess = async () => {
    // Manually refetch the data after successful deletion
    await refetch();
    // If we're on the last page and it becomes empty after deletion, go to previous page
    if (currentUsers.length === 1 && currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  return (
    <div className="">
      {sidebar && (
        <div
          onClick={() => setSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-30 z-30"
        ></div>
      )}
      <div
        className={`overflow-y-auto bg-white fixed top-16 right-0 bottom-0 z-40 transform transition-all duration-300 ease-in-out ${
          sidebar ? 'w-[340px] translate-x-0' : 'w-0 translate-x-full'
        }`}
      >
        <div className="h-full">
          <CreateUserSidebar setSidebar={setSidebar} />
        </div>
      </div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('appAccounts')}</h2>
          <p className="my-2 text-gray-600">{t('viewAndManage')}</p>
        </div>
        <Button
          className="bg-primary text-white border-0"
          onClick={() => {
            setSidebar(true);
          }}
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
                <TableHeaderCell>{t('actions')}</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {currentUsers.map((user) => (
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
                  <TableCell className="whitespace-nowrap text-sm text-gray-500">
                    <div className="flex space-x-2">
                      <Button
                        size="xs"
                        variant="light"
                        color={user.enabled ? 'orange' : 'green'}
                        onClick={() =>
                          user.enabled
                            ? handleDisableClick(user.id)
                            : handleEnableClick(user.id)
                        }
                        title={
                          user.enabled && isActiveAdmin(user)
                            ? 'Cannot disable active admin'
                            : user.enabled
                              ? t('disableUser')
                              : t('enableUser')
                        }
                        disabled={user.enabled && isActiveAdmin(user)}
                      >
                        {user.enabled ? t('disable') : t('enable')}
                      </Button>
                      <Button
                        size="xs"
                        variant="light"
                        color="red"
                        onClick={() => handleDeleteClick(user.id)}
                        title={
                          isActiveAdmin(user)
                            ? 'Cannot delete active admin'
                            : t('delete')
                        }
                        disabled={isActiveAdmin(user)}
                      >
                        {t('delete')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {/* Delete Confirmation Modal */}
          <Dialog
            open={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            className="relative z-50"
          >
            <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
            <div className="fixed inset-0 flex items-center justify-center p-4">
              <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
                <DeleteUserModal
                  userId={selectedUserId || ''}
                  onClose={() => setIsDeleteModalOpen(false)}
                  onSuccess={handleDeleteSuccess}
                />
              </Dialog.Panel>
            </div>
          </Dialog>

          {/* Disable Confirmation Modal */}
          <Dialog
            open={isDisableModalOpen}
            onClose={() => setIsDisableModalOpen(false)}
            className="relative z-50"
          >
            <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
            <div className="fixed inset-0 flex items-center justify-center p-4">
              <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
                <DisableUserModal
                  userId={selectedUserId || ''}
                  onClose={() => setIsDisableModalOpen(false)}
                  onSuccess={handleDisableSuccess}
                />
              </Dialog.Panel>
            </div>
          </Dialog>
          <Dialog
            open={isEnableModalOpen}
            onClose={() => setIsEnableModalOpen(false)}
            className="relative z-50"
          >
            <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
            <div className="fixed inset-0 flex items-center justify-center p-4">
              <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
                <EnableUserModal
                  userId={selectedUserId || ''}
                  onClose={() => setIsEnableModalOpen(false)}
                  onSuccess={handleEnableSuccess}
                />
              </Dialog.Panel>
            </div>
          </Dialog>
          {/* Pagination controls */}
          {totalPages > 1 && (
            <Flex justifyContent="between" className="mt-4">
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(currentPage - 1)}
                className="hover:bg-gray-100 hover:text-gray-900"
              >
                {t('previous')}
              </Button>
              <Text className="flex items-center">
                {t('page')} {currentPage} {t('of')} {totalPages}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(currentPage + 1)}
                className="hover:bg-gray-100 hover:text-gray-900"
              >
                {t('next')}
              </Button>
            </Flex>
          )}
        </Card>
      </div>
    </div>
  );
};
