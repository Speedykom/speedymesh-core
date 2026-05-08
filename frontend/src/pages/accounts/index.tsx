import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/Dashboard/Layout';

const users = [
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'john.doe@example.com',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
];

const UserIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const BanIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <path d="m4.9 4.9 14.2 14.2" />
  </svg>
);

const TrashIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <line x1="10" x2="10" y1="11" y2="17" />
    <line x1="14" x2="14" y1="11" y2="17" />
  </svg>
);

const RoleBadge = ({ label }: { label: string }) => (
  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#a7f3d0] bg-[#ecfdf5] text-[#10b981] text-[13px] font-medium whitespace-nowrap">
    <UserIcon />
    {label}
  </span>
);

const StatusDot = ({ label }: { label: string }) => (
  <div className="flex items-center gap-2">
    <div className="w-[7px] h-[7px] rounded-full bg-[#10b981] flex-shrink-0" />
    <span className="text-[13.5px] font-medium text-[#10b981]">{label}</span>
  </div>
);

const RowActions = ({
  disableLabel,
  deleteLabel,
}: {
  disableLabel: string;
  deleteLabel: string;
}) => (
  <div className="flex items-center gap-4 sm:gap-5">
    <button className="flex items-center gap-1.5 text-[13.5px] text-gray-500 hover:text-gray-700 transition-colors">
      <BanIcon />
      <span>{disableLabel}</span>
    </button>
    <button className="flex items-center gap-1.5 text-[13.5px] text-[#ef4444] hover:text-[#dc2626] transition-colors">
      <TrashIcon />
      <span>{deleteLabel}</span>
    </button>
  </div>
);

const Avatar = ({ initial }: { initial: string }) => (
  <div className="w-10 h-10 rounded-full bg-[#5ca69e] text-white flex-shrink-0 flex items-center justify-center font-medium text-[16px]">
    {initial}
  </div>
);

