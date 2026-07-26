import {
  useListOrganizationsQuery,
  useListInvitationsQuery,
} from '@/modules/admin/admin';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit3,
  Trash2,
  Building2,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import DeleteTeamModal from './delete-team';
import CreateOrgModal from './create-org-modal';
import EditOrgSidebar from './sidebars/edit-org';
import { Status } from '@/common/components/ui/Status';
import PageHeading from '@/common/components/ui/PageHeading';

type StatusFilter = 'all' | 'active' | 'pending' | 'draft';
type TeamsFilter = 'all' | '0' | '1-5' | '6+';

export default function OrganizationList() {
  const { t } = useTranslation();
  const { data: testData } = useListOrganizationsQuery() as {
    data?: { organizations: any[] };
  };
  const { data: invitationsData } = useListInvitationsQuery();

  const pendingOrgAdminInvites = new Map(
    invitationsData?.invitations
      ?.filter(
        (inv) =>
          inv.invited_role === 'organization_admin' &&
          inv.status === 'pending' &&
          inv.target_id
      )
      .map((inv) => [inv.target_id as string, inv]) ?? []
  );

  const pendingOrgAdminInviteIds = new Set(pendingOrgAdminInvites.keys());

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editSidebar, setEditSidebar] = useState<boolean>(false);
  const [selectedOrg, setSelectedOrg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [teamsFilter, setTeamsFilter] = useState<TeamsFilter>('all');
  const filterRef = useRef<HTMLDivElement>(null);

  const isEmpty =
    !testData?.organizations || testData.organizations.length === 0;

  const activeFiltersCount =
    (statusFilter !== 'all' ? 1 : 0) + (teamsFilter !== 'all' ? 1 : 0);

  const orgCounts = {
    total: testData?.organizations?.length ?? 0,
    active:
      testData?.organizations?.filter((o) => !!o.organization_admin).length ??
      0,
    pending:
      testData?.organizations?.filter(
        (o) => !o.organization_admin && pendingOrgAdminInviteIds.has(o?.id)
      ).length ?? 0,
    draft:
      testData?.organizations?.filter(
        (o) => !o.organization_admin && !pendingOrgAdminInviteIds.has(o?.id)
      ).length ?? 0,
  };

  const filtered =
    testData?.organizations
      ?.filter((item) =>
        item.name?.toLowerCase().includes(search.toLowerCase())
      )
      ?.filter((item) => {
        if (statusFilter === 'all') return true;
        const hasAdmin = !!item.organization_admin;
        const isPending = !hasAdmin && pendingOrgAdminInviteIds.has(item?.id);
        if (statusFilter === 'active') return hasAdmin;
        if (statusFilter === 'pending') return isPending;
        if (statusFilter === 'draft') return !hasAdmin && !isPending;
        return true;
      })
      ?.filter((item) => {
        const count = item.subGroupCount ?? 0;
        if (teamsFilter === 'all') return true;
        if (teamsFilter === '0') return count === 0;
        if (teamsFilter === '1-5') return count >= 1 && count <= 5;
        if (teamsFilter === '6+') return count >= 6;
        return true;
      }) ?? [];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
      {/* ── Header ── */}
      <PageHeading
        title={t('adminsManagement.adminsManagementHeader')}
        subtitle={t('adminsManagement.manageOrganizationsDescription')}
        className="mb-0 flex-wrap"
        action={
          !isEmpty && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="flex items-center gap-2 h-[40px] px-5 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap"
            >
              <Plus className="w-[18px] h-[18px]" />
              {t('adminsManagement.createOrgBtn')}
            </button>
          )
        }
      />

      {/* ── Content ── */}
      {isEmpty ? (
        <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
          <div className="flex flex-col items-center text-center w-[437px]">
            <div className="w-24 h-24 bg-[#eff6f5] rounded-[16px] flex items-center justify-center mb-8">
              <Building2 className="w-12 h-12 text-[#56a09a]" />
            </div>
            <h3
              className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
              style={{ letterSpacing: '-0.6px' }}
            >
              {t('adminsManagement.noOrganizationsFound')}
            </h3>
            <p className="text-[15px] text-[#6b7280] leading-6 mb-8">
              {t('adminsManagement.noOrganizationsDescription')}
            </p>
            <button
              onClick={() => setCreateModalOpen(true)}
              className="flex items-center gap-2 h-[46px] px-6 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors"
            >
              <Building2 className="w-[18px] h-[18px]" />
              {t('adminsManagement.createOrgBtn')}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#e5e7eb] rounded-[14px]">
          {/* ── Search & Filter bar ── */}
          <div className="flex items-center gap-3 px-5 py-4 border-b border-[#e5e7eb]">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[16px] h-[16px] text-[#9ca3af]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('adminsManagement.searchPlaceholder')}
                className="w-full h-[40px] pl-9 pr-4 rounded-[10px] border border-[#e5e7eb] text-[14px] text-[#111827] placeholder-[#9ca3af] bg-white outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors"
              />
            </div>
            <div className="relative" ref={filterRef}>
              <button
                onClick={() => setFilterOpen((v) => !v)}
                className={`flex items-center gap-2 h-[40px] px-4 border rounded-[10px] text-[14px] transition-colors whitespace-nowrap ${
                  activeFiltersCount > 0
                    ? 'bg-[#eff6f5] border-[#56a09a] text-[#56a09a]'
                    : 'bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]'
                }`}
              >
                <SlidersHorizontal className="w-[16px] h-[16px]" />
                {t('adminsManagement.filtersBtn')}
                {activeFiltersCount > 0 && (
                  <span className="ml-1 w-5 h-5 rounded-full bg-[#56a09a] text-white text-[11px] flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              {filterOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-[#e5e7eb] rounded-[14px] shadow-xl z-[30] overflow-hidden">
                  {/* Panel header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#f3f4f6]">
                    <span className="text-[13px] font-semibold text-[#111827]">
                      {t('adminsManagement.filtersBtn')}
                    </span>
                    {activeFiltersCount > 0 && (
                      <button
                        onClick={() => {
                          setStatusFilter('all');
                          setTeamsFilter('all');
                        }}
                        className="flex items-center gap-1 text-[12px] text-[#56a09a] hover:text-[#4a908a]"
                      >
                        <X className="w-3 h-3" />
                        {t('adminsManagement.filterClear')}
                      </button>
                    )}
                  </div>

                  <div className="p-4 flex flex-col gap-5">
                    {/* Status */}
                    <div>
                      <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                        {t('adminsManagement.filterStatus')}
                      </p>
                      <div className="flex flex-col gap-[2px]">
                        {(
                          [
                            {
                              value: 'all',
                              label: t('adminsManagement.filter_all'),
                              count: orgCounts.total,
                              dot: null,
                            },
                            {
                              value: 'active',
                              label: t('adminsManagement.statusActive'),
                              count: orgCounts.active,
                              dot: '#059669',
                            },
                            {
                              value: 'pending',
                              label: t('adminsManagement.statusAwaitingAdmin'),
                              count: orgCounts.pending,
                              dot: '#d97706',
                            },
                            {
                              value: 'draft',
                              label: t('adminsManagement.statusNoAdmin'),
                              count: orgCounts.draft,
                              dot: '#9ca3af',
                            },
                          ] as {
                            value: StatusFilter;
                            label: string;
                            count: number;
                            dot: string | null;
                          }[]
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            onClick={() => setStatusFilter(opt.value)}
                            className={`flex items-center justify-between w-full px-3 py-2 rounded-[8px] text-[13px] transition-colors ${
                              statusFilter === opt.value
                                ? 'bg-[#eff6f5] text-[#56a09a]'
                                : 'text-[#374151] hover:bg-[#f9fafb]'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              {opt.dot && (
                                <span
                                  className="w-2 h-2 rounded-full flex-shrink-0"
                                  style={{ backgroundColor: opt.dot }}
                                />
                              )}
                              {opt.label}
                            </span>
                            <span
                              className={`text-[12px] px-2 py-0.5 rounded-full ${
                                statusFilter === opt.value
                                  ? 'bg-[#56a09a] text-white'
                                  : 'bg-[#f3f4f6] text-[#6b7280]'
                              }`}
                            >
                              {opt.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="h-px bg-[#f3f4f6]" />

                    {/* Teams */}
                    <div>
                      <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                        {t('adminsManagement.filterTeams')}
                      </p>
                      <div className="flex flex-wrap gap-[6px]">
                        {(
                          [
                            {
                              value: 'all',
                              label: t('adminsManagement.filter_all'),
                            },
                            { value: '0', label: '0' },
                            { value: '1-5', label: '1–5' },
                            { value: '6+', label: '6+' },
                          ] as { value: TeamsFilter; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            onClick={() => setTeamsFilter(opt.value)}
                            className={`px-3 py-1.5 rounded-[8px] text-[13px] border transition-colors ${
                              teamsFilter === opt.value
                                ? 'bg-[#56a09a] text-white border-[#56a09a]'
                                : 'bg-white text-[#374151] border-[#e5e7eb] hover:border-[#56a09a] hover:text-[#56a09a]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── Table ── */}
          <div className="overflow-x-auto rounded-b-[14px]">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 bg-[#eff6f5] rounded-[12px] flex items-center justify-center mb-4">
                  <Building2 className="w-8 h-8 text-[#56a09a]" />
                </div>
                <p className="text-[16px] font-medium text-[#1f2937] mb-1">
                  {t('adminsManagement.noFilterResults')}
                </p>
                <p className="text-[14px] text-[#6b7280]">
                  {t('adminsManagement.noFilterResultsDescription')}
                </p>
              </div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="bg-[#f9fafb] border-b border-[#e5e7eb]">
                    <th className="text-left px-6 py-4 text-[14px] font-medium text-[#6b7280]">
                      {t('adminsManagement.organizationHeader')}
                    </th>
                    <th className="text-left px-6 py-4 text-[14px] font-medium text-[#6b7280]">
                      {t('adminsManagement.statusHeader')}
                    </th>
                    <th className="text-left px-6 py-4 text-[14px] font-medium text-[#6b7280]">
                      {t('adminsManagement.adminHeader')}
                    </th>
                    <th className="text-left px-6 py-4 text-[14px] font-medium text-[#6b7280]">
                      {t('adminsManagement.numberOfTeamsHeader')}
                    </th>
                    <th className="text-left px-6 py-4 text-[14px] font-medium text-[#6b7280]">
                      {t('adminsManagement.actionsHeader')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr
                      key={item?.id}
                      className="border-b border-[#e5e7eb] last:border-b-0 hover:bg-[#f9fafb] transition-colors"
                      style={{ height: '76px' }}
                    >
                      <td className="px-6 py-4 text-[15px] font-medium text-[#111827]">
                        {item?.name}
                      </td>
                      <td className="px-6 py-4">
                        {item?.organization_admin ? (
                          <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <svg
                              className="w-3 h-3 flex-shrink-0"
                              viewBox="0 0 12 12"
                              fill="none"
                            >
                              <circle cx="6" cy="6" r="6" fill="#d1fae5" />
                              <path
                                d="M3.5 6l1.8 1.8L8.5 4.5"
                                stroke="#059669"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            {t('adminsManagement.statusActive')}
                          </span>
                        ) : pendingOrgAdminInviteIds.has(item?.id) ? (
                          <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                            <svg
                              className="w-3 h-3 flex-shrink-0"
                              viewBox="0 0 12 12"
                              fill="none"
                            >
                              <circle cx="6" cy="6" r="6" fill="#fef3c7" />
                              <path
                                d="M6 3.5v3l1.5 1.5"
                                stroke="#d97706"
                                strokeWidth="1.3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            {t('adminsManagement.statusAwaitingAdmin')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
                            <svg
                              className="w-3 h-3 flex-shrink-0"
                              viewBox="0 0 12 12"
                              fill="none"
                            >
                              <circle cx="6" cy="6" r="6" fill="#e5e7eb" />
                              <path
                                d="M3.5 6h5"
                                stroke="#9ca3af"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                              />
                            </svg>
                            {t('adminsManagement.statusNoAdmin')}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {item?.organization_admin ? (
                          <div className="flex flex-col gap-0.5">
                            <div className="text-[14px] font-semibold text-[#111827]">
                              {item.organization_admin.firstName}{' '}
                              {item.organization_admin.lastName}
                            </div>
                            <div className="text-[13px] text-[#6b7280]">
                              {item.organization_admin.email}
                            </div>
                            {pendingOrgAdminInvites.has(item?.id) && (
                              <div className="mt-1.5 flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 w-fit max-w-[220px]">
                                <svg
                                  className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-px"
                                  viewBox="0 0 16 16"
                                  fill="none"
                                >
                                  <path
                                    d="M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM8 5v3.5l2 2"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <div>
                                  <p className="text-[11.5px] font-semibold text-amber-700 leading-tight">
                                    {t('adminsManagement.adminHandoverLabel')}
                                  </p>
                                  <p className="text-[11px] text-amber-600 truncate leading-tight">
                                    {
                                      pendingOrgAdminInvites.get(item.id)
                                        ?.invited_email
                                    }
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : pendingOrgAdminInvites.has(item?.id) ? (
                          <div className="flex items-start gap-2">
                            <div className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                              <svg
                                className="w-3.5 h-3.5 text-amber-600"
                                viewBox="0 0 16 16"
                                fill="none"
                              >
                                <rect
                                  x="1.5"
                                  y="3.5"
                                  width="13"
                                  height="9"
                                  rx="1.5"
                                  stroke="currentColor"
                                  strokeWidth="1.3"
                                />
                                <path
                                  d="M1.5 5.5l6.5 4 6.5-4"
                                  stroke="currentColor"
                                  strokeWidth="1.3"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </div>
                            <div>
                              <p className="text-[13px] font-medium text-[#111827] leading-tight">
                                {
                                  pendingOrgAdminInvites.get(item.id)
                                    ?.invited_email
                                }
                              </p>
                              <p className="text-[12px] text-amber-600 mt-0.5">
                                {t('adminsManagement.adminInviteSentLabel')}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[13px] text-gray-400 italic">
                            {t('adminsManagement.adminNotAssigned')}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-[15px] text-[#6b7280]">
                        {item?.subGroupCount}{' '}
                        {item?.subGroupCount === 1
                          ? t('adminsManagement.teamLabel')
                          : t('adminsManagement.teamsLabel')}
                      </td>
                      <td className="px-6 py-4">
                        {(() => {
                          const isDraft =
                            !item?.organization_admin &&
                            !pendingOrgAdminInviteIds.has(item?.id);
                          return (
                            <div className="flex items-center gap-4">
                              <button
                                onClick={() => {
                                  setSelectedOrg(item?.id);
                                  setEditSidebar(true);
                                }}
                                className="flex items-center gap-[6px] text-[14px] text-[#6a7282] hover:text-[#374151] transition-colors"
                              >
                                <Edit3 size={15} />
                                {t('adminsManagement.edit')}
                              </button>
                              {isDraft && (
                                <button
                                  onClick={() => {
                                    setIsOpen(true);
                                    setSelectedOrg(item?.id);
                                  }}
                                  className="flex items-center gap-[6px] text-[14px] text-[#ef4444] hover:text-[#dc2626] transition-colors"
                                >
                                  <Trash2 size={15} />
                                  {t('adminsManagement.delete')}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <CreateOrgModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />

      <EditOrgSidebar
        isOpen={editSidebar}
        onClose={() => setEditSidebar(false)}
        orgId={selectedOrg}
      />

      <DeleteTeamModal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        orgId={selectedOrg}
        teamId={null}
        orgName={
          testData?.organizations?.find((o) => o.id === selectedOrg)?.name
        }
      />
    </div>
  );
}
