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
import PageHeading from '@/common/components/ui/PageHeading';
import { useState, useEffect, useMemo } from 'react';
import { CreateUserSidebar } from './addUserSidebar';
import { DeleteUserModal } from './DeleteUserModal';
import { DisableUserModal } from './DisableUserModal';
import { EnableUserModal } from './EnableUserModal';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { Avatar } from '@/common/components/ui/Avatar';
import {
  Search,
  Filter,
  ChevronDown,
  X,
  Users,
  Activity,
  Crown,
  Building2,
  UserCheck,
  User,
  CheckCircle,
  XCircle,
  Loader2,
  Trash2,
  UserX,
} from 'lucide-react';

const mightBeActiveAdmin = (user: { realm_role?: string[] }): boolean => {
  if (!user.realm_role || !Array.isArray(user.realm_role)) return false;
  const roles = user.realm_role;
  return roles.includes('team_admin') || roles.includes('organization_admin');
};

const isSuperAdmin = (user: { realm_role?: string[] }): boolean => {
  if (!user.realm_role || !Array.isArray(user.realm_role)) return false;
  return user.realm_role.includes('super_admin');
};

const getUserTypeIcon = (roles: string[] | undefined) => {
  if (!roles || !Array.isArray(roles))
    return <User className="h-4 w-4 text-gray-500" />;
  if (roles.includes('super_admin'))
    return <Crown className="h-4 w-4 text-purple-600" />;
  if (roles.includes('organization_admin'))
    return <Building2 className="h-4 w-4 text-blue-600" />;
  if (roles.includes('team_admin'))
    return <UserCheck className="h-4 w-4 text-green-600" />;
  return <User className="h-4 w-4 text-gray-500" />;
};

const getStatusIcon = (enabled: boolean) =>
  enabled ? (
    <CheckCircle className="h-4 w-4 text-green-600" />
  ) : (
    <XCircle className="h-4 w-4 text-red-600" />
  );

const useDebounce = (value: string, delay: number) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
};

