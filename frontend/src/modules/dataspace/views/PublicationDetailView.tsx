import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Ban,
  RefreshCw,
  Pencil,
  Package,
  ScrollText,
  Send,
  Shield,
  Trash2,
  Undo2,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Switch from '@/common/components/ui/Switch';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ErrorState } from '@/common/components/ui/ErrorState';
import Tabs from '@/common/components/ui/Tabs';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useCurrentUserId, useDataspaceRoles } from '../hooks';
import {
  useDeletePublicationMutation,
  useGetPublicationQuery,
  useListDataspacesQuery,
  useListTransfersQuery,
  useRevokePublicationMutation,
  useSetManualReviewMutation,
  useSubmitPublicationMutation,
  useWithdrawPublicationMutation,
  type ApiTransfer,
} from '../dataspace-api';
import { dataspaceNameById, publicationFromApi } from '../publication-mappers';
import {
  classifyPublicationError,
  isOwnPublication,
  publicationActions,
  publicationErrorMessageKey,
  publicationIdFromQuery,
  shouldRefreshAfterPublicationError,
} from '../publications';
import { POLICY_PRESETS } from '../policy-presets';
import type { SharedPublication } from '../interface';
import { POLICY_CLAUSE_STYLE, describeRule } from '../policy-utils';
import { formatBytes, REASON_MAX_LENGTH } from '../outgoing-requests';
import PublishModal from '../components/PublishModal';
import { DataspaceActivityFeed } from '../components/DataspaceActivityFeed';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PublicationStatusBadge, TransferStateBadge } from '../status';

type Tab = 'overview' | 'transfers' | 'audit';

// A transfer only exists once the publication went live. Enough to see what
// happened lately; the Transfers page has the rest.
const TRANSFERS_PAGE_SIZE = 20;

type Step = 'submit' | 'discard' | 'withdraw' | 'revoke';

function Field({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={wide ? 'col-span-2 min-w-0' : 'min-w-0'}>
      <p className="text-xs text-[#6b7280] mb-1">{label}</p>
      <div className="text-sm text-[#111827]">{children}</div>
    </div>
  );
}

