import {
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
import { useEffect } from 'react';

const mightBeActiveAdmin = (user: { realm_role?: string[] }): boolean => {
  if (!user.realm_role || !Array.isArray(user.realm_role)) {
    return false;
  }

  const roles = user.realm_role;
  const isTeamAdmin = roles.includes('team_admin');
  const isOrgAdmin = roles.includes('organization_admin');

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

  useEffect(() => {
    if (sidebar) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
  }, [sidebar]);

  return (
    <div className="">
      {sidebar && (
        <div
          onClick={() => setSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-30 z-30"
        ></div>
      )}
      <div
        className={`fixed top-0 right-0 z-40 h-screen bg-white shadow-lg transition-transform duration-300 ease-in-out ${
          sidebar ? 'w-[340px] translate-x-0' : 'w-0 translate-x-full'
        }`}
      >
        {' '}
        <div className="h-full overflow-y-auto">
          <CreateUserSidebar setSidebar={setSidebar} sidebar={sidebar} /> {' '}
        </div>
      </div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <p className="my-2 text-gray-600 text-base md:text-xl">
            {t('user.viewAndManage')}
          </p>
        </div>
        <Button
          className="bg-primary text-white border-0"
          onClick={() => {
            setSidebar(true);
          }}
        >
          {t('user.newUser')}
        </Button>
      </nav>
      <div>
        <div className="overflow-hidden rounded-lg">
          <Table className="text-sm">
            <TableHead>
              <TableRow className="bg-gray-100 rounded-md">
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.fullName')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.username')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.email')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.status')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.userRole')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 text-gray-700">
                  {t('user.actions')}
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {currentUsers.map((user, index) => (
                <TableRow
                  key={user.id}
                  className={`transition-all duration-150 hover:bg-gray-50 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}
                >
                  <TableCell className="font-medium text-gray-900 whitespace-nowrap">
                    {user.firstName} {user.lastName}
                  </TableCell>
                  <TableCell className="text-gray-600 whitespace-nowrap">
                    {user.username}
                  </TableCell>
                  <TableCell className="text-gray-600 whitespace-nowrap">
                    <div className="flex items-center">
                      {user.email}
                      {user.emailVerified ? (
                        <span className="ml-2 text-green-600 text-xs">✓</span>
                      ) : (
                        <span className="ml-2 text-red-600 text-xs">✗</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {user.enabled ? (
                      <span className="px-2 py-0.5 inline-block rounded-full text-xs font-medium bg-green-100 text-green-700">
                        {t('user.active')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 inline-block rounded-full text-xs font-medium bg-red-100 text-red-700">
                        t('user.disabled')
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-gray-600 whitespace-nowrap">
                    <div className="flex flex-wrap gap-1">
                      {user.realm_role?.map((role, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700 font-medium"
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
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
                          user.enabled && mightBeActiveAdmin(user)
                            ? t('userModal.mightBeActiveAdmin')
                            : user.enabled
                              ? t('userModal.disable.disableUser')
                              : t('userModal.enable.enableUser')
                        }
                      >
                        {user.enabled
                          ? t('buttons.disable')
                          : t('buttons.enable')}
                      </Button>
                      <Button
                        size="xs"
                        variant="light"
                        color="red"
                        onClick={() => handleDeleteClick(user.id)}
                        title={
                          mightBeActiveAdmin(user)
                            ? t('userModal.mightBeActiveAdmin')
                            : t('buttons.delete')
                        }
                      >
                        {t('buttons.delete')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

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
              {t('pagination.prev')}
            </Button>
            <Text className="flex items-center">
              {t('pagination.page')} {currentPage} {t('pagination.of')}{' '}
              {totalPages}
            </Text>
            <Button
              size="sm"
              variant="secondary"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(currentPage + 1)}
              className="hover:bg-gray-100 hover:text-gray-900"
            >
              {t('pagination.next')}
            </Button>
          </Flex>
        )}
      </div>
    </div>
  );
};
