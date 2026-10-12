import { useTranslation } from 'react-i18next';
import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Ban,
  RefreshCw,
  Eye,
  EyeOff,
  Pencil,
  Package,
  Shield,
  Download,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  FileSignature,
  Clock,
  AlertCircle,
  X,
} from 'lucide-react';
import { reportGlobalInfo } from '@/common/utils/globalNotificationStore';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import Tabs from '@/common/components/ui/Tabs';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { formatDateTime } from '@/common/utils/datetime';
import {
  usePublication,
  useTransfers,
  useAudit,
  usePolicies,
  useDataspaceRoles,
} from '../hooks';
import type {
  PublicationStatus,
  Visibility,
  TransferStatus,
  PolicyTemplate,
  AuditEvent,
  AuditEventType,
} from '../interface';
import { POLICY_CLAUSE_STYLE, describeRule } from '../policy-utils';
import PublishModal from '../components/PublishModal';

type Tab = 'overview' | 'requests' | 'audit';

// Hardcoded here for now — not shared components.
const PUBLICATION_STATUS_STYLE: Record<
  PublicationStatus,
  { labelKey: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  // Same visual treatment as PENDING_APPROVAL — from the submitter's own
  // view both stages just read as "still pending," whichever team/org
  // admin is currently sitting with it.
  PENDING_TEAM_REVIEW: {
    labelKey: 'dataspace.publicationDetail.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  PENDING_APPROVAL: {
    labelKey: 'dataspace.publicationDetail.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  // Distinct from the other pending states: this one is back in the
  // drafter's own court, not awaiting anyone else's review.
  CHANGES_REQUESTED: {
    labelKey: 'dataspace.publicationDetail.statusChangesRequested',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Pencil,
  },
  APPROVED: {
    labelKey: 'dataspace.publicationDetail.statusLive',
    cls: 'bg-primary-50 text-primary-700 border border-primary-200',
    iconBg: 'bg-primary/15',
    icon: CheckCircle2,
  },
  REJECTED: {
    labelKey: 'dataspace.publicationDetail.statusRejected',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: XCircle,
  },
  DATASPACE_REFUSED: {
    labelKey: 'dataspace.publicationDetail.statusRefusedByDataspace',
    cls: 'bg-orange-50 text-orange-700 border border-orange-200',
    iconBg: 'bg-orange-100',
    icon: ShieldAlert,
  },
  REVOKED: {
    labelKey: 'dataspace.publicationDetail.statusRevoked',
    cls: 'bg-gray-50 text-gray-600 border border-gray-200',
    iconBg: 'bg-gray-200',
    icon: Ban,
  },
};

function PublicationStatusChip({
  status,
  visibility,
}: {
  status: PublicationStatus;
  visibility?: Visibility;
}) {
  const { t } = useTranslation();
  const s = PUBLICATION_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span className="inline-flex items-center gap-1.5">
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
      {status === 'APPROVED' && visibility === 'UNLISTED' && (
        <span className="text-[11px] text-[#6b7280] italic">
          {t('dataspace.publicationDetail.unlistedBadge')}
        </span>
      )}
    </span>
  );
}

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