function RulesSummary({ publication }: { publication: SharedPublication }) {
  const { t } = useTranslation();
  const preset = POLICY_PRESETS.find(
    (p) => p.id === publication.policyTemplateRef
  );
  if (publication.rules.length === 0) {
    return (
      <p className="text-sm text-[#6b7280]">
        {t('dataspace.myShares.noRules')}
      </p>
    );
  }
  return (
    <div className="bg-gray-50 rounded-[12px] border border-[#e5e7eb] p-4">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
          <Shield className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#111827]">
            {preset
              ? t('dataspace.myShares.basedOnTemplate', { name: preset.name })
              : t('dataspace.myShares.customRules')}
          </p>
          <ul className="mt-3 space-y-1.5">
            {publication.rules.map((rule) => {
              const {
                icon: Icon,
                cls,
                labelKey,
              } = POLICY_CLAUSE_STYLE[rule.type];
              return (
                <li
                  key={rule.id}
                  className="flex items-start gap-2 text-xs text-[#374151]"
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`} />
                  <span>
                    <span className={`font-medium ${cls}`}>{t(labelKey)}</span>{' '}
                    {describeRule(rule, t)}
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

function PublicationTransfers({ publicationId }: { publicationId: number }) {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const { data, isLoading, isError, refetch } = useListTransfersQuery({
    publication: publicationId,
    pageSize: TRANSFERS_PAGE_SIZE,
  });
  if (isError) {
    return (
      <ErrorState
        title={t('dataspace.transfers.loadFailed')}
        onRetry={() => refetch()}
        retryLabel={t('dataspace.publicationsList.retry')}
      />
    );
  }
  const rows = data?.results ?? [];
  return (
    <>
      <EntityTable<ApiTransfer>
        bare
        rowKey={(x) => x.id}
        rows={rows}
        isLoading={isLoading}
        loadingState={
          <div className="flex items-center justify-center py-12">
            <PageLoader />
          </div>
        }
        emptyState={
          <div className="py-16 text-center text-[#6b7280]">
            {t('dataspace.myShares.noTransfers')}
          </div>
        }
        columns={[
          {
            key: 'consumer',
            header: t('dataspace.transfers.consumerColumnHeader'),
            mobilePrimary: true,
            render: (x) => (
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#111827] truncate">
                  {x.consumer_name ||
                    t('dataspace.receivedRequests.unnamedRequester')}
                </p>
                <p
                  className="text-xs text-[#6b7280] font-mono mt-0.5 truncate"
                  title={x.consumer_did}
                >
                  {x.consumer_did}
                </p>
              </div>
            ),
          },
          {
            key: 'agreement',
            header: t('dataspace.publicationDetail.agreementColumn'),
            render: (x) => (
              <span
                className="text-sm text-[#374151] font-mono truncate block"
                title={x.agreement_id}
              >
                {x.agreement_id}
              </span>
            ),
          },
          {
            key: 'size',
            header: t('dataspace.transfers.sizeColumnHeader'),
            render: (x) => (
              <span className="text-sm text-[#374151]">
                {x.bytes_transferred === null
                  ? '—'
                  : formatBytes(x.bytes_transferred, dateLocale)}
              </span>
            ),
          },
          {
            key: 'created',
            header: t('dataspace.publicationDetail.requestedColumn'),
            render: (x) => (
              <span className="text-sm text-[#6b7280]">
                {formatDateTime(x.created_at, dateLocale)}
              </span>
            ),
          },
          {
            key: 'state',
            header: t('dataspace.transfers.stateColumnHeader'),
            render: (x) => <TransferStateBadge state={x.state} />,
          },
        ]}
      />
      {(data?.count ?? 0) > 0 && (
        <div className="px-4 py-3 border-t border-[#ebe6e8] text-right">
          <Link
            href={`/dataspace/transfers?publication=${publicationId}`}
            className="text-sm font-medium text-primary-700 hover:text-primary-800"
          >
            {t('dataspace.myShares.allTransfersLink', { count: data?.count })}
          </Link>
        </div>
      )}
    </>
  );
}

// Why the publication came back to its drafter or was refused, by stage.
function decisionHeadingKey(stage: string, decision: string): string {
  const who = stage === 'team' ? 'team' : 'organization';
  return decision === 'rejected'
    ? `dataspace.myShares.decision.${who}Rejected`
    : `dataspace.myShares.decision.${who}ChangesRequested`;
}

export default function PublicationDetailView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const rawId = router.query.id;
  const id = publicationIdFromQuery(rawId);

  const { isUser, isManager, isLoading: rolesLoading } = useDataspaceRoles();
  const currentUserId = useCurrentUserId();
  // Every dataspace role reads it; what they may do with it is
  // publicationActions' (ADR §2, SPEED-2223).
  const source = useGetPublicationQuery(id ?? 0, {
    skip: rolesLoading || id === undefined,
  });
  const { data: dataspaces } = useListDataspacesQuery(undefined, {
    skip: rolesLoading,
  });
  const publication: SharedPublication | undefined =
    source.data && publicationFromApi(source.data);

  const [submit] = useSubmitPublicationMutation();
  const [discard] = useDeletePublicationMutation();
  const [withdraw] = useWithdrawPublicationMutation();
  const [revoke] = useRevokePublicationMutation();
  const [setManualReview, { isLoading: switching }] =
    useSetManualReviewMutation();

  const [tab, setTab] = useState<Tab>('overview');
  const [step, setStep] = useState<Step | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [republishOpen, setRepublishOpen] = useState(false);
  // Set once an action sent the person back to My shares: the publication may
  // already be gone from what this page reads, and "not found" must not flash
  // while the page is leaving.
  const [leaving, setLeaving] = useState(false);

  useSetLastBreadcrumb(publication?.dataProductName);

  const notFound = (
    <div className="text-center py-24 text-[#6b7280]">
      {t('dataspace.publicationDetail.publicationNotFoundMessage')}
    </div>
  );

  if (typeof rawId === 'string' && id === undefined) return notFound;

  if (id === undefined || rolesLoading || source.isLoading || leaving) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (!publication) {
    const refused = classifyPublicationError(source.error);
    if (refused.kind === 'gone') return notFound;
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb]">
        <ErrorState
          title={t('dataspace.myShares.loadFailed')}
          description={refused.reasonKey ? t(refused.reasonKey) : undefined}
          onRetry={() => source.refetch()}
          retryLabel={t('dataspace.publicationsList.retry')}
        />
      </div>
    );
  }

  const actions = publicationActions(publication, {
    isUser,
    isManager,
    currentUserId,
  });
  const dataspaceLabel = dataspaceNameById(dataspaces, publication.dataspaceId);
  const date = (value: string | null) =>
    value ? formatDateTime(value, dateLocale) : '—';
  const showsTransfers =
    publication.status === 'APPROVED' || publication.status === 'REVOKED';

  const openStep = (next: Step) => {
    setStep(next);
    setStepError(null);
    setReason('');
    setReasonError(null);
    setNotice(null);
  };

  const confirmStep = async () => {
    if (!step) return;
    const trimmed = reason.trim();
    if (step === 'revoke' && !trimmed) {
      setReasonError(t('dataspace.myShares.fieldErrors.reasonRequired'));
      return;
    }
    setStepError(null);
    try {
      if (step === 'submit') {
        await submit(publication.id).unwrap();
        setNotice('dataspace.myShares.submitted');
      } else if (step === 'discard') {
        await discard(publication.id).unwrap();
        setLeaving(true);
        router.push('/dataspace/publications?discarded=1');
      } else if (step === 'withdraw') {
        await withdraw(publication.id).unwrap();
        setLeaving(true);
        router.push('/dataspace/publications?cancelled=1');
      } else {
        // The page reloads it as revoked, with its reason.
        await revoke({ id: publication.id, reason: trimmed }).unwrap();
        setNotice('dataspace.publicationDetail.publicationRevokedToast');
      }
      setStep(null);
    } catch (error) {
      const refused = classifyPublicationError(error);
      if (refused.kind === 'fields' && refused.fieldErrors.reason) {
        setReasonError(t(refused.fieldErrors.reason));
      } else {
        setStepError(t(publicationErrorMessageKey(refused)));
      }
      if (shouldRefreshAfterPublicationError(refused)) source.refetch();
    }
  };

  const toggleManualReview = async (enabled: boolean) => {
    setSwitchError(null);
    try {
      await setManualReview({ id: publication.id, enabled }).unwrap();
    } catch (error) {
      const refused = classifyPublicationError(error);
      setSwitchError(t(publicationErrorMessageKey(refused)));
      if (shouldRefreshAfterPublicationError(refused)) source.refetch();
    }
  };

  const STEP_TEXT: Record<
    Step,
    {
      variant: 'danger' | 'warning' | 'success';
      title: string;
      message: string;
      confirm: string;
    }
  > = {
    submit: {
      variant: 'success',
      title: t('dataspace.myShares.submitConfirmTitle'),
      message: t('dataspace.myShares.submitConfirmMessage'),
      confirm: t('dataspace.myShares.submitButton'),
    },
    discard: {
      variant: 'danger',
      title: t('dataspace.myShares.discardConfirmTitle'),
      message: t('dataspace.myShares.discardConfirmMessage'),
      confirm: t('dataspace.myShares.discardButton'),
    },
    withdraw: {
      variant: 'danger',
      title: t('dataspace.publicationDetail.cancelSubmissionConfirmTitle'),
      message: t('dataspace.publicationDetail.cancelSubmissionConfirmMessage'),
      confirm: t('dataspace.publicationDetail.cancelSubmissionButton'),
    },
    revoke: {
      variant: 'danger',
      title: t('dataspace.publicationDetail.revokeConfirmTitle'),
      message: t('dataspace.publicationDetail.revokeConfirmMessage'),
      confirm: t('dataspace.publicationDetail.revokeConfirmButton'),
    },
  };

  const decision = publication.latestDecision;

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
          <span className="inline-flex flex-wrap items-center gap-2">
            <PublicationStatusBadge
              status={publication.status}
              visibility={publication.visibility}
            />
            <span className="text-[#6b7280]">
              {t('dataspace.publicationDetail.inDataspaceConnector')}{' '}
              <span className="font-medium text-[#374151]">
                {dataspaceLabel}
              </span>{' '}
              {t('dataspace.publicationDetail.assetIdLabel', {
                assetId: publication.assetId,
              })}
            </span>
          </span>
        }
        action={
          <div className="flex flex-wrap gap-2">
            {actions.edit && (
              <Button
                variant="neutral"
                size="md"
                icon={Pencil}
                onClick={() => setEditOpen(true)}
              >
                {t('dataspace.publicationDetail.editButton')}
              </Button>
            )}
            {actions.submit && (
              <Button
                variant="primary"
                size="md"
                icon={Send}
                onClick={() => openStep('submit')}
              >
                {t('dataspace.myShares.submitButton')}
              </Button>
            )}
            {actions.discard && (
              <Button
                variant="danger"
                size="md"
                icon={Trash2}
                onClick={() => openStep('discard')}
              >
                {t('dataspace.myShares.discardButton')}
              </Button>
            )}
            {actions.withdraw && (
              <Button
                variant="danger"
                size="md"
                icon={Undo2}
                onClick={() => openStep('withdraw')}
              >
                {t('dataspace.publicationDetail.cancelSubmissionButton')}
              </Button>
            )}
            {actions.revoke && (
              <Button
                variant="danger"
                size="md"
                icon={Ban}
                onClick={() => openStep('revoke')}
              >
                {t('dataspace.publicationDetail.revokeButton')}
              </Button>
            )}
            {actions.republish && (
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

      <div className="flex flex-col gap-4 mb-6 empty:hidden">
        {notice && (
          <InlineAlert
            variant="success"
            message={t(notice)}
            onDismiss={() => setNotice(null)}
          />
        )}

        {decision &&
          (publication.status === 'CHANGES_REQUESTED' ||
            publication.status === 'REJECTED') && (
            <div
              className={`rounded-[12px] border p-4 ${
                decision.decision === 'rejected'
                  ? 'bg-red-50 border-red-200'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <p
                className={`text-sm font-medium mb-1 ${
                  decision.decision === 'rejected'
                    ? 'text-red-900'
                    : 'text-amber-900'
                }`}
              >
                {t(decisionHeadingKey(decision.stage, decision.decision))}
              </p>
              <p
                className={`text-sm whitespace-pre-line ${
                  decision.decision === 'rejected'
                    ? 'text-red-800'
                    : 'text-amber-800'
                }`}
              >
                {decision.reason}
              </p>
              {actions.edit && (
                <p className="text-xs text-amber-800 mt-2">
                  {t('dataspace.myShares.editAndResubmitHint')}
                </p>
              )}
            </div>
          )}

        {publication.status === 'DATASPACE_REFUSED' &&
          publication.dataspaceRefusalReason && (
            <div className="bg-orange-50 border border-orange-200 rounded-[12px] p-4">
              <p className="text-sm font-medium text-orange-900 mb-1">
                {t('dataspace.publicationDetail.refusedByDataspaceHeading')}
              </p>
              <p className="text-sm text-orange-800">
                {publication.dataspaceRefusalReason}
              </p>
            </div>
          )}

        {publication.status === 'REVOKED' && publication.revocationReason && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-4">
            <p className="text-sm font-medium text-red-900 mb-1">
              {t('dataspace.myShares.revokedHeading')}
            </p>
            <p className="text-sm text-red-800 whitespace-pre-line">
              {publication.revocationReason}
            </p>
          </div>
        )}
      </div>

      <Tabs<Tab>
        tabs={[
          {
            key: 'overview',
            label: t('dataspace.publicationDetail.overviewTab'),
          },
          {
            key: 'transfers',
            label: t('dataspace.myShares.transfersTab'),
          },
          {
            key: 'audit',
            label: t('dataspace.publicationDetail.auditTab'),
          },
        ]}
        activeKey={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.assetDetailsHeading')}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <Field
                  label={t(
                    'dataspace.publicationDetail.sourceDataProductLabel'
                  )}
                >
                  <Link
                    href={`/data-products/${publication.dataProductId}`}
                    className="text-primary-700 hover:text-primary-800 font-medium inline-flex items-center gap-1 min-w-0"
                  >
                    <Package className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">
                      {publication.dataProductName}
                    </span>
                  </Link>
                </Field>
                <Field label={t('dataspace.publicationDetail.dataspaceLabel')}>
                  <span className="truncate block">{dataspaceLabel}</span>
                </Field>
                <Field label={t('dataspace.myShares.assetIdLabel')}>
                  <span className="font-mono break-all">
                    {publication.assetId}
                  </span>
                </Field>
                <Field label={t('dataspace.myShares.visibilityLabel')}>
                  {publication.visibility === 'UNLISTED'
                    ? t('dataspace.myShares.visibilityUnlisted')
                    : t('dataspace.myShares.visibilityListed')}
                </Field>
                <Field label={t('dataspace.myShares.revisionLabel')}>
                  {publication.revision}
                </Field>
                <Field
                  wide
                  label={t('dataspace.publicationDetail.descriptionLabel')}
                >
                  <p className="text-[#374151] leading-6 whitespace-pre-line">
                    {publication.description || '—'}
                  </p>
                </Field>
              </div>
            </div>

            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.governingPolicyHeading')}
              </h3>
              <RulesSummary publication={publication} />
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    {t('dataspace.publishModal.reviewEachRequestLabel')}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-1.5 leading-5">
                    {actions.switchManualReview
                      ? t('dataspace.myShares.manualReviewSwitchNote')
                      : publication.manualReviewRequired
                        ? t('dataspace.myShares.manualReviewOn')
                        : t('dataspace.myShares.manualReviewOff')}
                  </p>
                </div>
                {actions.switchManualReview && (
                  <Switch
                    checked={publication.manualReviewRequired}
                    onChange={toggleManualReview}
                    busy={switching}
                    aria-label={
                      publication.manualReviewRequired
                        ? t('dataspace.publishModal.turnOffManualReviewAria')
                        : t('dataspace.publishModal.turnOnManualReviewAria')
                    }
                  />
                )}
              </div>
              {switchError && (
                <div className="mt-3">
                  <InlineAlert variant="error" message={switchError} />
                </div>
              )}
            </div>

            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                {t('dataspace.publicationDetail.timelineHeading')}
              </h3>
              <ol className="space-y-4 text-sm">
                <li>
                  <p className="text-xs text-[#6b7280]">
                    {t('dataspace.myShares.timelineCreatedLabel')}
                  </p>
                  <p className="text-[#111827]">
                    {date(publication.createdAt)}
                  </p>
                  <p className="text-xs text-[#6b7280]">
                    {t('dataspace.publicationDetail.timelineByLabel', {
                      name: isOwnPublication(publication, currentUserId)
                        ? t('dataspace.publicationsList.you')
                        : (publication.draftedByName ??
                          t('dataspace.publicationsList.unknownPerson')),
                    })}
                  </p>
                </li>
                {publication.approvedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">
                      {t('dataspace.myShares.timelineLiveLabel')}
                    </p>
                    <p className="text-[#111827]">
                      {date(publication.approvedAt)}
                    </p>
                  </li>
                )}
                {publication.revokedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">
                      {t('dataspace.publicationDetail.timelineRevokedLabel')}
                    </p>
                    <p className="text-[#111827]">
                      {date(publication.revokedAt)}
                    </p>
                  </li>
                )}
              </ol>
            </div>
          </div>
        </div>
      )}

      {tab === 'transfers' && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden">
          {showsTransfers ? (
            <PublicationTransfers publicationId={publication.id} />
          ) : (
            <div className="py-16 text-center text-[#6b7280]">
              {t('dataspace.myShares.transfersAfterLive')}
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <DataspaceActivityFeed
          filters={{ publication: publication.id }}
          emptyState={
            <EmptyState
              icon={ScrollText}
              title={t('dataspace.audit.noActivity')}
              description={t('dataspace.audit.publicationEmptyDescription')}
            />
          }
        />
      )}

      <PublishModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        publication={publication}
        onSaved={() => setNotice('dataspace.myShares.saved')}
      />
      <PublishModal
        isOpen={republishOpen}
        onClose={() => setRepublishOpen(false)}
        preselectedDataProductId={publication.dataProductId}
      />

      {step && (
        <ConfirmationModal
          variant={STEP_TEXT[step].variant}
          title={STEP_TEXT[step].title}
          message={STEP_TEXT[step].message}
          confirmLabel={STEP_TEXT[step].confirm}
          cancelLabel={
            step === 'withdraw'
              ? t('dataspace.publicationDetail.keepItButton')
              : t('dataspace.publicationDetail.cancelButton')
          }
          loadingLabel={t('dataspace.myShares.working')}
          closeOnConfirm={false}
          onClose={() => setStep(null)}
          onConfirm={confirmStep}
        >
          <div className="flex flex-col gap-3">
            {step === 'revoke' && (
              <Textarea
                label={t('dataspace.myShares.revokeReasonLabel')}
                required
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                rows={4}
                maxLength={REASON_MAX_LENGTH}
                placeholder={t('dataspace.myShares.revokeReasonPlaceholder')}
                error={reasonError ?? undefined}
              />
            )}
            {stepError && <InlineAlert variant="error" message={stepError} />}
          </div>
        </ConfirmationModal>
      )}
    </div>
  );
}
