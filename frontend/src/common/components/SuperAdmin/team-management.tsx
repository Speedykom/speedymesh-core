import type { OrganizationResponse } from '@/modules/admin/interface';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import {
  FilterPanel,
  type FilterSection,
} from '@/common/components/ui/FilterPanel';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Edit3, Trash2, Users } from 'lucide-react';

const PAGE_SIZE = 10;
import DeleteTeamModal from './delete-team';
import { useState, useEffect, type ReactNode } from 'react';
import CreateTeamModal from './sidebars/add-team';
import EditTeam from './sidebars/edit-team';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { Status } from '@/common/components/ui/Status';
import Pagination from '@/common/components/ui/Pagination';
import { usePermission } from '@/common/hooks/use-permission';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';
import {
  selectTourFilterOpenRequest,
  selectTourModalRequest,
  stopTour,
} from '@/common/redux/TourSlice';

type TeamRow = OrganizationResponse['teams'][number];

export default function TeamManagement({
  teams,
  organization_name,
  isLoading = false,
  allowManageTeams = true,
  extraColumns,
  belowTable,
}: {
  teams: OrganizationResponse['teams'];
  organization_name: OrganizationResponse['organization_name'];
  isLoading?: boolean;
  /**
   * Set to false when the caller could never succeed at creating, editing
   * or deleting a team here regardless of scope — e.g. super_admin holds
   * the `team:add`/`team:remove` scopes (via the separate "Organization
   * Management" Keycloak permission) but every mutating team endpoint
   * denies super_admin outright (DenySuperAdmin in team/views.py) or
   * requires being the recorded team/org admin (may_administer_team),
   * which super_admin never is. Without this, the controls would show and
   * then fail on click.
   */
  allowManageTeams?: boolean;
  /**
   * Columns a feature adds to the table, placed right after the
   * administrator (for example a role the organization admin gives to a team's
   * admin). The table knows nothing about the feature, it only makes room.
   */
  extraColumns?: Column<TeamRow>[];
  /** Whatever the feature needs to show under the table (notices, dialogs). */
  belowTable?: ReactNode;
}) {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  // team:add also covers PUT (edit) per TeamsView.keycloak_scopes, so create
  // and edit share the same underlying scope; delete has its own.
  const canCreateOrEditTeam = allowManageTeams && hasPermission('team:add');
  const canDeleteTeam = allowManageTeams && hasPermission('team:remove');
  const canCreateTeam = canCreateOrEditTeam;
  const [teamId, setTeamId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  // The guided tour opens the create-team popup and the filter panel itself,
  // so it can point at the real fields.
  const tourWantsCreateTeam =
    useSelector(selectTourModalRequest) === 'create-team';
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  const dispatch = useDispatch();
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, memberFilter]);

  const filteredTeams = teams.filter((team) => {
    if (!team.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter !== 'all') {
      const hasAdmin = !!team.attributes?.team_admin?.[0];
      const hasPendingInvite = !!team.pending_invitation?.email;
      const status = hasAdmin
        ? 'active'
        : hasPendingInvite
          ? 'awaitingAdmin'
          : 'noAdmin';
      if (status !== statusFilter) return false;
    }
    if (memberFilter !== 'all') {
      const count = Number(team.member_count) || 0;
      if (memberFilter === '0' && count !== 0) return false;
      if (memberFilter === '1-5' && !(count >= 1 && count <= 5)) return false;
      if (memberFilter === '6-10' && !(count >= 6 && count <= 10)) return false;
      if (memberFilter === '10+' && count <= 10) return false;
    }
    return true;
  });

  const hasActiveFilters = statusFilter !== 'all' || memberFilter !== 'all';

  const teamCounts = {
    total: teams.length,
    active: teams.filter((t) => !!t.attributes?.team_admin?.[0]).length,
    awaitingAdmin: teams.filter(
      (t) => !t.attributes?.team_admin?.[0] && !!t.pending_invitation?.email
    ).length,
    noAdmin: teams.filter(
      (t) => !t.attributes?.team_admin?.[0] && !t.pending_invitation?.email
    ).length,
  };

  const activeFiltersCount =
    (statusFilter !== 'all' ? 1 : 0) + (memberFilter !== 'all' ? 1 : 0);

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagedTeams = filteredTeams.slice(startIdx, startIdx + PAGE_SIZE);
  const hasExtraColumns = !!extraColumns?.length;
  const columns: Column<TeamRow>[] = [
    {
      key: 'team',
      header: t('organizationDetails.teamHeader'),
      widthClass: hasExtraColumns ? 'w-[18%]' : 'w-[22%]',
      mobilePrimary: true,
      render: (item) => (
        <span className="font-medium text-gray-800 text-sm">{item.name}</span>
      ),
    },
    {
      key: 'status',
      header: t('teamsPage.table.statusColumn'),
      widthClass: hasExtraColumns ? 'w-[12%]' : 'w-[15%]',
      render: (item) => {
        const hasAdmin = !!item.attributes?.team_admin?.[0];
        const hasPendingInvite = !!item.pending_invitation?.email;
        return (
          <Status
            status={
              hasAdmin
                ? 'active'
                : hasPendingInvite
                  ? 'awaiting_admin'
                  : 'no_admin'
            }
            label={
              hasAdmin
                ? t('teamsPage.status.active')
                : hasPendingInvite
                  ? t('teamsPage.status.awaitingAdmin')
                  : t('teamsPage.status.noAdmin')
            }
          />
        );
      },
    },
    {
      key: 'administrator',
      header: t('teamsPage.table.administratorColumn'),
      widthClass: hasExtraColumns ? 'w-[26%]' : 'w-[33%]',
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
                <p className="text-[13px] font-medium text-tremor-content-strong leading-tight truncate mt-0.5">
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
      widthClass: hasExtraColumns ? 'w-[10%]' : 'w-[12%]',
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
            {canCreateOrEditTeam && (
              <Button
                variant="ghost"
                icon={Edit3}
                onClick={() => {
                  setEditModalOpen(true);
                  setTeamId(item.id);
                }}
                title={t('buttons.edit')}
                aria-label={t('buttons.edit')}
              />
            )}
            {canDeleteTeam && !hasAdmin && !hasPendingInvite && (
              <Button
                variant="ghost-danger"
                icon={Trash2}
                onClick={() => {
                  setDeleteOpen(true);
                  setTeamId(item.id);
                }}
                title={t('buttons.delete')}
                aria-label={t('buttons.delete')}
              />
            )}
          </div>
        );
      },
    },
  ];

  // A feature's columns go right after the administrator.
  const administratorIndex = columns.findIndex(
    (column) => column.key === 'administrator'
  );
  const tableColumns = extraColumns?.length
    ? [
        ...columns.slice(0, administratorIndex + 1),
        ...extraColumns,
        ...columns.slice(administratorIndex + 1),
      ]
    : columns;

  const filterSections: FilterSection[] = [
    {
      type: 'radio-list',
      label: t('teamsPage.filterModal.teamStatus'),
      value: statusFilter,
      onChange: setStatusFilter,
      options: [
        {
          value: 'all',
          label: t('adminsManagement.filter_all'),
          count: teamCounts.total,
          dot: null,
        },
        {
          value: 'active',
          label: t('teamsPage.filterModal.active'),
          count: teamCounts.active,
          dot: 'rgb(var(--color-status-dot-success))',
        },
        {
          value: 'awaitingAdmin',
          label: t('teamsPage.filterModal.awaitingAdmin'),
          count: teamCounts.awaitingAdmin,
          dot: 'rgb(var(--color-status-dot-warning))',
        },
        {
          value: 'noAdmin',
          label: t('teamsPage.filterModal.noAdmin'),
          count: teamCounts.noAdmin,
          dot: 'rgb(var(--color-tremor-content-subtle))',
        },
      ],
    },
    {
      type: 'chip-group',
      label: t('teamsPage.filterModal.numberOfMembers'),
      value: memberFilter,
      onChange: setMemberFilter,
      options: [
        { value: 'all', label: t('adminsManagement.filter_all') },
        { value: '0', label: '0' },
        { value: '1-5', label: '1–5' },
        { value: '6-10', label: '6–10' },
        { value: '10+', label: '10+' },
      ],
    },
  ];

  return (
    <div className="relative">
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
        isOpen={createModalOpen || tourWantsCreateTeam}
        onClose={() => {
          // The tour opened this itself and drives when it closes: ignore a
          // manual close (X, backdrop, Escape) while it is asking for it.
          if (tourWantsCreateTeam) return;
          setCreateModalOpen(false);
        }}
        onSuccess={() => {
          if (!tourWantsCreateTeam) return;
          // The tour assistant's interactive create_team task just really
          // created a team: end the walkthrough here instead of continuing
          // into the rest of the page's steps. The popup now stays open on its
          // own, because it is what shows the "team created" confirmation and
          // the tour no longer asks for it (stopTour() resets the request).
          setCreateModalOpen(true);
          dispatch(stopTour());
        }}
        organization_name={organization_name}
      />

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('teamsPage.searchPlaceholder')}
          className="w-full sm:flex-1"
        />
        <div className="flex items-center gap-3 w-full sm:w-auto">
          {canCreateTeam && (
            <Button
              variant="primary"
              size="lg"
              icon={Users}
              onClick={() => setCreateModalOpen(true)}
              className="flex-1 sm:flex-none"
              data-testid="create-team-button"
            >
              {t('teamsPage.createTeamBtn')}
            </Button>
          )}
          <FilterPanel
            className="flex-1 sm:flex-none"
            sections={filterSections}
            activeCount={activeFiltersCount}
            onClear={() => {
              setStatusFilter('all');
              setMemberFilter('all');
            }}
            label={t('teamsPage.filters')}
            clearLabel={t('buttons.clear')}
            testId="teams-filter"
            forceOpen={tourWantsFilterOpen}
          />
        </div>
      </div>

      <div data-testid="teams-table">
        {isLoading ? (
          <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : filteredTeams.length === 0 && (search || hasActiveFilters) ? (
          <EmptyState
            icon={Users}
            title={
              search
                ? t('teamsPage.table.noSearchResults', { query: search })
                : t('teamsPage.table.noResults')
            }
            description={t('teamsPage.table.noResultsDescription')}
          />
        ) : !isLoading && teams.length === 0 ? (
          <EmptyState
            icon={Users}
            title={
              canCreateTeam
                ? t('teamsPage.emptyState.noTeamYet')
                : t('teamsPage.emptyState.noTeamsReadOnlyTitle')
            }
            description={
              canCreateTeam
                ? t('teamsPage.emptyState.description')
                : t('teamsPage.emptyState.noTeamsReadOnlyDescription')
            }
          />
        ) : (
          <EntityTable<TeamRow>
            columns={tableColumns}
            rows={pagedTeams}
            rowKey={(item) => item.id}
            minWidthClass={hasExtraColumns ? 'min-w-[980px]' : 'min-w-[820px]'}
            footer={
              <Pagination
                currentPage={currentPage}
                totalItems={filteredTeams.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                className="px-4 py-3 border-t border-gray-100"
              />
            }
          />
        )}
      </div>
      {belowTable}
    </div>
  );
}
