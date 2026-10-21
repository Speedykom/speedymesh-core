import {
  useListOrganizationsQuery,
  useListInvitationsQuery,
} from '@/modules/admin/admin';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector, useDispatch } from 'react-redux';
import {
  selectTourModalRequest,
  selectTourFilterOpenRequest,
  stopTour,
} from '@/common/redux/TourSlice';
import { Edit3, Trash2, Building2, Mail, User, Clock } from 'lucide-react';
import DeleteTeamModal from './delete-team';
import CreateOrgModal from './create-org-modal';
import EditOrgSidebar from './sidebars/edit-org';
import { Status } from '@/common/components/ui/Status';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { Avatar } from '@/common/components/ui/Avatar';
import Button from '@/common/components/ui/Button';
import PageHeading from '@/common/components/ui/PageHeading';
import OrganizationsMap from './organizations-map';
import Pagination from '@/common/components/ui/Pagination';

const PAGE_SIZE = 10;

type OrgRow = any;
type StatusFilter = 'all' | 'active' | 'pending' | 'draft';
type TeamsFilter = 'all' | '0' | '1-5' | '6+';

export default function OrganizationList() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const {
    data: testData,
    isLoading,
    isFetching,
  } = useListOrganizationsQuery() as {
    data?: { organizations: any[] };
    isLoading: boolean;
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

  const tourWantsCreateOrg =
    useSelector(selectTourModalRequest) === 'create-org';
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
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

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagedOrgs = filtered.slice(startIdx, startIdx + PAGE_SIZE);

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
        <Status
          status={
            item.organization_admin
              ? 'active'
              : pendingOrgAdminInviteIds.has(item?.id)
                ? 'awaiting_admin'
                : 'no_admin'
          }
          label={
            item.organization_admin
              ? t('adminsManagement.statusActive')
              : pendingOrgAdminInviteIds.has(item?.id)
                ? t('adminsManagement.statusAwaitingAdmin')
                : t('adminsManagement.statusNoAdmin')
          }
        />
      ),
    },
    {
      key: 'admin',
      header: t('adminsManagement.adminHeader'),
      widthClass: 'w-[32%]',
      render: (item) => {
        const hasAdmin = !!item.organization_admin;
        const hasPendingInvite = pendingOrgAdminInvites.has(item?.id);
        if (hasAdmin) {
          return (
            <div className="flex items-start gap-2">
              <Avatar
                firstName={item.organization_admin.firstName}
                lastName={item.organization_admin.lastName}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">
                  {item.organization_admin.firstName}{' '}
                  {item.organization_admin.lastName}
                </p>
                <p className="text-xs text-gray-400 truncate">
                  {item.organization_admin.email}
                </p>
                {hasPendingInvite && (
                  <div className="mt-1.5 flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 w-fit max-w-[220px]">
                    <Clock className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-px" />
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
            </div>
          );
        }
        if (hasPendingInvite) {
          return (
            <div className="flex items-start gap-2">
              <div className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <Mail className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">
                  {pendingOrgAdminInvites.get(item.id)?.invited_email}
                </p>
                <p className="text-xs text-amber-600 leading-tight">
                  {t('adminsManagement.adminInviteSentLabel')}
                </p>
              </div>
            </div>
          );
        }
        return (
          <div className="flex items-start gap-2">
            <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
              <User className="w-3.5 h-3.5 text-gray-400" />
            </div>
            <span className="text-sm italic text-gray-400">
              {t('adminsManagement.adminNotAssigned')}
            </span>
          </div>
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
            <Button
              variant="ghost-round"
              size="sm"
              icon={Edit3}
              aria-label={t('buttons.edit')}
              onClick={() => {
                setSelectedOrg(item?.id);
                setEditSidebar(true);
              }}
            />
            {isDraft && (
              <Button
                variant="ghost-danger"
                size="sm"
                icon={Trash2}
                aria-label={t('buttons.delete')}
                onClick={() => {
                  setIsOpen(true);
                  setSelectedOrg(item?.id);
                }}
              />
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      <CreateOrgModal
        isOpen={createModalOpen || tourWantsCreateOrg}
        onClose={() => {
          // The tour opened this itself and drives when it closes — ignore
          // a manual close (X, backdrop, Escape) while it's active.
          if (tourWantsCreateOrg) return;
          setCreateModalOpen(false);
        }}
        onSuccess={() => {
          if (!tourWantsCreateOrg) return;
          // The tour assistant's interactive create_organization task just
          // actually created a real organization — end the walkthrough
          // right here instead of continuing into this page's unrelated
          // steps (the table, filters, the map). stopTour() resets
          // modalRequest too, so CreateOrgModal's own success confirmation
          // (already showing, independent of `isOpen`) is what the admin
          // sees next, not the tour tooltip.
          dispatch(stopTour());
        }}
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
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('adminsManagement.searchPlaceholder')}
          className="w-full sm:flex-1"
        />
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Button
            variant="primary"
            size="lg"
            icon={Building2}
            onClick={() => setCreateModalOpen(true)}
            className="flex-1 sm:flex-none"
            data-testid="create-org-button"
          >
            {t('adminsManagement.createOrgBtn')}
          </Button>
          <FilterPanel
            className="flex-1 sm:flex-none"
            testId="organizations-filter"
            activeCount={activeFiltersCount}
            onClear={() => {
              setStatusFilter('all');
              setTeamsFilter('all');
            }}
            label={t('teamsPage.filters')}
            clearLabel={t('buttons.clear')}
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
                    dot: 'rgb(var(--color-status-dot-success))',
                  },
                  {
                    value: 'pending',
                    label: t('adminsManagement.statusAwaitingAdmin'),
                    count: orgCounts.pending,
                    dot: 'rgb(var(--color-status-dot-warning))',
                  },
                  {
                    value: 'draft',
                    label: t('adminsManagement.statusNoAdmin'),
                    count: orgCounts.draft,
                    dot: 'rgb(var(--color-tremor-content-subtle))',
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
            forceOpen={tourWantsFilterOpen}
          />
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : filtered.length === 0 && (search || hasActiveFilters) ? (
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
          testId="organizations-table"
          columns={columns}
          rows={pagedOrgs}
          rowKey={(item) => item.id}
          minWidthClass="min-w-[900px]"
          footer={
            <Pagination
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
              className="px-4 py-3 border-t border-gray-100"
            />
          }
        />
      )}

      <div
        data-testid="org-map-section"
        className="mt-6 bg-white rounded-[16px] border border-tremor-border overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-tremor-border">
          <h3
            className="text-[20px] font-normal text-gray-800"
            style={{ letterSpacing: '-0.4px' }}
          >
            {t('OrgMap.title')}
          </h3>
          <p className="text-[14px] text-tremor-content mt-1">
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
