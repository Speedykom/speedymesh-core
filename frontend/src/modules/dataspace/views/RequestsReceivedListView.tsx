import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import {
  Inbox,
  Building2,
  Eye,
  Clock,
  CheckCircle2,
  Ban,
  AlertCircle,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import Tabs from '@/common/components/ui/Tabs';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Modal from '@/common/components/ui/Modal';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Button from '@/common/components/ui/Button';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import { reportGlobalSuccess } from '@/common/utils/globalNotificationStore';
import { formatDateTime } from '@/common/utils/datetime';
import { useTransfers, useDataspaceTabs, useCurrentUserName } from '../hooks';
import type { Transfer, TransferStatus } from '../interface';

type FilterKey = 'all' | TransferStatus;

// Reuses the same vocabulary/translations as the transfer-status chip already
// shown on a publication's own detail page (dataspace.publicationDetail.*) so
// a request looks identical wherever it's shown.
const TRANSFER_STATUS_STYLE: Record<
  TransferStatus,
  { labelKey: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  REQUESTED: {
    labelKey: 'dataspace.publicationDetail.transferStatusAwaitingReview',
    cls: 'bg-blue-50 text-blue-700 border border-blue-200',
    iconBg: 'bg-blue-100',
    icon: Clock,
  },
  AWAITING_DELIVERY: {
    labelKey: 'dataspace.publicationDetail.transferStatusApproved',
    cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    iconBg: 'bg-emerald-100',
    icon: CheckCircle2,
  },
  DECLINED: {
    labelKey: 'dataspace.publicationDetail.transferStatusDeclined',
    cls: 'bg-gray-50 text-gray-600 border border-gray-200',
    iconBg: 'bg-gray-200',
    icon: Ban,
  },
  ERROR: {
    labelKey: 'dataspace.publicationDetail.transferStatusError',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: AlertCircle,
  },
};

function TransferStatusChip({ status }: { status: TransferStatus }) {
  const { t } = useTranslation();
  const s = TRANSFER_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}
    >
      <span
        className={`inline-flex items-center justify-center rounded-full p-0.5 ${s.iconBg}`}
      >
        <Icon className="h-3 w-3 flex-shrink-0" />
      </span>
      {t(s.labelKey)}
    </span>
  );
}

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'all', labelKey: 'dataspace.requestsReceivedList.filterAll' },
  {
    key: 'REQUESTED',
    labelKey: 'dataspace.publicationDetail.transferStatusAwaitingReview',
  },
  {
    key: 'AWAITING_DELIVERY',
    labelKey: 'dataspace.publicationDetail.transferStatusApproved',
  },
  {
    key: 'DECLINED',
    labelKey: 'dataspace.publicationDetail.transferStatusDeclined',
  },
  { key: 'ERROR', labelKey: 'dataspace.publicationDetail.transferStatusError' },
];

function matchesSearch(r: Transfer, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    r.requesterOrg.toLowerCase().includes(s) ||
    r.assetName.toLowerCase().includes(s) ||
    r.agreementId.toLowerCase().includes(s)
  );
}

