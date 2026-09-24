import { useTranslation } from 'react-i18next';
import { useMemo, useState, type ReactNode } from 'react';
import { Send, Download, Ban, Building2, Eye } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import Tabs from '@/common/components/ui/Tabs';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Modal from '@/common/components/ui/Modal';
import { Status } from '@/common/components/ui/Status';
import { formatDateTime } from '@/common/utils/datetime';
import { useMyRequests, useDataspaceTabs } from '../hooks';
import type { MyRequest, MyRequestStatus } from '../interface';

type FilterKey = 'all' | MyRequestStatus;

// Reuses the same vocabulary/translations as the request-status chip already
// shown on the catalogue asset detail page (dataspace.catalogueAssetDetail.*)
// so a request looks identical wherever it's shown. AWAITING_DELIVERY keeps
// its own brand-primary teal pill there too — Status has no teal variant and
// it's the one state meant to visually stand out as "ready for you".
const MY_REQUEST_STATUS_KEY: Record<
  Exclude<MyRequestStatus, 'AWAITING_DELIVERY'>,
  { status: string; labelKey: string; icon?: ReactNode }
> = {
  PENDING_PROVIDER_REVIEW: {
    status: 'pending',
    labelKey:
      'dataspace.catalogueAssetDetail.requestStatusPendingProviderReview',
  },
  AGREEMENT_SIGNED: {
    status: 'approved',
    labelKey: 'dataspace.catalogueAssetDetail.requestStatusAgreementSigned',
  },
  DECLINED: {
    status: 'unknown',
    labelKey: 'dataspace.catalogueAssetDetail.requestStatusDeclined',
    icon: <Ban className="h-3 w-3 flex-shrink-0" />,
  },
  ERROR: {
    status: 'error',
    labelKey: 'dataspace.catalogueAssetDetail.requestStatusError',
  },
};

function MyRequestStatusChip({ status }: { status: MyRequestStatus }) {
  const { t } = useTranslation();
  if (status === 'AWAITING_DELIVERY') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200">
        <span className="inline-flex items-center justify-center rounded-full p-0.5 bg-primary/15">
          <Download className="h-3 w-3 flex-shrink-0" />
        </span>
        {t('dataspace.catalogueAssetDetail.readyToConsume')}
      </span>
    );
  }
  const cfg = MY_REQUEST_STATUS_KEY[status];
  return <Status status={cfg.status} label={t(cfg.labelKey)} icon={cfg.icon} />;
}

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'all', labelKey: 'dataspace.myRequestsList.filterAll' },
  {
    key: 'PENDING_PROVIDER_REVIEW',
    labelKey: 'dataspace.myRequestsList.filterPendingProviderReview',
  },
  {
    key: 'AGREEMENT_SIGNED',
    labelKey: 'dataspace.myRequestsList.filterAgreementSigned',
  },
  {
    key: 'AWAITING_DELIVERY',
    labelKey: 'dataspace.myRequestsList.filterAwaitingDelivery',
  },
  { key: 'DECLINED', labelKey: 'dataspace.myRequestsList.filterDeclined' },
  { key: 'ERROR', labelKey: 'dataspace.myRequestsList.filterError' },
];

function matchesSearch(r: MyRequest, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    r.assetName.toLowerCase().includes(s) ||
    r.providerOrg.toLowerCase().includes(s) ||
    r.dataspaceName.toLowerCase().includes(s)
  );
}

function matchesFilter(r: MyRequest, key: FilterKey) {
  return key === 'all' ? true : r.status === key;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] uppercase tracking-wide text-gray-400">
        {label}
      </span>
      <div className="text-[14px] text-gray-800">{children}</div>
    </div>
  );
}

