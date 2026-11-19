import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  ShieldOff,
  RefreshCw,
  Redo2,
  Building2,
  Eye,
  ShieldCheck,
  Clock,
  XCircle,
  Trash2,
} from 'lucide-react';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import PageHeading from '@/common/components/ui/PageHeading';
import InfoTooltip from '@/common/components/ui/InfoTooltip';
import { StatCard } from '@/common/components/ui/StatCard';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { Status } from '@/common/components/ui/Status';
import {
  useListSovereignTenantsQuery,
  useRefreshSovereignTenantStatusMutation,
  useRetrySovereignTenantMutation,
} from '@/modules/tenant-mgmt/tenant-mgmt';
import type {
  ProvisioningStatus,
  SovereignTenant,
} from '@/modules/tenant-mgmt/interface';
import CreateTenantModal from './create-tenant-modal';
import SuspendTenantModal from './suspend-tenant-modal';
import RemoveTenantModal from './remove-tenant-modal';
import TenantDetailDrawer from './tenant-detail-drawer';
import TenantExplainerBanner from './tenant-explainer-banner';
import TenantDidValue from './tenant-did-value';
import TenantDidTier from './tenant-did-tier';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useErrorFlash } from '@/common/hooks/use-error-flash';

function HeaderWithTooltip({
  label,
  tooltip,
}: {
  label: string;
  tooltip: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {label}
      <InfoTooltip content={tooltip} />
    </span>
  );
}

// Mirrors ui/Status.tsx's variant color tokens (status-dot-success/warning/danger, purple, secondary-700).
const STATUS_DOT_COLORS: Record<ProvisioningStatus, string> = {
  active: 'rgb(var(--color-status-dot-success))',
  provisioning: 'rgb(var(--color-status-dot-warning))',
  suspended: 'rgb(var(--color-purple))',
  failed: 'rgb(var(--color-status-dot-danger))',
  draft: 'rgb(var(--color-secondary-700))',
};

