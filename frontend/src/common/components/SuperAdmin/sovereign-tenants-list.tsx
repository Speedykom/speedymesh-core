import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  ShieldOff,
  RefreshCw,
  Building2,
  Search,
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
import {
  useListSovereignTenantsQuery,
  useRefreshSovereignTenantStatusMutation,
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

const STATUS_STYLES: Record<
  ProvisioningStatus,
  { dot: string; bg: string; text: string; border: string }
> = {
  draft: {
    dot: 'rgb(var(--color-tremor-content-subtle))',
    bg: 'bg-gray-100',
    text: 'text-gray-500',
    border: 'border-gray-200',
  },
  provisioning: {
    dot: 'rgb(var(--color-status-dot-warning))',
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  active: {
    dot: 'rgb(var(--color-status-dot-success))',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  failed: {
    dot: 'rgb(var(--color-status-dot-danger))',
    bg: 'bg-red-50',
    text: 'text-red-700',
    border: 'border-red-200',
  },
  suspended: {
    dot: 'rgb(var(--color-tremor-content-default))',
    bg: 'bg-gray-100',
    text: 'text-gray-600',
    border: 'border-gray-200',
  },
};

function TenantStatusBadge({ status }: { status: ProvisioningStatus }) {
  const { t } = useTranslation();
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium ${style.bg} ${style.text} border ${style.border}`}
    >
      <svg className="w-2 h-2 flex-shrink-0" viewBox="0 0 8 8" fill="none">
        <circle cx="4" cy="4" r="4" fill={style.dot} />
      </svg>
      {t(`sovereignTenants.status.${status}`)}
    </span>
  );
}

export default function SovereignTenantsList() {
  const { t } = useTranslation();
  const { data: tenants, isFetching } = useListSovereignTenantsQuery();
  const [refreshStatus] = useRefreshSovereignTenantStatusMutation();

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<SovereignTenant | null>(
    null
  );
  const [detailTarget, setDetailTarget] = useState<SovereignTenant | null>(
    null
  );
  const [removeTarget, setRemoveTarget] = useState<SovereignTenant | null>(
    null
  );
  const [search, setSearch] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();

  const rows = tenants ?? [];
  const filtered = rows.filter((item) =>
    item.org_name.toLowerCase().includes(search.toLowerCase())
  );

  const counts = {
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
          onClick={() => setDetailTarget(item)}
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
      render: (item) => <TenantStatusBadge status={item.provisioning_status} />,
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
          <TenantDidValue did={item.did} />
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
          {t(`sovereignTenants.vcStatus.${item.vc_status}`)}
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
            onClick={() => setDetailTarget(item)}
            title={t('sovereignTenants.viewBtn')}
            className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Eye size={16} />
          </button>
          {item.vc_status === 'pending' && (
            <button
              type="button"
              onClick={() => handleRefresh(item.id)}
              title={t('sovereignTenants.refreshBtn')}
              className="inline-flex items-center justify-center p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <RefreshCw size={16} />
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
        tenant={detailTarget}
        onClose={() => setDetailTarget(null)}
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
        <div className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <div>
            <p className="text-[20px] leading-6 font-medium text-gray-800">
              {counts.active}
            </p>
            <p className="text-[12px] text-gray-500">
              {t('sovereignTenants.status.active')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
          <Clock className="w-5 h-5 text-amber-600" />
          <div>
            <p className="text-[20px] leading-6 font-medium text-gray-800">
              {counts.provisioning}
            </p>
            <p className="text-[12px] text-gray-500">
              {t('sovereignTenants.status.provisioning')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
          <ShieldOff className="w-5 h-5 text-gray-500" />
          <div>
            <p className="text-[20px] leading-6 font-medium text-gray-800">
              {counts.suspended}
            </p>
            <p className="text-[12px] text-gray-500">
              {t('sovereignTenants.status.suspended')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
          <XCircle className="w-5 h-5 text-red-500" />
          <div>
            <p className="text-[20px] leading-6 font-medium text-gray-800">
              {counts.failed}
            </p>
            <p className="text-[12px] text-gray-500">
              {t('sovereignTenants.status.failed')}
            </p>
          </div>
        </div>
      </div>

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
            placeholder={t('sovereignTenants.searchPlaceholder')}
            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white"
          />
        </div>
        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus size={15} />
          {t('sovereignTenants.createBtn')}
        </button>
      </div>

      {filtered.length === 0 && search ? (
        <EmptyState
          icon={Building2}
          title={t('sovereignTenants.noSearchResults', { query: search })}
          description={t('sovereignTenants.noFilterResultsDescription')}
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
