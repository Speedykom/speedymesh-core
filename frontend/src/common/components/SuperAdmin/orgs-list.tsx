import {
  useListOrganizationsQuery,
  useListInvitationsQuery,
} from '@/modules/admin/admin';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit3,
  Trash2,
  Building2,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import DeleteTeamModal from './delete-team';
import CreateOrgModal from './create-org-modal';
import EditOrgSidebar from './sidebars/edit-org';
import { Status } from '@/common/components/ui/Status';
import PageHeading from '@/common/components/ui/PageHeading';
import OrganizationsMap from './organizations-map';

const PAGE_SIZE = 10;

type OrgRow = any;
type StatusFilter = 'all' | 'active' | 'pending' | 'draft';
type TeamsFilter = 'all' | '0' | '1-5' | '6+';

function OrgStatusBadge({
  hasAdmin,
  hasPendingInvite,
}: {
  hasAdmin: boolean;
  hasPendingInvite: boolean;
}) {
  const { t } = useTranslation();
  if (hasAdmin) {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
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
    );
  }
  if (hasPendingInvite) {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="6" fill="#fef3c7" />
          <path
            d="M6 3.5v2.5l1.5 1.5"
            stroke="#d97706"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('adminsManagement.statusAwaitingAdmin')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
      <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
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
  );
}