export default function SovereignTenantsList() {
  const { t } = useTranslation();
  // An organization waiting for its membership credential is checked in the background; follow it until it settles.
  const [pollingInterval, setPollingInterval] = useState(0);
  const {
    data: tenants,
    isLoading,
    isFetching,
  } = useListSovereignTenantsQuery(undefined, { pollingInterval });
  useEffect(() => {
    const waiting = (tenants ?? []).some(
      (item) =>
        item.provisioning_status === 'provisioning' &&
        item.vc_status === 'pending'
    );
    setPollingInterval(waiting ? 5000 : 0);
  }, [tenants]);
  const [refreshStatus] = useRefreshSovereignTenantStatusMutation();
  const [retryTenant, { isLoading: isRetrying }] =
    useRetrySovereignTenantMutation();

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<SovereignTenant | null>(
    null
  );
  // Kept as an id so the open popup follows the refreshed list instead of a copy taken when it was opened.
  const [detailId, setDetailId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<SovereignTenant | null>(
    null
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProvisioningStatus>(
    'all'
  );
  const [refreshError, setRefreshError] = useState('');
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();

  const rows = tenants ?? [];
  const filtered = rows.filter(
    (item) =>
      item.org_name.toLowerCase().includes(search.toLowerCase()) &&
      (statusFilter === 'all' || item.provisioning_status === statusFilter)
  );

  const counts = {
    draft: rows.filter((r) => r.provisioning_status === 'draft').length,
    active: rows.filter((r) => r.provisioning_status === 'active').length,
    provisioning: rows.filter((r) => r.provisioning_status === 'provisioning')
      .length,
    suspended: rows.filter((r) => r.provisioning_status === 'suspended').length,
    failed: rows.filter((r) => r.provisioning_status === 'failed').length,
  };

  const handleRefresh = async (id: string) => {
    setRefreshError('');
    try {
      await refreshStatus(id).unwrap();
    } catch {
      setRefreshError(t('sovereignTenants.refreshError'));
      triggerFlash();
    }
  };

  const handleRetry = async (id: string) => {
    setRefreshError('');
    try {
      await retryTenant(id).unwrap();
    } catch {
      // The list refetches either way: a failed retry keeps its reason, which the row then shows.
      setRefreshError(t('sovereignTenants.retryError'));
      triggerFlash();
    }
  };

  const columns: Column<SovereignTenant>[] = [
    {
      key: 'org_name',
      header: (
        <HeaderWithTooltip
          label={t('sovereignTenants.orgHeader')}
          tooltip={t('sovereignTenants.orgHeaderTooltip')}
        />
      ),
      widthClass: 'w-[25%]',
      mobilePrimary: true,
      mobileLabel: t('sovereignTenants.orgHeader'),
      render: (item) => (
        <button
          type="button"
          onClick={() => setDetailId(item.id)}
          className="font-medium text-gray-800 text-sm hover:text-primary hover:underline transition-colors text-left"
        >
          {item.org_name}
        </button>
      ),
    },
    {
      key: 'status',
      header: (
        <HeaderWithTooltip
          label={t('sovereignTenants.statusHeader')}
          tooltip={t('sovereignTenants.statusHeaderTooltip')}
        />
      ),
      widthClass: 'w-[15%]',
      mobileLabel: t('sovereignTenants.statusHeader'),
      render: (item) => (
        <div className="flex flex-col gap-0.5">
          <Status
            status={item.provisioning_status}
            label={
              item.provisioning_status === 'provisioning' &&
              item.vc_status === 'pending'
                ? t('sovereignTenants.status.waitingForCredential')
                : t(`sovereignTenants.status.${item.provisioning_status}`)
            }
            display="dot"
          />
          {item.provisioning_status === 'failed' && item.provisioning_error && (
            <span
              className="text-xs text-gray-500 truncate max-w-[14rem]"
              title={item.provisioning_error}
              data-testid="sovereign-tenant-failure-reason"
            >
              {item.provisioning_error}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'did',
      header: (
        <HeaderWithTooltip
          label={t('sovereignTenants.didHeader')}
          tooltip={t('sovereignTenants.didHeaderTooltip')}
        />
      ),
      widthClass: 'w-[35%]',
      mobileLabel: t('sovereignTenants.didHeader'),
      render: (item) =>
        item.did ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <TenantDidValue did={item.did} />
            <TenantDidTier tier={item.did_tier} />
          </span>
        ) : (
          <span className="text-sm italic text-gray-400">
            {t('sovereignTenants.noDid')}
          </span>
        ),
    },
    {
      key: 'vc_status',
      header: (
        <HeaderWithTooltip
          label={t('sovereignTenants.vcStatusHeader')}
          tooltip={t('sovereignTenants.vcStatusHeaderTooltip')}
        />
      ),
      widthClass: 'w-[12%]',
      mobileLabel: t('sovereignTenants.vcStatusHeader'),
      render: (item) => (
        <span className="text-sm text-gray-500">
          {item.provisioning_status === 'failed' && item.vc_status === 'pending'
            ? t('sovereignTenants.vcStatus.notIssued')
            : t(`sovereignTenants.vcStatus.${item.vc_status}`)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('sovereignTenants.actionsHeader'),
      widthClass: 'w-[13%]',
      mobilePrimary: true,
      mobileHideLabel: true,
      render: (item) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDetailId(item.id)}
            title={t('sovereignTenants.viewBtn')}
            className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Eye size={16} />
          </button>
          {item.vc_status === 'pending' &&
            item.provisioning_status !== 'failed' && (
              <button
                type="button"
                onClick={() => handleRefresh(item.id)}
                title={t('sovereignTenants.refreshBtn')}
                className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <RefreshCw size={16} />
              </button>
            )}
          {item.provisioning_status === 'failed' && (
            <button
              type="button"
              onClick={() => handleRetry(item.id)}
              disabled={isRetrying}
              title={t('sovereignTenants.retryBtn')}
              data-testid="sovereign-tenant-retry"
              className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
            >
              <Redo2 size={16} />
            </button>
          )}
          {item.provisioning_status !== 'suspended' &&
            item.provisioning_status !== 'failed' && (
              <button
                type="button"
                onClick={() => setSuspendTarget(item)}
                title={t('sovereignTenants.suspendBtn')}
                className="inline-flex items-center justify-center p-2 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <ShieldOff size={16} />
              </button>
            )}
          <button
            type="button"
            onClick={() => setRemoveTarget(item)}
            title={t('sovereignTenants.removeBtn')}
            className="inline-flex items-center justify-center p-2 text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
      <CreateTenantModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />
      <SuspendTenantModal
        tenant={suspendTarget}
        onClose={() => setSuspendTarget(null)}
      />
      <TenantDetailDrawer
        tenant={(tenants ?? []).find((item) => item.id === detailId) ?? null}
        onClose={() => setDetailId(null)}
        onRetry={handleRetry}
        isRetrying={isRetrying}
      />
      <RemoveTenantModal
        tenant={removeTarget}
        onClose={() => setRemoveTarget(null)}
      />

      <PageHeading
        title={t('sovereignTenants.pageTitle')}
        subtitle={t('sovereignTenants.pageSubtitle')}
        className="mb-0 flex-wrap"
      />

      <TenantExplainerBanner />

      {refreshError && (
        <InlineAlert
          key={flashKey}
          variant="error"
          message={refreshError}
          onDismiss={() => setRefreshError('')}
          data-testid="sovereign-tenants-refresh-error"
          className={flashClassName}
        />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          variant="hero"
          icon={ShieldCheck}
          accent="bg-success-muted/10 text-success-muted"
          value={counts.active}
          label={t('sovereignTenants.status.active')}
          loading={isLoading}
        />
        <StatCard
          variant="hero"
          icon={Clock}
          accent="bg-warning/10 text-warning"
          value={counts.provisioning}
          label={t('sovereignTenants.status.provisioning')}
          loading={isLoading}
        />
        <StatCard
          variant="hero"
          icon={ShieldOff}
          accent="bg-purple/10 text-purple"
          value={counts.suspended}
          label={t('sovereignTenants.status.suspended')}
          loading={isLoading}
        />
        <StatCard
          variant="hero"
          icon={XCircle}
          accent="bg-danger/10 text-danger"
          value={counts.failed}
          label={t('sovereignTenants.status.failed')}
          loading={isLoading}
        />
      </div>

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('sovereignTenants.searchPlaceholder')}
        />
        <FilterPanel
          activeCount={statusFilter === 'all' ? 0 : 1}
          onClear={() => setStatusFilter('all')}
          label={t('adminsManagement.filtersBtn')}
          clearLabel={t('buttons.clear')}
          sections={[
            {
              type: 'radio-list',
              label: t('adminsManagement.filterStatus'),
              value: statusFilter,
              onChange: (v: string) =>
                setStatusFilter(v as 'all' | ProvisioningStatus),
              options: [
                {
                  value: 'all',
                  label: t('adminsManagement.filter_all'),
                  count: rows.length,
                  dot: null,
                },
                {
                  value: 'active',
                  label: t('sovereignTenants.status.active'),
                  count: counts.active,
                  dot: STATUS_DOT_COLORS.active,
                },
                {
                  value: 'provisioning',
                  label: t('sovereignTenants.status.provisioning'),
                  count: counts.provisioning,
                  dot: STATUS_DOT_COLORS.provisioning,
                },
                {
                  value: 'suspended',
                  label: t('sovereignTenants.status.suspended'),
                  count: counts.suspended,
                  dot: STATUS_DOT_COLORS.suspended,
                },
                {
                  value: 'failed',
                  label: t('sovereignTenants.status.failed'),
                  count: counts.failed,
                  dot: STATUS_DOT_COLORS.failed,
                },
                {
                  value: 'draft',
                  label: t('sovereignTenants.status.draft'),
                  count: counts.draft,
                  dot: STATUS_DOT_COLORS.draft,
                },
              ],
            },
          ]}
        />
        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus size={15} />
          {t('sovereignTenants.createBtn')}
        </button>
      </div>

      {filtered.length === 0 && (search || statusFilter !== 'all') ? (
        <EmptyState
          icon={Building2}
          title={
            search
              ? t('sovereignTenants.noSearchResults', { query: search })
              : t('sovereignTenants.noFilterResults')
          }
          description={t('adminsManagement.noFilterResultsDescription')}
        />
      ) : !isFetching && rows.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('sovereignTenants.noTenantsFound')}
          description={t('sovereignTenants.noTenantsDescription')}
        />
      ) : (
        <EntityTable<SovereignTenant>
          columns={columns}
          rows={filtered}
          rowKey={(item) => item.id}
          minWidthClass="min-w-[900px]"
        />
      )}
    </div>
  );
}
