import type { OrganizationResponse } from '@/modules/admin/interface';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit3,
  Trash2,
  Search,
  Users,
  SlidersHorizontal,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const PAGE_SIZE = 10;
import DeleteTeamModal from './delete-team';
import { useState, useEffect } from 'react';
import CreateTeamModal from './sidebars/add-team';
import EditTeam from './sidebars/edit-team';

type TeamRow = OrganizationResponse['teams'][number];

function StatusBadge({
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
        {t('teamsPage.status.active')}
      </span>
    );
  }
  if (hasPendingInvite) {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="6" fill="#fef3c7" />
          <path
            d="M6 3.5v3l1.5 1.5"
            stroke="#d97706"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('teamsPage.status.awaitingAdmin')}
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
      {t('teamsPage.status.noAdmin')}
    </span>
  );
}

interface ActiveFilters {
  statuses: string[];
  memberRanges: string[];
}

function FiltersModal({
  isOpen,
  onClose,
  onApply,
  initial,
}: {
  isOpen: boolean;
  onClose: () => void;
  onApply: (f: ActiveFilters) => void;
  initial: ActiveFilters;
}) {
  const { t } = useTranslation();
  const [statuses, setStatuses] = useState<string[]>(initial.statuses);
  const [memberRanges, setMemberRanges] = useState<string[]>(
    initial.memberRanges
  );

  if (!isOpen) return null;

  function toggle(list: string[], val: string, set: (v: string[]) => void) {
    set(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  }

  function handleReset() {
    setStatuses([]);
    setMemberRanges([]);
  }

  function handleApply() {
    onApply({ statuses, memberRanges });
    onClose();
  }

  const statusOptions = [
    { key: 'active', label: t('teamsPage.filterModal.active') },
    { key: 'awaitingAdmin', label: t('teamsPage.filterModal.awaitingAdmin') },
    { key: 'noAdmin', label: t('teamsPage.filterModal.noAdmin') },
  ];

  const rangeOptions = [
    { key: '0', label: t('teamsPage.filterModal.members0') },
    { key: '1-5', label: t('teamsPage.filterModal.members1to5') },
    { key: '6-10', label: t('teamsPage.filterModal.members6to10') },
    { key: '10+', label: t('teamsPage.filterModal.members10plus') },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">
            {t('teamsPage.filterModal.title')}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-3">
              {t('teamsPage.filterModal.teamStatus')}
            </p>
            <div className="space-y-3">
              {statusOptions.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <div
                    onClick={() => toggle(statuses, key, setStatuses)}
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      statuses.includes(key)
                        ? 'border-primary bg-primary'
                        : 'border-gray-300 bg-white'
                    }`}
                  >
                    {statuses.includes(key) && (
                      <Check size={10} className="text-white" strokeWidth={3} />
                    )}
                  </div>
                  <span className="text-sm text-gray-500">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-gray-800 mb-3">
              {t('teamsPage.filterModal.numberOfMembers')}
            </p>
            <div className="space-y-3">
              {rangeOptions.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <div
                    onClick={() => toggle(memberRanges, key, setMemberRanges)}
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      memberRanges.includes(key)
                        ? 'border-primary bg-primary'
                        : 'border-gray-300 bg-white'
                    }`}
                  >
                    {memberRanges.includes(key) && (
                      <Check size={10} className="text-white" strokeWidth={3} />
                    )}
                  </div>
                  <span className="text-sm text-gray-500">{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-3 px-6 py-4 border-t border-gray-100">
          <button
            onClick={handleReset}
            className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors"
          >
            {t('teamsPage.filterModal.reset')}
          </button>
          <button
            onClick={handleApply}
            className="flex-1 px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors"
          >
            {t('teamsPage.filterModal.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}

function EmptyTeamsState({ onCreateClick }: { onCreateClick: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6">
      <div className="w-20 h-20 bg-primary-50 rounded-2xl flex items-center justify-center mb-6">
        <Plus size={36} className="text-primary" />
      </div>
      <h2 className="text-xl font-semibold text-gray-800 mb-2">
        {t('teamsPage.emptyState.noTeamYet')}
      </h2>
      <p className="text-gray-500 text-sm text-center max-w-xs mb-8">
        {t('teamsPage.emptyState.description')}
      </p>
      <button
        onClick={onCreateClick}
        className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors duration-200"
      >
        <Plus size={16} />
        {t('teamsPage.emptyState.createBtn')}
      </button>
    </div>
  );
}

export default function TeamManagement({
  teams,
  organization_name,
}: {
  teams: OrganizationResponse['teams'];
  organization_name: OrganizationResponse['organization_name'];
}) {
  const { t } = useTranslation();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({
    statuses: [],
    memberRanges: [],
  });
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeFilters]);

  const filteredTeams = teams.filter((team) => {
    if (!team.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (activeFilters.statuses.length > 0) {
      const hasAdmin = !!team.attributes?.team_admin?.[0];
      const hasPendingInvite = !!team.pending_invitation?.email;
      const status = hasAdmin
        ? 'active'
        : hasPendingInvite
          ? 'awaitingAdmin'
          : 'noAdmin';
      if (!activeFilters.statuses.includes(status)) return false;
    }
    if (activeFilters.memberRanges.length > 0) {
      const count = Number(team.member_count) || 0;
      const inRange = activeFilters.memberRanges.some((range) => {
        if (range === '0') return count === 0;
        if (range === '1-5') return count >= 1 && count <= 5;
        if (range === '6-10') return count >= 6 && count <= 10;
        if (range === '10+') return count > 10;
        return false;
      });
      if (!inRange) return false;
    }
    return true;
  });

  const hasActiveFilters =
    activeFilters.statuses.length > 0 || activeFilters.memberRanges.length > 0;

  const totalPages = Math.ceil(filteredTeams.length / PAGE_SIZE);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagedTeams = filteredTeams.slice(startIdx, startIdx + PAGE_SIZE);
  const startItem = filteredTeams.length > 0 ? startIdx + 1 : 0;
  const endItem = Math.min(startIdx + PAGE_SIZE, filteredTeams.length);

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

  const columns: Column<TeamRow>[] = [
    {
      key: 'team',
      header: t('organizationDetails.teamHeader'),
      widthClass: 'w-[22%]',
      mobilePrimary: true,
      render: (item) => (
        <span className="font-medium text-gray-800 text-sm">{item.name}</span>
      ),
    },
    {
      key: 'status',
      header: t('teamsPage.table.statusColumn'),
      widthClass: 'w-[15%]',
      render: (item) => (
        <StatusBadge
          hasAdmin={!!item.attributes?.team_admin?.[0]}
          hasPendingInvite={!!item.pending_invitation?.email}
        />
      ),
    },
    {
      key: 'administrator',
      header: t('teamsPage.table.administratorColumn'),
      widthClass: 'w-[33%]',
      render: (item) => {
        const hasAdmin = !!item.attributes?.team_admin?.[0];
        const hasPendingInvite = !!item.pending_invitation?.email;
        if (hasAdmin) {
          return (
            <div>
              <p className="text-sm font-medium text-gray-800">
                {item.attributes.team_admin[0]}
              </p>
              <p className="text-xs text-gray-400">
                {item.attributes.team_admin[2]}
              </p>
              {hasPendingInvite && (
                <div className="mt-1.5 flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 w-fit max-w-[240px]">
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
                      {t('teamsPage.table.handoverInProgress')}
                    </p>
                    <p className="text-[11px] text-amber-600 truncate leading-tight">
                      {item.pending_invitation?.email}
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
                  {t('teamsPage.table.invitationSentTo')}
                </p>
                <p className="text-[13px] font-medium text-[#111827] leading-tight truncate mt-0.5">
                  {item.pending_invitation?.email}
                </p>
              </div>
            </div>
          );
        }
        return (
          <span className="text-sm italic text-gray-400">
            {t('teamsPage.table.notAssigned')}
          </span>
        );
      },
    },
    {
      key: 'members',
      header: t('teamsPage.table.membersColumn'),
      widthClass: 'w-[12%]',
      render: (item) => (
        <span className="text-sm text-gray-500">
          {item.member_count != null
            ? t('teamsPage.table.membersCount', { count: item.member_count })
            : '-'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      widthClass: 'w-[18%]',
      mobilePrimary: true,
      mobileHideLabel: true,
      render: (item) => {
        const hasAdmin = !!item.attributes?.team_admin?.[0];
        const hasPendingInvite = !!item.pending_invitation?.email;
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setEditModalOpen(true);
                setTeamId(item.id);
              }}
              title={t('dataContract.editDataContract.editButton')}
              aria-label={t('dataContract.editDataContract.editButton')}
              className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <Edit3 size={16} />
            </button>
            {!hasAdmin && !hasPendingInvite && (
              <button
                type="button"
                onClick={() => {
                  setDeleteOpen(true);
                  setTeamId(item.id);
                }}
                title={t('organizationDetails.deleteBtn')}
                aria-label={t('organizationDetails.deleteBtn')}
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
    filteredTeams.length > 0 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
        <p className="text-[13px] text-[#6b7280]">
          {t('pagination.showing')}{' '}
          <span className="font-medium text-[#1f2937]">
            {startItem}–{endItem}
          </span>{' '}
          {t('pagination.of')}{' '}
          <span className="font-medium text-[#1f2937]">
            {filteredTeams.length}
          </span>{' '}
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
    <div className="relative">
      <FiltersModal
        isOpen={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={setActiveFilters}
        initial={activeFilters}
      />

      <EditTeam
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        selectedTeam={teamId}
      />

      <DeleteTeamModal
        isOpen={deleteOpen}
        setIsOpen={setDeleteOpen}
        teamId={teamId}
        orgId={null}
      />

      <CreateTeamModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        organization_name={organization_name}
      />

      {/* Toolbar */}
      {teams.length > 0 && (
        <div className="flex items-center gap-3 mb-4">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('teamsPage.searchPlaceholder')}
              className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white"
            />
          </div>
          <button
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus size={15} />
            {t('teamsPage.createTeamBtn')}
          </button>
          <button
            onClick={() => setFilterOpen(true)}
            className={`relative inline-flex items-center gap-2 px-4 py-2 border text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              hasActiveFilters
                ? 'border-primary text-primary bg-primary-50 hover:bg-primary-50'
                : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <SlidersHorizontal size={15} />
            {t('teamsPage.filters')}
            {hasActiveFilters && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-primary text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {activeFilters.statuses.length +
                  activeFilters.memberRanges.length}
              </span>
            )}
          </button>
        </div>
      )}

      {teams.length === 0 ? (
        <div className="border border-gray-100 rounded-xl overflow-hidden bg-white">
          <EmptyTeamsState onCreateClick={() => setCreateModalOpen(true)} />
        </div>
      ) : filteredTeams.length === 0 ? (
        <EmptyState
          icon={Users}
          title={
            search
              ? t('teamsPage.table.noSearchResults', { query: search })
              : t('teamsPage.table.noResults')
          }
          description={t('teamsPage.table.noResultsDescription')}
        />
      ) : (
        <EntityTable<TeamRow>
          columns={columns}
          rows={pagedTeams}
          rowKey={(item) => item.id}
          minWidthClass="min-w-[820px]"
          footer={paginationFooter}
        />
      )}
    </div>
  );
}