function RequestDetailModal({
  request,
  onClose,
}: {
  request: MyRequest | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';

  return (
    <Modal
      isOpen={request !== null}
      onClose={onClose}
      maxWidth="560px"
      title={t('dataspace.myRequestsList.detailTitle')}
    >
      {request && (
        <div className="flex flex-col gap-6">
          <Field label={t('dataspace.myRequestsList.statusLabel')}>
            <MyRequestStatusChip status={request.status} />
          </Field>

          <Field label={t('dataspace.myRequestsList.assetLabel')}>
            {request.assetName}
          </Field>

          <Field label={t('dataspace.myRequestsList.providerLabel')}>
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              {request.providerOrg}
            </span>
          </Field>

          <Field label={t('dataspace.myRequestsList.dataspaceLabel')}>
            {request.dataspaceName}
          </Field>

          <Field label={t('dataspace.myRequestsList.policyLabel')}>
            {request.policyName}
          </Field>

          {request.agreementId && (
            <Field label={t('dataspace.myRequestsList.agreementLabel')}>
              <span className="font-mono text-[13px]">
                {request.agreementId}
              </span>
            </Field>
          )}

          <Field label={t('dataspace.myRequestsList.purposeLabel')}>
            <p className="bg-gray-50 border border-gray-200 rounded-[10px] px-3 py-2.5 leading-relaxed">
              {request.purpose}
            </p>
          </Field>

          {request.status === 'DECLINED' && request.declineReason && (
            <div className="rounded-[10px] border border-gray-200 bg-gray-50 px-3 py-2.5">
              <p className="text-[13px] text-gray-700 leading-relaxed">
                <span className="font-medium">
                  {request.declinedAutomatically
                    ? t('dataspace.catalogueAssetDetail.reasonLabel')
                    : t('dataspace.catalogueAssetDetail.providerReasonLabel')}
                </span>{' '}
                {request.declineReason}
              </p>
            </div>
          )}

          {request.status === 'ERROR' && request.errorMessage && (
            <div className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-[13px] text-red-700 leading-relaxed">
                <span className="font-medium">
                  {t('dataspace.myRequestsList.errorLabel')}
                </span>{' '}
                {request.errorMessage}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100">
            <Field label={t('dataspace.myRequestsList.sentLabel')}>
              {formatDateTime(request.requestedAt, dateLocale)}
            </Field>
            <Field label={t('dataspace.myRequestsList.lastUpdateLabel')}>
              {formatDateTime(request.lastUpdatedAt, dateLocale)}
            </Field>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function MyRequestsListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const { data, isLoading } = useMyRequests();
  const dsTabs = useDataspaceTabs();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<MyRequest | null>(null);

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter(
      (r) => matchesFilter(r, filter) && matchesSearch(r, search)
    );
  }, [data, filter, search]);

  // Counts reflect the current search term but not the currently selected
  // status filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = (data ?? []).filter((r) => matchesSearch(r, search));
    return Object.fromEntries(
      FILTERS.map((f) => [
        f.key,
        searched.filter((r) => matchesFilter(r, f.key)).length,
      ])
    ) as Record<FilterKey, number>;
  }, [data, search]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.myRequestsList.pageTitle')}
        subtitle={t('dataspace.myRequestsList.pageSubtitle')}
        className="mb-0"
      />
      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.myRequestsList.searchPlaceholder')}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.myRequestsList.filtersLabel')}
          clearLabel={t('dataspace.myRequestsList.clearAllLabel')}
          activeCount={filter !== 'all' ? 1 : 0}
          onClear={() => setFilter('all')}
          sections={[
            {
              type: 'radio-list',
              label: t('dataspace.myRequestsList.statusFilterSectionLabel'),
              value: filter,
              onChange: (v) => setFilter(v as FilterKey),
              options: FILTERS.map((f) => ({
                value: f.key,
                label: t(f.labelKey),
                count: filterCounts[f.key],
              })),
            },
          ]}
        />
      </div>

      <EntityTable<MyRequest>
        rowKey={(r) => r.id}
        rows={filtered}
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Send}
            title={
              search
                ? t('dataspace.myRequestsList.noRequestsMatchSearch', {
                    search,
                  })
                : (data ?? []).length === 0
                  ? t('dataspace.myRequestsList.noRequestsYet')
                  : t('dataspace.myRequestsList.noRequestsMatchFilters')
            }
            description={
              (data ?? []).length === 0 && !search && filter === 'all'
                ? t('dataspace.myRequestsList.browseCatalogueDesc')
                : t('dataspace.myRequestsList.adjustSearchOrFilterDesc')
            }
          />
        }
        columns={
          [
            {
              key: 'asset',
              header: t('dataspace.myRequestsList.assetColumnHeader'),
              mobilePrimary: true,
              render: (r) => (
                <div>
                  <p className="text-[15px] font-semibold text-gray-900 truncate">
                    {r.assetName}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5 truncate">
                    {r.dataspaceName}
                  </p>
                </div>
              ),
            },
            {
              key: 'provider',
              header: t('dataspace.myRequestsList.providerColumnHeader'),
              render: (r) => (
                <span className="text-sm text-gray-700 truncate block">
                  {r.providerOrg}
                </span>
              ),
            },
            {
              key: 'requested',
              header: t('dataspace.myRequestsList.requestedColumnHeader'),
              render: (r) => (
                <span className="text-sm text-gray-500">
                  {formatDateTime(r.requestedAt, dateLocale)}
                </span>
              ),
            },
            {
              key: 'status',
              header: t('dataspace.myRequestsList.statusColumnHeader'),
              render: (r) => <MyRequestStatusChip status={r.status} />,
            },
            {
              key: 'action',
              header: '',
              mobileHideLabel: true,
              render: (r) => (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setViewing(r)}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium h-[30px] px-3 rounded-[8px] border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-primary/40"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t('dataspace.myRequestsList.viewLink')}
                  </button>
                </div>
              ),
            },
          ] satisfies Column<MyRequest>[]
        }
      />

      <RequestDetailModal request={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
