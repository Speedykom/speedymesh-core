import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { Check, X } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ErrorState } from '@/common/components/ui/ErrorState';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { useCurrentUserId, useDataspaceRoles } from '../hooks';
import { ReceivedRequestStatusBadge, TransferStateBadge } from '../status';
import {
  useDecideReceivedRequestMutation,
  useGetReceivedRequestQuery,
  useListTransfersQuery,
  type ApiClauseResult,
  type ApiDecisionRecord,
  type ApiReceivedRequest,
  type ApiTransfer,
} from '../dataspace-api';
import {
  canDecide,
  classifyReceivedError,
  clauseStyleKey,
  describeClauseAction,
  describeDecisionConstraint,
  idFromQuery,
  receivedErrorMessageKey,
  receivedRequestState,
  shouldRefreshAfterReceivedError,
  transferErrorKey,
  type ReceivedRequestState,
} from '../received-requests';
import { formatBytes, REASON_MAX_LENGTH } from '../outgoing-requests';
import { POLICY_CLAUSE_STYLE } from '../policy-utils';

type Step = 'approve' | 'decline';

// How many of the publication's transfers are read.
const TRANSFERS_PAGE_SIZE = 100;

const CLAUSE_RESULT_STATUS: Record<ApiClauseResult, string> = {
  PASSED: 'success',
  FAILED: 'error',
  NOT_EVALUATED: 'unknown',
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-subtle mb-1">{label}</dt>
      <dd className="text-sm text-fg break-words">{children}</dd>
    </div>
  );
}

function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono break-all">{children}</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-hairline rounded-lg p-6">
      <h3 className="text-base font-medium text-fg mb-4">{title}</h3>
      {children}
    </section>
  );
}