export default function OrganizationList() {
  const { t } = useTranslation();
  const { data: testData, isFetching } = useListOrganizationsQuery() as {
    data?: { organizations: any[] };
    isFetching: boolean;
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

  const [isOpen, setIsOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editSidebar, setEditSidebar] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [teamsFilter, setTeamsFilter] = useState<TeamsFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, teamsFilter]);

  const orgs = testData?.organizations ?? [];

  const orgCounts = {
    total: orgs.length,
    active: orgs.filter((o) => !!o.organization_admin).length,
    pending: orgs.filter(
      (o) => !o.organization_admin && pendingOrgAdminInviteIds.has(o?.id)
    ).length,
    draft: orgs.filter(
      (o) => !o.organization_admin && !pendingOrgAdminInviteIds.has(o?.id)
    ).length,
  };

  const filtered = orgs.filter((item) => {
    if (!item.name?.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter !== 'all') {
      const hasAdmin = !!item.organization_admin;
      const hasPendingInvite = pendingOrgAdminInviteIds.has(item?.id);
      const status = hasAdmin
        ? 'active'
        : hasPendingInvite
          ? 'pending'
          : 'draft';
      if (status !== statusFilter) return false;
    }
    if (teamsFilter !== 'all') {
      const count = Number(item.subGroupCount) || 0;
      if (teamsFilter === '0' && count !== 0) return false;
      if (teamsFilter === '1-5' && !(count >= 1 && count <= 5)) return false;
      if (teamsFilter === '6+' && !(count >= 6)) return false;
    }
    return true;
  });

  const hasActiveFilters = statusFilter !== 'all' || teamsFilter !== 'all';
  const activeFiltersCount =
    (statusFilter !== 'all' ? 1 : 0) + (teamsFilter !== 'all' ? 1 : 0);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagedOrgs = filtered.slice(startIdx, startIdx + PAGE_SIZE);
  const startItem = filtered.length > 0 ? startIdx + 1 : 0;
  const endItem = Math.min(startIdx + PAGE_SIZE, filtered.length);

  const getPageNumbers = (): (number | '...')[] => {
    const pages: (number | '...')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      for (
        let i = Math.max(2, currentPage - 1);
        i <= Math.min(totalPages - 1, currentPage + 1);
        i++
      ) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const columns: Column<OrgRow>[] = [
    {
      key: 'name',
      header: t('adminsManagement.organizationHeader'),
      widthClass: 'w-[22%]',
      mobilePrimary: true,
      render: (item) => (
        <span className="font-medium text-gray-800 text-sm">{item.name}</span>
      ),
    },
    {
      key: 'status',
      header: t('adminsManagement.statusHeader'),
      widthClass: 'w-[15%]',
      render: (item) => (
        <OrgStatusBadge
          hasAdmin={!!item.organization_admin}
          hasPendingInvite={pendingOrgAdminInviteIds.has(item?.id)}
        />
      ),
    },
    {
      key: 'admin',
      header: t('adminsManagement.adminHeader'),
      widthClass: 'w-[30%]',
      render: (item) => {
        const hasAdmin = !!item.organization_admin;
        const hasPendingInvite = pendingOrgAdminInvites.has(item?.id);
        if (hasAdmin) {
          return (
            <div>
              <p className="text-sm font-medium text-gray-800">
                {item.organization_admin.firstName}{' '}
                {item.organization_admin.lastName}
              </p>
              <p className="text-xs text-gray-400">
                {item.organization_admin.email}
              </p>
              {hasPendingInvite && (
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
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-amber-700 leading-tight">
                      {t('adminsManagement.adminHandoverLabel')}
                    </p>
                    <p className="text-[11px] text-amber-600 truncate leading-tight">
                      {pendingOrgAdminInvites.get(item.id)?.invited_email}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        }
        if (hasPendingInvite) {
          return (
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
              <div className="min-w-0">
                <p className="text-[12px] text-amber-600 leading-tight">
                  {t('adminsManagement.adminInviteSentLabel')}
                </p>
                <p className="text-[13px] font-medium text-[#111827] leading-tight truncate mt-0.5">
                  {pendingOrgAdminInvites.get(item.id)?.invited_email}
                </p>
              </div>
            </div>
          );
        }
        return (
          <span className="text-sm italic text-gray-400">
            {t('adminsManagement.adminNotAssigned')}
          </span>
        );
      },
    },
    {
      key: 'teams',
      header: t('adminsManagement.numberOfTeamsHeader'),
      widthClass: 'w-[13%]',
      render: (item) => (
        <span className="text-sm text-gray-500">
          {item.subGroupCount ?? 0}{' '}
          {item.subGroupCount === 1
            ? t('adminsManagement.teamLabel')
            : t('adminsManagement.teamsLabel')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('adminsManagement.actionsHeader'),
      widthClass: 'w-[18%]',
      mobilePrimary: true,
      mobileHideLabel: true,
      render: (item) => {
        const isDraft =
          !item.organization_admin && !pendingOrgAdminInviteIds.has(item?.id);
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSelectedOrg(item?.id);
                setEditSidebar(true);
              }}
              className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <Edit3 size={16} />
            </button>
            {isDraft && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(true);
                  setSelectedOrg(item?.id);
                }}
                className="inline-flex items-center justify-center p-2 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const paginationFooter =
    filtered.length > 0 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
        <p className="text-[13px] text-[#6b7280]">
          {t('pagination.showing')}{' '}
          <span className="font-medium text-[#1f2937]">
            {startItem}–{endItem}
          </span>{' '}
          {t('pagination.of')}{' '}
          <span className="font-medium text-[#1f2937]">{filtered.length}</span>{' '}
          {t('pagination.results')}
        </p>

        <div className="flex items-center gap-1">
          <button
            className="w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => p - 1)}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {getPageNumbers().map((p, i) =>
            p === '...' ? (
              <span
                key={`ellipsis-${i}`}
                className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
              >
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => setCurrentPage(p)}
                className={`w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors ${
                  p === currentPage
                    ? 'bg-primary text-white border border-primary'
                    : 'bg-white border border-[#e5e7eb] text-[#1f2937] hover:border-primary hover:text-primary'
                }`}
              >
                {p}
              </button>
            )
          )}

          <button
            className="w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={currentPage === totalPages || totalPages === 0}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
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

      <PageHeading
        title={t('adminsManagement.adminsManagementHeader')}
        subtitle={t('adminsManagement.manageOrganizationsDescription')}
        className="mb-0 flex-wrap"
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('adminsManagement.searchPlaceholder')}
            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white"
          />
        </div>
        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus size={15} />
          {t('adminsManagement.createOrgBtn')}
        </button>
        <FilterPanel
          activeCount={activeFiltersCount}
          onClear={() => {
            setStatusFilter('all');
            setTeamsFilter('all');
          }}
          label={t('teamsPage.filters')}
          clearLabel={t('adminsManagement.filterClear')}
          sections={[
            {
              type: 'radio-list',
              label: t('adminsManagement.filterStatus'),
              value: statusFilter,
              onChange: (v) => setStatusFilter(v as StatusFilter),
              options: [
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
              ],
            },
            {
              type: 'chip-group',
              label: t('adminsManagement.filterTeams'),
              value: teamsFilter,
              onChange: (v) => setTeamsFilter(v as TeamsFilter),
              options: [
                { value: 'all', label: t('adminsManagement.filter_all') },
                { value: '0', label: '0' },
                { value: '1-5', label: '1–5' },
                { value: '6+', label: '6+' },
              ],
            },
          ]}
        />
      </div>

      {/* Content */}
      {filtered.length === 0 && (search || hasActiveFilters) ? (
        <EmptyState
          icon={Building2}
          title={
            search
              ? t('adminsManagement.noSearchResults', { query: search })
              : t('adminsManagement.noFilterResults')
          }
          description={t('adminsManagement.noFilterResultsDescription')}
        />
      ) : !isFetching && orgs.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('adminsManagement.noOrganizationsFound')}
          description={t('adminsManagement.noOrganizationsDescription')}
        />
      ) : (
        <EntityTable<OrgRow>
          columns={columns}
          rows={pagedOrgs}
          rowKey={(item) => item.id}
          minWidthClass="min-w-[900px]"
          footer={paginationFooter}
        />
      )}

      <div className="mt-6 bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden">
        <div className="px-6 py-5 border-b border-[#e5e7eb]">
          <h3
            className="text-[20px] font-normal text-[#1f2937]"
            style={{ letterSpacing: '-0.4px' }}
          >
            {t('OrgMap.title')}
          </h3>
          <p className="text-[14px] text-[#6b7280] mt-1">
            {t('OrgMap.geographicDistribution')}
          </p>
        </div>
        <div className="p-6">
          <OrganizationsMap />
        </div>
      </div>
    </div>
  );
}