function PolicySummary({ policy }: { policy: PolicyTemplate }) {
  const { t } = useTranslation();
  return (
    <div className="bg-gray-50 rounded-[12px] border border-[#e5e7eb] p-4">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
          <Shield className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#111827]">{policy.name}</p>
          <p className="text-xs text-[#6b7280] mt-0.5">{policy.summary}</p>
          <ul className="mt-3 space-y-1.5">
            {policy.clauses.map((c, i) => {
              const { icon: Icon, cls, labelKey } = POLICY_CLAUSE_STYLE[c.type];
              return (
                <li
                  key={i}
                  className="flex items-start gap-2 text-xs text-[#374151]"
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`} />
                  <span>
                    <span className={`font-medium ${cls}`}>{t(labelKey)}</span>{' '}
                    {describeRule(c, t)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

const DATASPACE_EVENT_META: Record<
  AuditEventType,
  { color: string; icon: ReactNode }
> = {
  CATALOGUE_VIEWED: { color: '#2563eb', icon: <Eye size={20} /> },
  TRANSFER_REQUESTED: {
    color: 'rgb(var(--color-primary))',
    icon: <Download size={20} />,
  },
  POLICY_CHECK_PASSED: { color: '#059669', icon: <Shield size={20} /> },
  POLICY_CHECK_FAILED: { color: '#dc2626', icon: <ShieldAlert size={20} /> },
  PUBLICATION_APPROVED: {
    color: '#059669',
    icon: <CheckCircle2 size={20} />,
  },
  PUBLICATION_REJECTED: { color: '#dc2626', icon: <XCircle size={20} /> },
  PUBLICATION_DATASPACE_REFUSED: {
    color: '#ea580c',
    icon: <ShieldAlert size={20} />,
  },
  PUBLICATION_REVOKED: { color: '#dc2626', icon: <Ban size={20} /> },
  AGREEMENT_SIGNED: { color: '#9333ea', icon: <FileSignature size={20} /> },
};

function auditEventsToActivityFeedItems(events: AuditEvent[]) {
  return events.map((e) => ({
    id: e.id,
    event_type: e.type,
    resource_name: e.assetName ? `${e.detail} (${e.assetName})` : e.detail,
    user_name: e.actorOrg,
    timestamp: e.timestamp,
  }));
}

export default function PublicationDetailView() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = router.query;
  const pubId = typeof id === 'string' ? id : undefined;

  const { data: publication, isLoading } = usePublication(pubId);
  const { data: transfers } = useTransfers(pubId);
  const { data: audit, isLoading: auditLoading } = useAudit(pubId);
  const { data: policies } = usePolicies();
  const { isUser, isManager } = useDataspaceRoles();

  const [tab, setTab] = useState<Tab>('overview');
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [republishOpen, setRepublishOpen] = useState(false);
  const [successAction, setSuccessAction] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const policy = useMemo(
    () => policies?.find((p) => p.id === publication?.policyId),
    [policies, publication]
  );

  useSetLastBreadcrumb(publication?.dataProductName);

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }
  if (!publication) {
    return (
      <div className="text-center py-24 text-[#6b7280]">
        {t('dataspace.publicationDetail.publicationNotFoundMessage')}
      </div>
    );
  }

  // Revoking (and relisting) a live publication is the manager's; editing,
  // withdrawing and republishing are drafting, the user's (ADR §2).
  const canRevoke = isManager && publication.status === 'APPROVED';
  const canRepublish =
    isUser &&
    (publication.status === 'REVOKED' ||
      publication.status === 'REJECTED' ||
      publication.status === 'DATASPACE_REFUSED');
  const canEdit = isUser && publication.status === 'PENDING_APPROVAL';

  const handleRevoke = () => {
    setRevokeOpen(false);
    setSuccessAction({
      title: t('dataspace.publicationDetail.revokedSuccessTitle'),
      message: t('dataspace.publicationDetail.publicationRevokedToast'),
    });
  };
  const handleVisibility = () => {
    setVisibilityOpen(false);
    setSuccessAction({
      title: t('dataspace.publicationDetail.visibilitySuccessTitle'),
      message:
        publication.visibility === 'LISTED'
          ? t('dataspace.publicationDetail.publicationUnlistedToast')
          : t('dataspace.publicationDetail.publicationListedToast'),
    });
  };
  const handleCancel = () => {
    setCancelOpen(false);
    router.push('/dataspace/publications?cancelled=1');
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium border bg-primary/10 text-primary-700 border-primary/20">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          {t('dataspace.publicationDetail.sharingBadgeLabel')}
        </span>
        <span className="text-[13px] text-[#6b7280]">
          {t('dataspace.publicationDetail.sharingDescription')}
        </span>
      </div>

      <PageHeading
        title={publication.dataProductName}
        subtitle={
          <span className="inline-flex items-center gap-2">
            <PublicationStatusChip
              status={publication.status}
              visibility={publication.visibility}
            />
            <span className="text-[#6b7280]">
              {t('dataspace.publicationDetail.inDataspaceConnector')}{' '}
              <span className="font-medium text-[#374151]">
                {publication.dataspaceName}
              </span>{' '}
              {t('dataspace.publicationDetail.assetIdLabel', {
                assetId: publication.assetId,
              })}
            </span>
          </span>
        }
        action={
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <>
                <Button
                  variant="neutral"
                  size="md"
                  icon={Pencil}
                  onClick={() =>
                    reportGlobalInfo(
                      'dataspace-edit-wizard-placeholder',
                      t(
                        'dataspace.publicationDetail.editWizardPlaceholderToast'
                      )
                    )
                  }
                >
                  {t('dataspace.publicationDetail.editButton')}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  icon={X}
                  onClick={() => setCancelOpen(true)}
                >
                  {t('dataspace.publicationDetail.cancelSubmissionButton')}
                </Button>
              </>
            )}
            {canRevoke && (
              <>
                <Button
                  variant="neutral"
                  size="md"
                  icon={publication.visibility === 'LISTED' ? EyeOff : Eye}
                  onClick={() => setVisibilityOpen(true)}
                >
                  {publication.visibility === 'LISTED'
                    ? t('dataspace.publicationDetail.makeUnlistedButton')
                    : t('dataspace.publicationDetail.makeListedButton')}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  icon={Ban}
                  onClick={() => setRevokeOpen(true)}
                >
                  {t('dataspace.publicationDetail.revokeButton')}
                </Button>
              </>
            )}
            {canRepublish && (
              <Button
                variant="primary"
                size="md"
                icon={RefreshCw}
                onClick={() => setRepublishOpen(true)}
              >
                {t('dataspace.publicationDetail.republishButton')}
              </Button>
            )}
          </div>
        }
      />

      {publication.status === 'REJECTED' && publication.rejectedReason && (
        <div className="bg-red-50 border border-red-200 rounded-[12px] p-4 mb-6">
          <p className="text-sm font-medium text-red-900 mb-1">
            {t('dataspace.publicationDetail.approvalRejectedHeading')}
          </p>
          <p className="text-sm text-red-800">{publication.rejectedReason}</p>
        </div>
      )}

      {publication.status === 'CHANGES_REQUESTED' &&
        publication.changesRequestedReason && (
          <div className="bg-amber-50 border border-amber-200 rounded-[12px] p-4 mb-6">
            <p className="text-sm font-medium text-amber-900 mb-1">
              {t('dataspace.publicationDetail.changesRequestedHeading')}
            </p>
            <p className="text-sm text-amber-800">
              {publication.changesRequestedReason}
            </p>
          </div>
        )}

      {publication.status === 'DATASPACE_REFUSED' &&
        publication.dataspaceRefusedReason && (
          <div className="bg-orange-50 border border-orange-200 rounded-[12px] p-4 mb-6">
            <p className="text-sm font-medium text-orange-900 mb-1">
              {t('dataspace.publicationDetail.refusedByDataspaceHeading')}
            </p>
            <p className="text-sm text-orange-800">
              {publication.dataspaceRefusedReason}
            </p>
          </div>
        )}

      {/* Sub-tabs (inner) */}
      <Tabs<Tab>
        tabs={[
          {
            key: 'overview',
            label: t('dataspace.publicationDetail.overviewTab'),
          },
          {
            key: 'requests',
            label: t('dataspace.publicationDetail.requestsTab'),
            count: transfers?.length,
          },
          { key: 'audit', label: t('dataspace.publicationDetail.auditTab') },
        ]}
        activeKey={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Asset details */}
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.assetDetailsHeading')}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">
                    {t('dataspace.publicationDetail.sourceDataProductLabel')}
                  </p>
                  <Link
                    href={`/data-products/${publication.dataProductId}`}
                    className="text-sm text-primary-700 hover:text-primary-800 font-medium inline-flex items-center gap-1 min-w-0"
                  >
                    <Package className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">
                      {publication.dataProductName}
                    </span>
                  </Link>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">
                    {t('dataspace.publicationDetail.domainLabel')}
                  </p>
                  <p className="text-sm text-[#111827] truncate">
                    {publication.dataProductDomain}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">
                    {t('dataspace.publicationDetail.outputPortLabel')}
                  </p>
                  <p className="text-sm text-[#111827] font-mono break-all">
                    {publication.outputPort}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">
                    {t('dataspace.publicationDetail.dataspaceLabel')}
                  </p>
                  <p className="text-sm text-[#111827] truncate">
                    {publication.dataspaceName}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-[#6b7280] mb-1">
                    {t('dataspace.publicationDetail.descriptionLabel')}
                  </p>
                  <p className="text-sm text-[#374151] leading-6">
                    {publication.description}
                  </p>
                </div>
              </div>
            </div>

            {/* Policy */}
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.governingPolicyHeading')}
              </h3>
              {policy && <PolicySummary policy={policy} />}
            </div>
          </div>

          {/* Right column — timeline of state changes */}
          <div className="space-y-6">
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.timelineHeading')}
              </h3>
              <ol className="space-y-4 text-sm">
                <li>
                  <p className="text-xs text-[#6b7280]">
                    {t('dataspace.publicationDetail.timelineSubmittedLabel')}
                  </p>
                  <p className="text-[#111827]">
                    {formatDateTime(publication.submittedAt)}
                  </p>
                  <p className="text-xs text-[#6b7280]">
                    {t('dataspace.publicationDetail.timelineByLabel', {
                      name: publication.submittedBy,
                    })}
                  </p>
                </li>
                {publication.approvedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">
                      {t('dataspace.publicationDetail.timelineApprovedLabel')}
                    </p>
                    <p className="text-[#111827]">
                      {formatDateTime(publication.approvedAt)}
                    </p>
                    <p className="text-xs text-[#6b7280]">
                      {t('dataspace.publicationDetail.timelineByLabel', {
                        name: publication.approvedBy,
                      })}
                    </p>
                  </li>
                )}
                {publication.revokedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">
                      {t('dataspace.publicationDetail.timelineRevokedLabel')}
                    </p>
                    <p className="text-[#111827]">
                      {formatDateTime(publication.revokedAt)}
                    </p>
                  </li>
                )}
              </ol>
            </div>

            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.trafficHeading')}
              </h3>
              <div className="flex justify-between mb-3">
                <span className="text-sm text-[#6b7280]">
                  {t('dataspace.publicationDetail.catalogueViewsLabel')}
                </span>
                <span className="text-sm font-medium text-[#111827]">
                  {publication.viewsCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-[#6b7280]">
                  {t('dataspace.publicationDetail.trafficRequestsLabel')}
                </span>
                <span className="text-sm font-medium text-[#111827]">
                  {publication.requestsCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'requests' && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden">
          <EntityTable
            bare
            rowKey={(t) => t.id}
            rows={transfers ?? []}
            emptyState={
              <div className="py-16 text-center text-[#6b7280]">
                {t('dataspace.publicationDetail.noRequestsEmptyState')}
              </div>
            }
            columns={[
              {
                key: 'org',
                header: t('dataspace.publicationDetail.requestingOrgColumn'),
                mobilePrimary: true,
                render: (t) => (
                  <div>
                    <p className="text-[15px] font-semibold text-[#0b0b0b] truncate">
                      {t.requesterOrg}
                    </p>
                    <p className="text-xs text-[#6b7280] font-mono mt-0.5 truncate">
                      {t.requesterDid}
                    </p>
                  </div>
                ),
              },
              {
                key: 'agreement',
                header: t('dataspace.publicationDetail.agreementColumn'),
                render: (t) => (
                  <span className="text-sm text-[#374151] font-mono truncate block">
                    {t.agreementId}
                  </span>
                ),
              },
              {
                key: 'requested',
                header: t('dataspace.publicationDetail.requestedColumn'),
                render: (t) => (
                  <span className="text-sm text-[#6b7280]">
                    {formatDateTime(t.requestedAt)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: t('dataspace.publicationDetail.requestStatusColumn'),
                render: (t) => <TransferStatusChip status={t.status} />,
              },
            ]}
          />
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
          <h3 className="text-base font-medium text-[#111827] mb-4">
            {t('dataspace.publicationDetail.auditTrailHeading')}
          </h3>
          <ActivityFeed
            activities={auditEventsToActivityFeedItems(audit ?? [])}
            isLoading={auditLoading}
            noActivityLabel={t(
              'dataspace.publicationDetail.noAuditEventsLabel'
            )}
            eventMeta={DATASPACE_EVENT_META}
          />
        </div>
      )}

      <PublishModal
        isOpen={republishOpen}
        onClose={() => setRepublishOpen(false)}
        preselectedDataProductId={publication.dataProductId}
      />

      {/* Confirm modals */}
      {revokeOpen && (
        <ConfirmationModal
          onClose={() => setRevokeOpen(false)}
          variant="danger"
          title={t('dataspace.publicationDetail.revokeConfirmTitle')}
          message={t('dataspace.publicationDetail.revokeConfirmMessage')}
          confirmLabel={t('dataspace.publicationDetail.revokeConfirmButton')}
          cancelLabel={t('dataspace.publicationDetail.cancelButton')}
          onConfirm={handleRevoke}
        />
      )}
      {visibilityOpen && (
        <ConfirmationModal
          onClose={() => setVisibilityOpen(false)}
          variant="warning"
          title={
            publication.visibility === 'LISTED'
              ? t('dataspace.publicationDetail.makeUnlistedConfirmTitle')
              : t('dataspace.publicationDetail.makeListedConfirmTitle')
          }
          message={
            publication.visibility === 'LISTED'
              ? t('dataspace.publicationDetail.makeUnlistedConfirmMessage')
              : t('dataspace.publicationDetail.makeListedConfirmMessage')
          }
          confirmLabel={t('dataspace.publicationDetail.confirmButton')}
          cancelLabel={t('dataspace.publicationDetail.cancelButton')}
          onConfirm={handleVisibility}
        />
      )}
      {cancelOpen && (
        <ConfirmationModal
          onClose={() => setCancelOpen(false)}
          variant="danger"
          title={t('dataspace.publicationDetail.cancelSubmissionConfirmTitle')}
          message={t(
            'dataspace.publicationDetail.cancelSubmissionConfirmMessage'
          )}
          confirmLabel={t('dataspace.publicationDetail.cancelSubmissionButton')}
          cancelLabel={t('dataspace.publicationDetail.keepItButton')}
          onConfirm={handleCancel}
        />
      )}
      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={successAction.title}
          message={successAction.message}
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
}