export const UserList = () => {
  const { t } = useTranslation();
  const [sidebar, setSidebar] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const usersPerPage = 10;
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDisableModalOpen, setIsDisableModalOpen] = useState(false);
  const [isEnableModalOpen, setIsEnableModalOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedUserType, setSelectedUserType] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');

  const debouncedSearchQuery = useDebounce(searchQuery, 300);

  const queryParams = useMemo(() => {
    const params: { search?: string; role?: string } = {};

    if (debouncedSearchQuery.trim())
      params.search = debouncedSearchQuery.trim();
    if (selectedUserType !== 'all') params.role = selectedUserType;
    return params;
  }, [debouncedSearchQuery, selectedUserType]);

  const { data, refetch, isLoading, isFetching } =
    useListAccountsQuery(queryParams);

  const userTypeOptions = useMemo(
    () => [
      {
        value: 'all',
        label: t('usersView.userTypes.all'),
        icon: <Users className="h-4 w-4" />,
      },
      {
        value: 'super_admin',
        label: t('usersView.userTypes.superAdmin'),
        icon: <Crown className="h-4 w-4" />,
      },
      {
        value: 'organization_admin',
        label: t('usersView.userTypes.organizationAdmin'),
        icon: <Building2 className="h-4 w-4" />,
      },
      {
        value: 'team_admin',
        label: t('usersView.userTypes.teamAdmin'),
        icon: <UserCheck className="h-4 w-4" />,
      },
      {
        value: 'standard_user',
        label: t('usersView.userTypes.standardUser'),
        icon: <User className="h-4 w-4" />,
      },
    ],
    [t]
  );

  const statusOptions = useMemo(
    () => [
      {
        value: 'all',
        label: t('usersView.statusOptions.all'),
        icon: <Activity className="h-4 w-4" />,
      },
      {
        value: 'enabled',
        label: t('usersView.statusOptions.active'),
        icon: <CheckCircle className="h-4 w-4" />,
      },
      {
        value: 'disabled',
        label: t('usersView.statusOptions.disabled'),
        icon: <XCircle className="h-4 w-4" />,
      },
    ],
    [t]
  );

  const filteredUsers = useMemo(() => {
    if (!data?.users) return [];
    if (selectedStatus === 'all') return data.users;
    return data.users.filter(
      (user) => user.enabled === (selectedStatus === 'enabled')
    );
  }, [data?.users, selectedStatus]);

  const totalUsers = filteredUsers.length;
  const totalPages = Math.ceil(totalUsers / usersPerPage);
  const currentUsers = filteredUsers.slice(
    (currentPage - 1) * usersPerPage,
    currentPage * usersPerPage
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchQuery, selectedUserType, selectedStatus]);

  const handleDisableClick = (userId: string) => {
    setSelectedUserId(userId);
    setIsDisableModalOpen(true);
  };
  const handleEnableClick = (id: string) => {
    setSelectedUserId(id);
    setIsEnableModalOpen(true);
  };
  const handleDeleteClick = (userId: string) => {
    setSelectedUserId(userId);
    setIsDeleteModalOpen(true);
  };

  const handleSuccess = async (action: 'delete' | 'enable' | 'disable') => {
    // Manually refetch the data after successful deletion
    await refetch();
    // If we're on the last page and it becomes empty after deletion, go to previous page
    if (action === 'delete' && currentUsers.length === 1 && currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const clearAllFilters = () => {
    setSelectedUserType('all');
    setSelectedStatus('all');
    setSearchQuery('');
  };

  const isSearching = isFetching && debouncedSearchQuery !== searchQuery;

  return (
    <div>
      {sidebar && (
        <div
          onClick={() => setSidebar(false)}
          className="fixed inset-0 bg-black bg-opacity-30 z-[10000]"
        ></div>
      )}
      <div
        className={`overflow-y-auto bg-white fixed top-16 right-0 bottom-0 z-[10000] transform transition-transform duration-300 ease-in-out ${sidebar ? 'w-[340px] translate-x-0' : 'w-0 translate-x-full'}`}
      >
        <div className="h-full">
          <CreateUserSidebar setSidebar={setSidebar} sidebar={sidebar} />
        </div>
      </div>
      <PageHeading
        title={t('usersView.title')}
        subtitle={t('usersView.description')}
        className="mb-5 sm:items-center"
        action={
          <Button
            className="bg-primary text-white border-0"
            onClick={() => setSidebar(true)}
          >
            {t('usersView.newUserButton')}
          </Button>
        }
      />

      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mb-6"
      >
        <Card className="bg-white p-4">
          <div className="flex flex-col lg:flex-row gap-4">
            <motion.div
              className="flex-1 relative"
              whileFocus={{ scale: 1.02 }}
              transition={{ duration: 0.2 }}
            >
              <div className="relative">
                <div className="absolute left-3 top-1/2 transform -translate-y-1/2">
                  <AnimatePresence mode="wait">
                    {isSearching ? (
                      <motion.div
                        key="loading"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="search"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Search className="h-4 w-4 text-gray-400" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <input
                  type="text"
                  placeholder={t('usersView.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-sm"
                />
                {searchQuery && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </motion.button>
                )}
              </div>
            </motion.div>

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700"
            >
              <Filter className="h-4 w-4" />
              {t('usersView.filtersButton')}
              <motion.div
                animate={{ rotate: showFilters ? 180 : 0 }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown className="h-4 w-4" />
              </motion.div>
            </motion.button>
          </div>

          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="overflow-hidden"
              >
                <motion.div
                  initial={{ y: -10 }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.3, delay: 0.1 }}
                  className="pt-4 border-t border-gray-200 mt-4"
                >
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="flex-1">
                      <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-2">
                        <Users className="h-4 w-4 text-gray-500" />
                        {t('usersView.userTypeLabel')}
                      </label>
                      <div className="relative">
                        <select
                          value={selectedUserType}
                          onChange={(e) => setSelectedUserType(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-sm appearance-none bg-white"
                        >
                          {userTypeOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                      </div>
                    </div>

                    <div className="flex-1">
                      <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-2">
                        <Activity className="h-4 w-4 text-gray-500" />
                        {t('usersView.statusLabel')}
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStatus}
                          onChange={(e) => setSelectedStatus(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-sm appearance-none bg-white"
                        >
                          {statusOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                      </div>
                    </div>

                    <div className="flex items-end">
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={clearAllFilters}
                        className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 transition-colors"
                      >
                        {t('usersView.clearFiltersButton')}
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </motion.div>

      <div>
        <Card className="bg-white">
          {isLoading ? (
            <div className="flex justify-center items-center py-12">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              >
                <Loader2 className="h-8 w-8 text-blue-500" />
              </motion.div>
            </div>
          ) : (
            <>
              <div className="relative">
                {isFetching && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full overflow-hidden z-10"
                  >
                    <motion.div
                      className="h-full bg-white/30 rounded-full"
                      animate={{ x: ['-100%', '100%'] }}
                      transition={{
                        duration: 1.5,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                    />
                  </motion.div>
                )}

                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>
                        {t('usersView.table.Profile')}
                      </TableHeaderCell>
                      <TableHeaderCell>
                        {t('usersView.table.email')}
                      </TableHeaderCell>
                      <TableHeaderCell>
                        {t('usersView.table.status')}
                      </TableHeaderCell>
                      <TableHeaderCell>
                        {t('usersView.table.userRole')}
                      </TableHeaderCell>
                      <TableHeaderCell>
                        {t('usersView.table.actions')}
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    <AnimatePresence>
                      {currentUsers.map((user, index) => (
                        <motion.tr
                          key={user.id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -20 }}
                          transition={{ duration: 0.3, delay: index * 0.05 }}
                          className="hover:bg-gray-50"
                        >
                          <TableCell>
                            <div className="flex items-center gap-x-3">
                              <Avatar
                                firstName={user.firstName}
                                lastName={user.lastName}
                                name={user.username}
                                size="md"
                              />
                              <div>
                                <div className="font-medium text-gray-800">
                                  {user.firstName} {user.lastName}
                                </div>
                                <div className="text-gray-500 text-sm">
                                  @{user.username}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-gray-500">
                            {user.email}
                            {user.emailVerified ? (
                              <span className="ml-2 text-green-600 text-xs">
                                ✓
                              </span>
                            ) : (
                              <span className="ml-2 text-red-600 text-xs">
                                ✗
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <motion.div
                              initial={{ scale: 0.8, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ duration: 0.3 }}
                              className="flex items-center gap-2"
                            >
                              <motion.div
                                whileHover={{ scale: 1.1 }}
                                transition={{ duration: 0.2 }}
                              >
                                {getStatusIcon(user.enabled)}
                              </motion.div>
                              {user.enabled ? (
                                <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">
                                  {t('usersView.statusBadge.active')}
                                </span>
                              ) : (
                                <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">
                                  {t('usersView.statusBadge.disabled')}
                                </span>
                              )}
                            </motion.div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-gray-500">
                            <motion.div
                              initial={{ x: -10, opacity: 0 }}
                              animate={{ x: 0, opacity: 1 }}
                              transition={{ duration: 0.3, delay: 0.1 }}
                              className="flex items-center gap-2"
                            >
                              <motion.div
                                whileHover={{ scale: 1.1, rotate: 5 }}
                                transition={{ duration: 0.2 }}
                              >
                                {getUserTypeIcon(user.realm_role)}
                              </motion.div>
                              <div className="flex flex-wrap gap-1">
                                {user.realm_role?.map((role, roleIndex) => (
                                  <motion.span
                                    key={roleIndex}
                                    initial={{ scale: 0.8, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{
                                      duration: 0.3,
                                      delay: roleIndex * 0.1,
                                    }}
                                    whileHover={{ scale: 1.05 }}
                                    className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800"
                                  >
                                    {role}
                                  </motion.span>
                                ))}
                              </div>
                            </motion.div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-gray-500">
                            <div className="flex space-x-2">
                              <motion.div
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.95 }}
                              >
                                <Button
                                  size="xs"
                                  variant="light"
                                  disabled={isSuperAdmin(user) && user.enabled}
                                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-all duration-200 ${
                                    isSuperAdmin(user) && user.enabled
                                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                                      : user.enabled
                                        ? 'bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 hover:border-orange-300'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300'
                                  }`}
                                  onClick={() =>
                                    user.enabled
                                      ? handleDisableClick(user.id)
                                      : handleEnableClick(user.id)
                                  }
                                  title={
                                    isSuperAdmin(user) && user.enabled
                                      ? t(
                                          'usersView.actions.cannotDisableSuperAdmin'
                                        )
                                      : mightBeActiveAdmin(user)
                                        ? t(
                                            'usersView.actions.activeAdminWarning'
                                          )
                                        : user.enabled
                                          ? t(
                                              'usersView.actions.disableUserTooltip'
                                            )
                                          : t(
                                              'usersView.actions.enableUserTooltip'
                                            )
                                  }
                                >
                                  {user.enabled ? (
                                    <>
                                      <div className="flex flex-row gap-x-1 items-center">
                                        <UserX className="h-3 w-3" />
                                        {t('usersView.actions.disable')}
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <div className="flex flex-row gap-x-1 items-center">
                                        <UserCheck className="h-3 w-3" />
                                        {t('usersView.actions.enable')}
                                      </div>
                                    </>
                                  )}
                                </Button>
                              </motion.div>
                              <motion.div
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.95 }}
                              >
                                <Button
                                  size="xs"
                                  variant="light"
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 hover:border-red-300 transition-all duration-200 whitespace-nowrap"
                                  onClick={() => handleDeleteClick(user.id)}
                                  title={
                                    mightBeActiveAdmin(user)
                                      ? t(
                                          'usersView.actions.activeAdminWarning'
                                        )
                                      : t('usersView.actions.deleteUserTooltip')
                                  }
                                >
                                  <div className="flex flex-row gap-x-1 items-center">
                                    <Trash2 className="h-3 w-3" />
                                    {t('usersView.actions.delete')}
                                  </div>
                                </Button>
                              </motion.div>
                            </div>
                          </TableCell>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  </TableBody>
                </Table>
              </div>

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
            </>
          )}
        </Card>
      </div>

      <Dialog
        open={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        className="relative z-[10000]"
      >
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
            <DeleteUserModal
              userId={selectedUserId || ''}
              onClose={() => setIsDeleteModalOpen(false)}
              onSuccess={() => handleSuccess('delete')}
            />
          </Dialog.Panel>
        </div>
      </Dialog>
      <Dialog
        open={isDisableModalOpen}
        onClose={() => setIsDisableModalOpen(false)}
        className="relative z-[10000]"
      >
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
            <DisableUserModal
              userId={selectedUserId || ''}
              onClose={() => setIsDisableModalOpen(false)}
              onSuccess={() => handleSuccess('disable')}
            />
          </Dialog.Panel>
        </div>
      </Dialog>

      <Dialog
        open={isEnableModalOpen}
        onClose={() => setIsEnableModalOpen(false)}
        className="relative z-[10000]"
      >
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="mx-auto max-w-sm rounded bg-white p-6">
            <EnableUserModal
              userId={selectedUserId || ''}
              onClose={() => setIsEnableModalOpen(false)}
              onSuccess={() => handleSuccess('enable')}
            />
          </Dialog.Panel>
        </div>
      </Dialog>
    </div>
  );
};