function matchesFilter(r: Transfer, key: FilterKey) {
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
  transfer,
  onClose,
}: {
  transfer: Transfer | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';

  return (
    <Modal
      isOpen={transfer !== null}
      onClose={onClose}
      maxWidth="560px"
      title={t('dataspace.requestsReceivedList.detailTitle')}
      subtitle={transfer ? `#${transfer.id}` : undefined}
    >
      {transfer && (
        <div className="flex flex-col gap-6">
          <Field label={t('dataspace.requestsReceivedList.statusLabel')}>
            <TransferStatusChip status={transfer.status} />
          </Field>

          {transfer.status === 'DECLINED' && transfer.declineReason && (
            <div className="rounded-[10px] border border-gray-200 bg-gray-50 px-3 py-2.5">
              <p className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">
                {transfer.declinedAutomatically
                  ? t('dataspace.requestsReceivedList.declineReasonAutoLabel')
                  : t(
                      'dataspace.requestsReceivedList.declineReasonManualLabel'
                    )}
              </p>
              <p className="text-[13px] text-gray-700 leading-relaxed">
                {transfer.declineReason}
              </p>
            </div>
          )}

          {transfer.status === 'ERROR' && transfer.errorMessage && (
            <div className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-[13px] text-red-700 leading-relaxed">
                <span className="font-medium">
                  {t('dataspace.requestsReceivedList.errorLabel')}
                </span>{' '}
                {transfer.errorMessage}
              </p>
            </div>
          )}

          <Field label={t('dataspace.requestsReceivedList.requestingOrgLabel')}>
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              {transfer.requesterOrg}
            </span>
            <span className="block text-xs text-gray-400 font-mono mt-0.5">
              {transfer.requesterDid}
            </span>
          </Field>

          <Field
            label={t('dataspace.requestsReceivedList.assetRequestedLabel')}
          >
            {transfer.assetName}
          </Field>

          {transfer.requesterPurpose && (
            <Field
              label={t('dataspace.requestsReceivedList.justificationLabel')}
            >
              <p className="bg-gray-50 border border-gray-200 rounded-[10px] px-3 py-2.5 leading-relaxed">
                {transfer.requesterPurpose}
              </p>
            </Field>
          )}

          <Field label={t('dataspace.requestsReceivedList.agreementLabel')}>
            <span className="font-mono text-[13px]">
              {transfer.agreementId}
            </span>
          </Field>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100">
            <Field label={t('dataspace.requestsReceivedList.receivedLabel')}>
              {formatDateTime(transfer.requestedAt, dateLocale)}
            </Field>
            <Field label={t('dataspace.requestsReceivedList.lastUpdateLabel')}>
              {formatDateTime(transfer.lastUpdatedAt, dateLocale)}
            </Field>
          </div>

          {transfer.status === 'DECLINED' && transfer.declinedAutomatically && (
            <p className="text-xs text-gray-400 italic">
              {t('dataspace.requestsReceivedList.declinedAutomaticallyNote')}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

function DeclineRequestModal({
  transfer,
  onClose,
  onSubmit,
}: {
  transfer: Transfer | null;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [error, setError] = useState(false);

  const close = () => {
    setReason('');
    setError(false);
    onClose();
  };

  const submit = () => {
    if (reason.trim().length === 0) {
      setError(true);
      return;
    }
    onSubmit(reason.trim());
    setReason('');
    setError(false);
  };

  return (
    <Modal
      isOpen={transfer !== null}
      onClose={close}
      maxWidth="480px"
      title={t('dataspace.requestsReceivedList.declineModalTitle')}
      footer={
        <>
          <Button variant="neutral" size="sm" onClick={close}>
            {t('dataspace.requestsReceivedList.cancelButton')}
          </Button>
          <Button variant="danger" size="sm" onClick={submit}>
            {t('dataspace.requestsReceivedList.submitDeclineButton')}
          </Button>
        </>
      }
    >
      <Textarea
        label={t('dataspace.requestsReceivedList.declineReasonLabel')}
        placeholder={t(
          'dataspace.requestsReceivedList.declineReasonPlaceholder'
        )}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (error) setError(false);
        }}
        error={
          error
            ? t('dataspace.requestsReceivedList.declineReasonRequiredError')
            : undefined
        }
        rows={4}
      />
    </Modal>
  );
}

export default function RequestsReceivedListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const router = useRouter();
  const currentUser = useCurrentUserName();
  const { data, isLoading } = useTransfers();
  const dsTabs = useDataspaceTabs();

  const [transfers, setTransfers] = useState<Transfer[]>([]);
  useEffect(() => {
    if (data) setTransfers(data);
  }, [data]);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<Transfer | null>(null);
  const [declining, setDeclining] = useState<Transfer | null>(null);
  const [approving, setApproving] = useState<Transfer | null>(null);

  useEffect(() => {
    if (router.query.status === 'requested') setFilter('REQUESTED');
  }, [router.query.status]);

  const pendingCount = useMemo(
    () => transfers.filter((r) => r.status === 'REQUESTED').length,
    [transfers]
  );

  const filtered = useMemo(() => {
    return transfers.filter(
      (r) => matchesFilter(r, filter) && matchesSearch(r, search)
    );
  }, [transfers, filter, search]);

  // Counts reflect the current search term but not the currently selected
  // status filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = transfers.filter((r) => matchesSearch(r, search));
    return Object.fromEntries(
      FILTERS.map((f) => [
        f.key,
        searched.filter((r) => matchesFilter(r, f.key)).length,
      ])
    ) as Record<FilterKey, number>;
  }, [transfers, search]);

  const decide = (
    id: string,
    status: TransferStatus,
    extra?: Partial<Transfer>
  ) => {
    const now = new Date().toISOString();
    setTransfers((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status,
              lastUpdatedAt: now,
              decidedBy: currentUser,
              decidedAt: now,
              ...extra,
            }
          : r
      )
    );
  };

  const approve = (r: Transfer) => {
    decide(r.id, 'AWAITING_DELIVERY');
    reportGlobalSuccess(
      'dataspace-request-approved',
      t('dataspace.requestsReceivedList.approveToast')
    );
    setApproving(null);
  };

  const submitDecline = (reason: string) => {
    if (!declining) return;
    decide(declining.id, 'DECLINED', {
      declineReason: reason,
      declinedAutomatically: false,
    });
    reportGlobalSuccess(
      'dataspace-request-declined',
      t('dataspace.requestsReceivedList.declineToast')
    );
    setDeclining(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.requestsReceivedList.pageTitle')}
        subtitle={t('dataspace.requestsReceivedList.pageSubtitle')}
        className="mb-0"
      />
      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      {pendingCount > 0 && (
        <NotificationBanner
          variant="warning"
          icon={Inbox}
          title={t('dataspace.requestsReceivedList.newRequestsBannerTitle', {
            count: pendingCount,
          })}
          description={t(
            'dataspace.requestsReceivedList.newRequestsBannerDescription'
          )}
          action={{
            href: '/dataspace/requests-received?status=requested',
            label: t('dataspace.requestsReceivedList.newRequestsBannerAction'),
          }}
        />
      )}

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.requestsReceivedList.searchPlaceholder')}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.requestsReceivedList.filtersLabel')}
          clearLabel={t('dataspace.requestsReceivedList.clearAllLabel')}
          activeCount={filter !== 'all' ? 1 : 0}
          onClear={() => setFilter('all')}
          sections={[
            {
              type: 'radio-list',
              label: t(
                'dataspace.requestsReceivedList.statusFilterSectionLabel'
              ),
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

      <EntityTable<Transfer>
        rowKey={(r) => r.id}
        rows={filtered}
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Inbox}
            title={
              search
                ? t('dataspace.requestsReceivedList.noRequestsMatchSearch', {
                    search,
                  })
                : transfers.length === 0
                  ? t('dataspace.requestsReceivedList.noRequestsYet')
                  : t('dataspace.requestsReceivedList.noRequestsMatchFilters')
            }
            description={
              transfers.length === 0 && !search && filter === 'all'
                ? t('dataspace.requestsReceivedList.noIncomingRequestsDesc')
                : t('dataspace.requestsReceivedList.adjustSearchOrFilterDesc')
            }
          />
        }
        columns={
          [
            {
              key: 'org',
              header: t(
                'dataspace.requestsReceivedList.requestingOrgColumnHeader'
              ),
              mobilePrimary: true,
              render: (r) => (
                <div>
                  <p className="text-[15px] font-semibold text-gray-900 truncate">
                    {r.requesterOrg}
                  </p>
                  <p className="text-xs text-gray-500 font-mono mt-0.5 truncate">
                    {r.requesterDid}
                  </p>
                </div>
              ),
            },
            {
              key: 'asset',
              header: t('dataspace.requestsReceivedList.assetColumnHeader'),
              render: (r) => (
                <span className="text-sm text-gray-700 truncate block">
                  {r.assetName}
                </span>
              ),
            },
            {
              key: 'received',
              header: t('dataspace.requestsReceivedList.receivedColumnHeader'),
              render: (r) => (
                <span className="text-sm text-gray-500">
                  {formatDateTime(r.requestedAt, dateLocale)}
                </span>
              ),
            },
            {
              key: 'status',
              header: t('dataspace.requestsReceivedList.statusColumnHeader'),
              render: (r) => <TransferStatusChip status={r.status} />,
            },
            {
              key: 'action',
              header: '',
              widthClass: 'w-[260px]',
              mobileHideLabel: true,
              render: (r) => (
                <div className="flex items-center justify-end gap-2 flex-nowrap whitespace-nowrap">
                  {r.status === 'REQUESTED' && (
                    <>
                      <Button
                        variant="ghost-danger"
                        size="sm"
                        onClick={() => setDeclining(r)}
                      >
                        {t('dataspace.requestsReceivedList.declineAction')}
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setApproving(r)}
                      >
                        {t('dataspace.requestsReceivedList.approveAction')}
                      </Button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewing(r)}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium h-[30px] px-3 rounded-[8px] border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-primary/40"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t('dataspace.requestsReceivedList.viewLink')}
                  </button>
                </div>
              ),
            },
          ] satisfies Column<Transfer>[]
        }
      />

      <RequestDetailModal transfer={viewing} onClose={() => setViewing(null)} />
      <DeclineRequestModal
        transfer={declining}
        onClose={() => setDeclining(null)}
        onSubmit={submitDecline}
      />
      {approving && (
        <ConfirmationModal
          variant="success"
          title={t('dataspace.requestsReceivedList.approveModalTitle')}
          message={t('dataspace.requestsReceivedList.approveModalMessage', {
            org: approving.requesterOrg,
            asset: approving.assetName,
          })}
          confirmLabel={t('dataspace.requestsReceivedList.approveAction')}
          cancelLabel={t('dataspace.requestsReceivedList.cancelButton')}
          onConfirm={() => approve(approving)}
          onClose={() => setApproving(null)}
        />
      )}
    </div>
  );
}