function DecisionRecord({ record }: { record: ApiDecisionRecord }) {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-4">
        <Field label={t('dataspace.receivedRequests.detail.outcomeLabel')}>
          {record.outcome === 'PERMIT'
            ? t('dataspace.receivedRequests.detail.outcomePermit')
            : t('dataspace.receivedRequests.detail.outcomeDeny')}
        </Field>
        <Field label={t('dataspace.receivedRequests.detail.evaluatedAtLabel')}>
          {formatDateTime(record.evaluated_at, dateLocale)}
        </Field>
        {record.policy_id && (
          <Field label={t('dataspace.receivedRequests.detail.policyIdLabel')}>
            <Mono>{record.policy_id}</Mono>
          </Field>
        )}
      </dl>

      <div>
        <p className="text-xs text-fg-subtle mb-2">
          {t('dataspace.receivedRequests.detail.clausesLabel')}
        </p>
        {record.clauses.length === 0 ? (
          <p className="text-sm text-fg-subtle">
            {t('dataspace.receivedRequests.detail.noClauses')}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
            {record.clauses.map((clause, index) => {
              const style =
                POLICY_CLAUSE_STYLE[clauseStyleKey(clause.rule_type)];
              const Icon = style.icon;
              return (
                <li
                  key={clause.rule_id ?? index}
                  className="flex items-start justify-between gap-3 p-3"
                >
                  <div className="flex items-start gap-2 min-w-0 text-sm">
                    <Icon
                      className={`w-4 h-4 mt-0.5 flex-shrink-0 ${style.cls}`}
                    />
                    <div className="min-w-0">
                      <p className="text-fg">
                        <span className={`font-medium ${style.cls}`}>
                          {t(style.labelKey)}
                        </span>{' '}
                        {describeClauseAction(clause, t)}
                      </p>
                      {(clause.constraint ?? []).map((c, i) => (
                        <p key={i} className="text-xs text-fg-subtle">
                          {describeDecisionConstraint(c, t)}
                        </p>
                      ))}
                      {clause.credential_id && (
                        <p className="text-xs text-fg-subtle">
                          {t(
                            'dataspace.receivedRequests.detail.againstCredential',
                            { id: clause.credential_id }
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  <Status
                    status={CLAUSE_RESULT_STATUS[clause.result] ?? 'unknown'}
                    label={t(
                      `dataspace.receivedRequests.detail.clauseResult.${clause.result}`,
                      { defaultValue: clause.result }
                    )}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {record.credentials.length > 0 && (
        <div>
          <p className="text-xs text-fg-subtle mb-2">
            {t('dataspace.receivedRequests.detail.checkedCredentialsLabel')}
          </p>
          <ul className="space-y-1 text-sm">
            {record.credentials.map((c) => (
              <li key={c.id} className="text-fg">
                <Mono>{c.id}</Mono>
                <span className="text-fg-subtle">
                  {' · '}
                  {c.type}
                  {' · '}
                  {t('dataspace.receivedRequests.detail.issuedBy', {
                    issuer: c.issuer,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AgreementTransfers({ request }: { request: ApiReceivedRequest }) {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const { data } = useListTransfersQuery(
    { publication: request.publication.id, pageSize: TRANSFERS_PAGE_SIZE },
    { skip: request.transfers.length === 0 }
  );
  const byId = new Map<string, ApiTransfer>(
    (data?.results ?? []).map((transfer) => [transfer.id, transfer])
  );

  if (request.transfers.length === 0) {
    return (
      <p className="text-sm text-fg-subtle">
        {t('dataspace.receivedRequests.detail.noTransfers')}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
      {request.transfers.map(({ id, state }) => {
        const transfer = byId.get(id);
        const errorKey = transfer && transferErrorKey(transfer.error_code);
        return (
          <li key={id} className="p-3 text-sm flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <Mono>{id}</Mono>
              <TransferStateBadge state={transfer?.state ?? state} />
            </div>
            {transfer && (
              <p className="text-xs text-fg-subtle">
                {[
                  transfer.bytes_transferred !== null
                    ? formatBytes(transfer.bytes_transferred, i18n.language)
                    : null,
                  transfer.target_host
                    ? t('dataspace.transfers.toHost', {
                        host: transfer.target_host,
                      })
                    : null,
                  formatDateTime(
                    transfer.completed_at ?? transfer.created_at,
                    dateLocale
                  ),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {errorKey && (
              <p className="text-xs text-red-700">
                {t(errorKey, { code: transfer.error_code })}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function explanationKey(state: ReceivedRequestState, isManager: boolean) {
  if (state === 'awaiting_review') {
    return isManager
      ? 'dataspace.receivedRequests.explain.awaitingReviewManager'
      : 'dataspace.receivedRequests.explain.awaitingReviewOthers';
  }
  return `dataspace.receivedRequests.explain.${state}`;
}

// One received request, its decision record and its transfers.
export default function ReceivedRequestDetailView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const id = idFromQuery(router.query.id);

  const { isManager } = useDataspaceRoles();
  const userId = useCurrentUserId();
  const {
    data: request,
    error: loadError,
    isLoading,
    refetch,
  } = useGetReceivedRequestQuery(id ?? 0, { skip: id === undefined });
  const [decide] = useDecideReceivedRequestMutation();

  const [step, setStep] = useState<Step | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useSetLastBreadcrumb(
    request ? request.requester_org || request.requester_did : undefined
  );

  if (typeof router.query.id === 'string' && id === undefined) {
    return (
      <div className="text-center py-24 text-fg-subtle">
        {t('dataspace.receivedRequests.detail.notFound')}
      </div>
    );
  }

  if (id === undefined || isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-border min-h-[200px] flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (!request) {
    const refused = classifyReceivedError(loadError);
    return refused.kind === 'gone' ? (
      <div className="text-center py-24 text-fg-subtle">
        {t('dataspace.receivedRequests.detail.notFound')}
      </div>
    ) : (
      <div className="bg-white rounded-[16px] border border-border">
        <ErrorState
          title={t('dataspace.receivedRequests.detail.loadFailed')}
          description={refused.reasonKey ? t(refused.reasonKey) : undefined}
          onRetry={() => refetch()}
          retryLabel={t('dataspace.receivedRequests.list.retry')}
        />
      </div>
    );
  }

  const state = receivedRequestState(request);
  const decidable = canDecide(request, isManager);
  const date = (value: string | null) =>
    value ? formatDateTime(value, dateLocale) : '—';
  const reviewedBy =
    request.reviewed_by_keycloak_id &&
    userId &&
    request.reviewed_by_keycloak_id === userId
      ? t('dataspace.receivedRequests.detail.byYou')
      : undefined;

  const openStep = (next: Step) => {
    setStep(next);
    setStepError(null);
    setReason('');
    setReasonError(null);
  };

  const confirmStep = async () => {
    if (!step) return;
    const trimmed = reason.trim();
    if (step === 'decline' && !trimmed) {
      setReasonError(
        t('dataspace.receivedRequests.fieldErrors.reasonRequired')
      );
      return;
    }
    setStepError(null);
    try {
      await decide({
        id: request.id,
        decision: step === 'approve' ? 'approved' : 'declined',
        reason: trimmed,
      }).unwrap();
      setStep(null);
      setNotice(
        step === 'approve'
          ? 'dataspace.receivedRequests.actions.approved'
          : 'dataspace.receivedRequests.actions.declined'
      );
    } catch (error) {
      const refused = classifyReceivedError(error);
      if (refused.kind === 'fields' && refused.fieldErrors.reason) {
        setReasonError(t(refused.fieldErrors.reason));
      } else {
        setStepError(t(receivedErrorMessageKey(refused)));
      }
      if (shouldRefreshAfterReceivedError(refused)) refetch();
    }
  };

  return (
    <div>
      <PageHeading
        title={
          <span className="break-all">
            {request.requester_org ||
              t('dataspace.receivedRequests.unnamedRequester')}
          </span>
        }
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <ReceivedRequestStatusBadge state={state} />
            <span className="text-fg-subtle">
              {t('dataspace.receivedRequests.detail.forPublication', {
                name: request.publication.product_name,
              })}
            </span>
          </span>
        }
        action={
          decidable ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="danger"
                size="md"
                icon={X}
                onClick={() => openStep('decline')}
              >
                {t('dataspace.receivedRequests.actions.decline')}
              </Button>
              <Button
                variant="primary"
                size="md"
                icon={Check}
                onClick={() => openStep('approve')}
              >
                {t('dataspace.receivedRequests.actions.approve')}
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="space-y-6">
        <div
          className={`border rounded-[12px] p-4 text-sm ${
            state === 'awaiting_review'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-gray-50 border-border text-fg'
          }`}
        >
          {t(explanationKey(state, isManager))}
        </div>

        {notice && (
          <InlineAlert
            variant="success"
            message={t(notice)}
            onDismiss={() => setNotice(null)}
          />
        )}

        {state === 'declined_by_policy' && request.engine_reason && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-4">
            <p className="text-sm font-medium text-red-900 mb-1">
              {t('dataspace.receivedRequests.detail.engineReasonHeading')}
            </p>
            <p className="text-sm text-red-800 whitespace-pre-wrap">
              {request.engine_reason}
            </p>
          </div>
        )}

        {state === 'declined' && request.review_reason && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-4">
            <p className="text-sm font-medium text-red-900 mb-1">
              {t('dataspace.receivedRequests.detail.declineReasonHeading')}
            </p>
            <p className="text-sm text-red-800 whitespace-pre-wrap">
              {request.review_reason}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Section
              title={t('dataspace.receivedRequests.detail.requesterSection')}
            >
              <dl className="grid grid-cols-2 gap-4">
                <Field
                  label={t(
                    'dataspace.receivedRequests.detail.organizationLabel'
                  )}
                >
                  {request.requester_org || '—'}
                </Field>
                <Field label={t('dataspace.receivedRequests.detail.didLabel')}>
                  <Mono>{request.requester_did}</Mono>
                </Field>
                <div className="col-span-2">
                  <Field
                    label={t('dataspace.receivedRequests.detail.purposeLabel')}
                  >
                    <span className="whitespace-pre-wrap">
                      {request.purpose || '—'}
                    </span>
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field
                    label={t(
                      'dataspace.receivedRequests.detail.credentialsLabel'
                    )}
                  >
                    {request.consumer_credentials.length > 0 ? (
                      <ul className="space-y-0.5">
                        {request.consumer_credentials.map((ref) => (
                          <li key={ref}>
                            <Mono>{ref}</Mono>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      t('dataspace.receivedRequests.detail.noCredentials')
                    )}
                  </Field>
                </div>
              </dl>
            </Section>

            <Section
              title={t('dataspace.receivedRequests.detail.agreementSection')}
            >
              <dl className="grid grid-cols-2 gap-4 mb-4">
                <Field
                  label={t(
                    'dataspace.receivedRequests.detail.agreementIdLabel'
                  )}
                >
                  {request.agreement_id ? (
                    <Mono>{request.agreement_id}</Mono>
                  ) : (
                    t('dataspace.receivedRequests.detail.noAgreementYet')
                  )}
                </Field>
                <Field
                  label={t(
                    'dataspace.receivedRequests.detail.engineOutcomeLabel'
                  )}
                >
                  {t(
                    `dataspace.receivedRequests.detail.engineOutcome.${request.engine_outcome}`
                  )}
                </Field>
              </dl>
              <h4 className="text-sm font-medium text-fg mb-3">
                {t('dataspace.receivedRequests.detail.decisionRecordHeading')}
              </h4>
              {request.decision_record ? (
                <DecisionRecord record={request.decision_record} />
              ) : (
                <p className="text-sm text-fg-subtle">
                  {t('dataspace.receivedRequests.detail.noDecisionRecord')}
                </p>
              )}
            </Section>

            <Section
              title={t('dataspace.receivedRequests.detail.transfersSection')}
            >
              <AgreementTransfers request={request} />
            </Section>
          </div>

          <div className="space-y-6">
            <Section
              title={t('dataspace.receivedRequests.detail.timelineSection')}
            >
              <ol className="space-y-4 text-sm">
                <li>
                  <p className="text-xs text-fg-subtle">
                    {t('dataspace.receivedRequests.detail.receivedLabel')}
                  </p>
                  <p className="text-fg">{date(request.requested_at)}</p>
                </li>
                {request.engine_decided_at && (
                  <li>
                    <p className="text-xs text-fg-subtle">
                      {t(
                        'dataspace.receivedRequests.detail.engineDecidedLabel'
                      )}
                    </p>
                    <p className="text-fg">{date(request.engine_decided_at)}</p>
                  </li>
                )}
                <li>
                  <p className="text-xs text-fg-subtle">
                    {t('dataspace.receivedRequests.detail.reviewLabel')}
                  </p>
                  <p className="text-fg">
                    {request.review_required
                      ? t(
                          `dataspace.receivedRequests.detail.review.${request.review_status}`
                        )
                      : t(
                          'dataspace.receivedRequests.detail.review.not_required'
                        )}
                  </p>
                  {request.reviewed_at && (
                    <p className="text-xs text-fg-subtle">
                      {date(request.reviewed_at)}
                      {reviewedBy && ` · ${reviewedBy}`}
                    </p>
                  )}
                </li>
              </ol>
            </Section>
          </div>
        </div>
      </div>

      {step && (
        <ConfirmationModal
          variant={step === 'approve' ? 'success' : 'danger'}
          title={
            step === 'approve'
              ? t('dataspace.receivedRequests.actions.approveTitle')
              : t('dataspace.receivedRequests.actions.declineTitle')
          }
          message={
            step === 'approve'
              ? t('dataspace.receivedRequests.actions.approveMessage', {
                  requester: request.requester_org || request.requester_did,
                  name: request.publication.product_name,
                })
              : t('dataspace.receivedRequests.actions.declineMessage')
          }
          confirmLabel={
            step === 'approve'
              ? t('dataspace.receivedRequests.actions.approve')
              : t('dataspace.receivedRequests.actions.decline')
          }
          cancelLabel={t('dataspace.receivedRequests.actions.back')}
          loadingLabel={t('dataspace.receivedRequests.actions.working')}
          closeOnConfirm={false}
          onClose={() => setStep(null)}
          onConfirm={confirmStep}
        >
          <div className="flex flex-col gap-3">
            {step === 'decline' && (
              <Textarea
                label={t('dataspace.receivedRequests.actions.reasonLabel')}
                required
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                rows={4}
                maxLength={REASON_MAX_LENGTH}
                placeholder={t(
                  'dataspace.receivedRequests.actions.reasonPlaceholder'
                )}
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