export default function AccountsPage() {
  const { t } = useTranslation();

  const disableLabel = t('usersView.actions.disable');
  const deleteLabel = t('usersView.actions.delete');
  const activeLabel = t('usersView.statusBadge.active');
  const roleLabel = t('roleLabels.team_admin');

  return (
    <Layout>
      <div className="min-h-screen bg-[#f9fafb] p-4 sm:p-6 lg:p-8 font-sans antialiased text-[#1f2937]">
        <div className="max-w-[1200px] mx-auto">
          <header className="mb-6 sm:mb-8">
            <h1 className="text-2xl sm:text-[32px] font-semibold text-[#0f172a] tracking-tight leading-tight">
              {t('menu.accounts')}
            </h1>
            <p className="text-[13px] sm:text-[15px] text-gray-500 mt-1">
              {t('usersView.description')}
            </p>
          </header>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div className="relative w-full sm:flex-1 sm:max-w-[700px]">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <input
                type="text"
                placeholder={t('usersView.searchPlaceholder')}
                className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 transition-shadow shadow-sm"
              />
            </div>

            <div className="flex items-center gap-3">
              <button className="flex-1 sm:flex-none bg-[#5ca69e] hover:bg-[#4f928a] text-white px-4 py-2.5 rounded-lg text-[14px] font-medium transition-colors shadow-sm whitespace-nowrap">
                {t('usersView.newUserButton')}
              </button>
              <button className="flex-1 sm:flex-none bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 px-4 py-2.5 rounded-lg text-[14px] font-medium flex items-center justify-center gap-2 transition-colors shadow-sm">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                {t('usersView.filtersButton')}
              </button>
            </div>
          </div>

          <div className="flex gap-5 sm:gap-8 border-b border-gray-200 mb-6 overflow-x-auto scrollbar-none">
            <button className="flex items-center gap-2 sm:gap-2.5 pb-3 sm:pb-3.5 border-b-2 border-[#5ca69e] text-[#5ca69e] flex-shrink-0">
              <span className="text-[13.5px] sm:text-[14.5px] font-medium">
                {t('usersView.tabs.allUsers')}
              </span>
              <span className="bg-[#eef5f4] text-[#5ca69e] py-0.5 px-2 rounded-md text-[11px] sm:text-[12px] font-semibold">
                12
              </span>
            </button>
            <button className="flex items-center gap-2 sm:gap-2.5 pb-3 sm:pb-3.5 text-gray-500 hover:text-gray-700 border-b-2 border-transparent transition-colors flex-shrink-0">
              <span className="text-[13.5px] sm:text-[14.5px] font-medium">
                {t('usersView.tabs.pendingInvitations')}
              </span>
              <span className="bg-gray-100 text-gray-500 py-0.5 px-2 rounded-md text-[11px] sm:text-[12px] font-semibold">
                5
              </span>
            </button>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
            <div className="md:hidden divide-y divide-gray-100">
              {users.map((user, i) => (
                <div
                  key={i}
                  className="p-4 hover:bg-gray-50/50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar initial={user.initial} />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-gray-900 leading-tight truncate">
                          {user.name}
                        </p>
                        <p className="text-[13px] text-gray-400 mt-0.5">
                          {user.username}
                        </p>
                      </div>
                    </div>
                    <RowActions
                      disableLabel={disableLabel}
                      deleteLabel={deleteLabel}
                    />
                  </div>
                  <div className="space-y-2 pl-[52px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                        {t('usersView.table.email')}
                      </span>
                      <span className="text-[13px] text-gray-600 break-all">
                        {user.email}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                        {t('usersView.table.status')}
                      </span>
                      <StatusDot label={activeLabel} />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                        {t('usersView.table.role')}
                      </span>
                      <RoleBadge label={roleLabel} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead className="bg-[#fafafa] border-b border-gray-200">
                  <tr>
                    <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[25%]">
                      {t('usersView.table.Profile')}
                    </th>
                    <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[30%]">
                      {t('usersView.table.email')}
                    </th>
                    <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                      {t('usersView.table.status')}
                    </th>
                    <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                      {t('usersView.table.userRole')}
                    </th>
                    <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                      {t('usersView.table.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((user, i) => (
                    <tr
                      key={i}
                      className="hover:bg-gray-50/50 transition-colors"
                    >
                      <td className="py-4 px-4 lg:px-6 align-top">
                        <div className="flex items-start gap-3 pt-0.5">
                          <Avatar initial={user.initial} />
                          <div className="flex flex-col">
                            <span className="text-[14px] font-medium text-gray-900 leading-tight">
                              {user.name.split(' ')[0]}
                              <br />
                              {user.name.split(' ')[1]}
                            </span>
                            <span className="text-[13px] text-gray-400 mt-1">
                              {user.username}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 lg:px-6 align-middle">
                        <span className="text-[14px] text-gray-500 break-all">
                          {user.email}
                        </span>
                      </td>
                      <td className="py-4 px-4 lg:px-6 align-middle">
                        <StatusDot label={activeLabel} />
                      </td>
                      <td className="py-4 px-4 lg:px-6 align-middle">
                        <RoleBadge label={roleLabel} />
                      </td>
                      <td className="py-4 px-4 lg:px-6 align-middle">
                        <RowActions
                          disableLabel={disableLabel}
                          deleteLabel={deleteLabel}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-gray-100 px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
              <div className="text-[13px] sm:text-[14px] text-gray-500 order-2 sm:order-1">
                {t('usersView.pagination', { from: 1, to: 4, total: 20 })}
              </div>
              <div className="flex items-center gap-2 order-1 sm:order-2">
                <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 transition-colors shadow-sm">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg bg-[#5ca69e] text-white text-[14px] font-medium shadow-sm">
                  1
                </button>
                <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-50 text-[14px] font-medium transition-colors">
                  2
                </button>
                <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors shadow-sm">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
