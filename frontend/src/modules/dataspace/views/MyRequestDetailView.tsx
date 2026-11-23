import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { Ban, Check, Pencil, Send, Trash2, X } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ErrorState } from '@/common/components/ui/ErrorState';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Button from '@/common/components/ui/Button';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { useCurrentUserId, useDataspaceRoles } from '../hooks';
import { OutgoingRequestStatusBadge } from '../status';
import {
  useAcceptOutgoingRequestMutation,
  useCancelOutgoingRequestMutation,
  useDeleteOutgoingRequestMutation,
  useGetOutgoingRequestQuery,
  useRefuseOutgoingRequestMutation,
  useSendOutgoingRequestMutation,
} from '../dataspace-api';
import {
  classifyOutgoingError,
  formatBytes,
  outgoingErrorMessageKey,
  outgoingRequestActions,
  requestErrorNotice,
  REASON_MAX_LENGTH,
  shouldRefreshAfterError,
  statusExplanationKey,
} from '../outgoing-requests';
import { OutgoingRequestFormModal } from '../components/OutgoingRequestFormModal';

type Step = 'discard' | 'send' | 'accept' | 'refuse' | 'cancel';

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

// One step of the timeline: when it happened, and who took it when that is
// known.
function TimelineStep({
  label,
  at,
  by,
}: {
  label: string;
  at: string;
  by?: string;
}) {
  return (
    <li>
      <p className="text-xs text-fg-subtle">{label}</p>
      <p className="text-fg">{at}</p>
      {by && <p className="text-xs text-fg-subtle">{by}</p>}
    </li>
  );
}

// A record the connector reported (the policy engine's decision, the policy
// as negotiated). Shown as it came, folded away, since it is for whoever
// needs to check it rather than for everyone reading the request.
function ReportedRecord({ label, value }: { label: string; value: unknown }) {
  const { t } = useTranslation();
  if (value === null || value === undefined) return null;
  return (
    <div>
      <p className="text-xs text-fg-subtle mb-1">{label}</p>
      <details className="text-sm">
        <summary className="cursor-pointer text-primary-700">
          {t('dataspace.outgoingRequests.detail.showRecord')}
        </summary>
        <pre className="mt-2 max-h-80 overflow-auto rounded-[10px] border border-gray-200 bg-gray-50 p-3 font-mono text-xs text-fg whitespace-pre-wrap">
          {JSON.stringify(value, null, 2)}
        </pre>
      </details>
    </div>
  );
}

// One request the tenant sent (SPEED-1470): where it stands in plain words,
// the agreement, and the receipt once the data arrived at the connector's
// sink. The steps shown are the ones the viewer's roles allow (ADR §2).
export default function MyRequestDetailView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : undefined;

  const { isUser, isManager } = useDataspaceRoles();
  const userId = useCurrentUserId();
  const {
    data: request,
    error: loadError,
    isLoading,
    refetch,
  } = useGetOutgoingRequestQuery(id ?? '', { skip: !id });

  const [sendRequest] = useSendOutgoingRequestMutation();
  const [acceptRequest] = useAcceptOutgoingRequestMutation();
  const [refuseRequest] = useRefuseOutgoingRequestMutation();
  const [cancelRequest] = useCancelOutgoingRequestMutation();
  const [deleteRequest] = useDeleteOutgoingRequestMutation();

  const [step, setStep] = useState<Step | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    router.query.created === '1'
      ? 'dataspace.outgoingRequests.form.created'
      : null
  );

  useSetLastBreadcrumb(request?.asset_id);

  if (!id || isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-border min-h-[200px] flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (!request) {
    const refused = classifyOutgoingError(loadError);
    return (
      <div className="flex flex-col gap-4">
        {refused.kind === 'gone' ? (
          <div className="text-center py-24 text-fg-subtle">
            {t('dataspace.outgoingRequests.detail.notFound')}
          </div>
        ) : (
          <div className="bg-white rounded-[16px] border border-border">
            <ErrorState
              title={t('dataspace.outgoingRequests.detail.loadFailed')}
              description={refused.reasonKey ? t(refused.reasonKey) : undefined}
              onRetry={() => refetch()}
              retryLabel={t('dataspace.outgoingRequests.list.retry')}
            />
          </div>
        )}
      </div>
    );
  }

  const actions = outgoingRequestActions(request, {
    isUser,
    isManager,
    userId,
  });
  const teamName = request.team_name;
  const date = (value: string | null) =>
    value ? formatDateTime(value, dateLocale) : '—';

  const openStep = (next: Step) => {
    setStep(next);
    setStepError(null);
    setReason('');
    setReasonError(null);
  };
  const closeStep = () => setStep(null);

  const run = async (
    call: () => Promise<unknown>,
    successKey: string,
    after?: () => void
  ) => {
    setStepError(null);
    try {
      await call();
      setStep(null);
      setNotice(successKey);
      after?.();
    } catch (error) {
      const refused = classifyOutgoingError(error);
      if (refused.kind === 'fields' && refused.fieldErrors.reason) {
        setReasonError(t(refused.fieldErrors.reason));
      } else {
        setStepError(t(outgoingErrorMessageKey(refused)));
      }
      if (shouldRefreshAfterError(refused)) refetch();
    }
  };

  const confirmStep = async () => {
    switch (step) {
      case 'send':
        return run(
          () => sendRequest(request.id).unwrap(),
          'dataspace.outgoingRequests.actions.sent'
        );
      case 'accept':
        return run(
          () => acceptRequest(request.id).unwrap(),
          'dataspace.outgoingRequests.actions.accepted'
        );
      case 'refuse':
        if (!reason.trim()) {
          setReasonError(
            t('dataspace.outgoingRequests.actions.refuseReasonRequired')
          );
          return;
        }
        return run(
          () =>
            refuseRequest({ id: request.id, reason: reason.trim() }).unwrap(),
          'dataspace.outgoingRequests.actions.refused'
        );
      case 'cancel':
        return run(
          () => cancelRequest(request.id).unwrap(),
          'dataspace.outgoingRequests.actions.cancelled'
        );
      case 'discard':
        return run(
          () => deleteRequest(request.id).unwrap(),
          'dataspace.outgoingRequests.actions.discarded',
          () => router.push('/dataspace/my-requests?discarded=1')
        );
      default:
        return undefined;
    }
  };

  const stepCopy: Record<
    Step,
    {
      title: string;
      message: string;
      confirm: string;
      variant: 'danger' | 'warning' | 'success' | 'info';
    }
  > = {
    send: {
      title: t('dataspace.outgoingRequests.actions.sendTitle'),
      message: t('dataspace.outgoingRequests.actions.sendMessage', {
        publisher: request.publisher_did,
      }),
      confirm: t('dataspace.outgoingRequests.actions.sendConfirm'),
      variant: 'info',
    },
    accept: {
      title: t('dataspace.outgoingRequests.actions.acceptTitle'),
      message: t('dataspace.outgoingRequests.actions.acceptMessage'),
      confirm: t('dataspace.outgoingRequests.actions.acceptConfirm'),
      variant: 'success',
    },
    refuse: {
      title: t('dataspace.outgoingRequests.actions.refuseTitle'),
      message: t('dataspace.outgoingRequests.actions.refuseMessage'),
      confirm: t('dataspace.outgoingRequests.actions.refuseConfirm'),
      variant: 'danger',
    },
    cancel: {
      title: t('dataspace.outgoingRequests.actions.cancelTitle'),
      message: t('dataspace.outgoingRequests.actions.cancelMessage'),
      confirm: t('dataspace.outgoingRequests.actions.cancelConfirm'),
      variant: 'danger',
    },
    discard: {
      title: t('dataspace.outgoingRequests.actions.discardTitle'),
      message: t('dataspace.outgoingRequests.actions.discardMessage'),
      confirm: t('dataspace.outgoingRequests.actions.discardConfirm'),
      variant: 'danger',
    },
  };

  const errorNotice = requestErrorNotice(request);

  const hasAgreement =
    Boolean(request.agreement_id) ||
    Boolean(request.negotiation_id) ||
    request.agreement_reported_at !== null ||
    request.decision_record != null ||
    request.policy_snapshot != null;

  // Who took a step: "by you" when the IDs match (never the names, ADR §4),
  // else the name the API gives, else nothing rather than an ID.
  const takenBy = (keycloakId: string, name: string | null) => {
    if (!keycloakId) return undefined;
    if (userId && keycloakId === userId) {
      return t('dataspace.outgoingRequests.detail.byYou');
    }
    return name
      ? t('dataspace.outgoingRequests.detail.byPerson', { name })
      : undefined;
  };
  // The one status that waits on the tenant itself reads amber, the others
  // neutral, as the publication page tints only what needs attention.
  const explanationTone =
    request.status === 'agreement_pending'
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : 'bg-gray-50 border-border text-fg';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium border bg-blue-50 text-blue-700 border-blue-200">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
          {t('dataspace.outgoingRequests.detail.modeLabel')}
        </span>
        <span className="text-[13px] text-fg-subtle">
          {t('dataspace.outgoingRequests.detail.modeDescription')}
        </span>
      </div>

      <PageHeading
        title={<span className="break-all">{request.asset_id}</span>}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <OutgoingRequestStatusBadge status={request.status} />
            <span className="text-fg-subtle">
              {t('dataspace.outgoingRequests.detail.fromLabel')}{' '}
              <span className="font-medium text-fg-muted break-all">
                {request.publisher_did}
              </span>
              {teamName && (
                <>
                  {' · '}
                  {t('dataspace.outgoingRequests.detail.forTeam', {
                    team: teamName,
                  })}
                </>
              )}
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
                onClick={() => setEditing(true)}
              >
                {t('dataspace.outgoingRequests.actions.edit')}
              </Button>
            )}
            {actions.discard && (
              <Button
                variant="danger"
                size="md"
                icon={Trash2}
                onClick={() => openStep('discard')}
              >
                {t('dataspace.outgoingRequests.actions.discard')}
              </Button>
            )}
            {actions.send && (
              <Button
                variant="primary"
                size="md"
                icon={Send}
                onClick={() => openStep('send')}
              >
                {t('dataspace.outgoingRequests.actions.send')}
              </Button>
            )}
            {actions.accept && (
              <Button
                variant="primary"
                size="md"
                icon={Check}
                onClick={() => openStep('accept')}
              >
                {t('dataspace.outgoingRequests.actions.accept')}
              </Button>
            )}
            {actions.refuse && (
              <Button
                variant="danger"
                size="md"
                icon={X}
                onClick={() => openStep('refuse')}
              >
                {t('dataspace.outgoingRequests.actions.refuse')}
              </Button>
            )}
            {actions.cancel && (
              <Button
                variant="neutral"
                size="md"
                icon={Ban}
                onClick={() => openStep('cancel')}
              >
                {t('dataspace.outgoingRequests.actions.cancel')}
              </Button>
            )}
          </div>
        }
      />

      <div className="space-y-6">
        <div className={`border rounded-[12px] p-4 text-sm ${explanationTone}`}>
          {t(statusExplanationKey(request.status, isManager))}
        </div>

        {notice && (
          <InlineAlert
            variant="success"
            message={t(notice)}
            onDismiss={() => setNotice(null)}
          />
        )}

        {request.status === 'refused' && request.refusal_reason && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-4">
            <p className="text-sm font-medium text-red-900 mb-1">
              {t('dataspace.outgoingRequests.detail.refusedHeading')}
            </p>
            <p className="text-sm text-red-800 whitespace-pre-wrap">
              {request.refusal_reason}
            </p>
          </div>
        )}

        {errorNotice && (
          <div className="bg-red-50 border border-red-200 rounded-[12px] p-4">
            <p className="text-sm font-medium text-red-900 mb-1">
              {t(errorNotice.headingKey)}
            </p>
            <p className="text-sm text-red-800">{t(errorNotice.messageKey)}</p>
            {errorNotice.details && (
              <p className="text-sm text-red-800 mt-1 whitespace-pre-wrap">
                <span className="font-medium">
                  {t('dataspace.outgoingRequests.detail.reasonGivenLabel')}
                </span>{' '}
                {errorNotice.details}
              </p>
            )}
            <p className="text-xs text-red-700 mt-2">
              {t('dataspace.outgoingRequests.detail.errorCodeLabel')}{' '}
              <Mono>{errorNotice.code}</Mono>
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Section
              title={t('dataspace.outgoingRequests.detail.requestSection')}
            >
              <dl className="grid grid-cols-2 gap-4">
                <Field
                  label={t('dataspace.outgoingRequests.detail.publisherLabel')}
                >
                  <Mono>{request.publisher_did}</Mono>
                </Field>
                <Field
                  label={t('dataspace.outgoingRequests.detail.assetLabel')}
                >
                  <Mono>{request.asset_id}</Mono>
                </Field>
                <Field label={t('dataspace.outgoingRequests.detail.teamLabel')}>
                  {teamName ?? (
                    <span className="text-fg-subtle" title={request.team_id}>
                      {t('dataspace.outgoingRequests.detail.unknownTeam')}
                    </span>
                  )}
                </Field>
                <div className="col-span-2">
                  <Field
                    label={t('dataspace.outgoingRequests.detail.purposeLabel')}
                  >
                    <p className="leading-6 whitespace-pre-wrap">
                      {request.purpose}
                    </p>
                  </Field>
                </div>
                {request.note && (
                  <div className="col-span-2">
                    <Field
                      label={t('dataspace.outgoingRequests.detail.noteLabel')}
                    >
                      <p className="leading-6 whitespace-pre-wrap">
                        {request.note}
                      </p>
                    </Field>
                  </div>
                )}
              </dl>
            </Section>

            {request.receipt && (
              <Section
                title={t('dataspace.outgoingRequests.detail.receiptSection')}
              >
                <p className="text-sm text-fg-subtle mb-4">
                  {t('dataspace.outgoingRequests.detail.receiptHint')}
                </p>
                <dl className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <Field
                      label={t('dataspace.outgoingRequests.detail.sha256Label')}
                    >
                      <Mono>{request.receipt.sha256}</Mono>
                    </Field>
                  </div>
                  <Field
                    label={t('dataspace.outgoingRequests.detail.sizeLabel')}
                  >
                    {request.receipt.bytes === null
                      ? '—'
                      : t('dataspace.outgoingRequests.detail.sizeValue', {
                          size: formatBytes(request.receipt.bytes, dateLocale),
                          bytes:
                            request.receipt.bytes.toLocaleString(dateLocale),
                        })}
                  </Field>
                  <Field
                    label={t(
                      'dataspace.outgoingRequests.detail.receivedAtLabel'
                    )}
                  >
                    {date(request.receipt.received_at)}
                  </Field>
                  {request.receipt.format && (
                    <Field
                      label={t('dataspace.outgoingRequests.detail.formatLabel')}
                    >
                      {request.receipt.format}
                    </Field>
                  )}
                  {request.receipt.sink_ref && (
                    <Field
                      label={t(
                        'dataspace.outgoingRequests.detail.sinkRefLabel'
                      )}
                    >
                      <Mono>{request.receipt.sink_ref}</Mono>
                    </Field>
                  )}
                  {request.transfer_id && (
                    <Field
                      label={t(
                        'dataspace.outgoingRequests.detail.transferIdLabel'
                      )}
                    >
                      <Mono>{request.transfer_id}</Mono>
                    </Field>
                  )}
                </dl>
              </Section>
            )}

            {hasAgreement && (
              <Section
                title={t('dataspace.outgoingRequests.detail.agreementSection')}
              >
                <dl className="grid grid-cols-2 gap-4">
                  {request.agreement_id && (
                    <Field
                      label={t(
                        'dataspace.outgoingRequests.detail.agreementIdLabel'
                      )}
                    >
                      <Mono>{request.agreement_id}</Mono>
                    </Field>
                  )}
                  {request.negotiation_id && (
                    <Field
                      label={t(
                        'dataspace.outgoingRequests.detail.negotiationIdLabel'
                      )}
                    >
                      <Mono>{request.negotiation_id}</Mono>
                    </Field>
                  )}
                </dl>
                <div className="flex flex-col gap-4 mt-4">
                  <ReportedRecord
                    label={t(
                      'dataspace.outgoingRequests.detail.decisionRecordLabel'
                    )}
                    value={request.decision_record}
                  />
                  <ReportedRecord
                    label={t(
                      'dataspace.outgoingRequests.detail.policySnapshotLabel'
                    )}
                    value={request.policy_snapshot}
                  />
                </div>
              </Section>
            )}
          </div>

          <div className="space-y-6">
            <Section
              title={t('dataspace.outgoingRequests.detail.timelineSection')}
            >
              <ol className="space-y-4 text-sm">
                <TimelineStep
                  label={t('dataspace.outgoingRequests.detail.draftedLabel')}
                  at={date(request.created_at)}
                  by={takenBy(
                    request.drafted_by_keycloak_id,
                    request.drafted_by_display_name
                  )}
                />
                {request.sent_at && (
                  <TimelineStep
                    label={t('dataspace.outgoingRequests.detail.sentLabel')}
                    at={date(request.sent_at)}
                    by={takenBy(
                      request.sent_by_keycloak_id,
                      request.sent_by_display_name
                    )}
                  />
                )}
                {request.agreement_reported_at && (
                  <TimelineStep
                    label={t(
                      'dataspace.outgoingRequests.detail.timelineAgreement'
                    )}
                    at={date(request.agreement_reported_at)}
                  />
                )}
                {request.accepted_at && (
                  <TimelineStep
                    label={t('dataspace.outgoingRequests.detail.acceptedLabel')}
                    at={date(request.accepted_at)}
                    by={takenBy(
                      request.accepted_by_keycloak_id,
                      request.accepted_by_display_name
                    )}
                  />
                )}
                {request.receipt?.received_at && (
                  <TimelineStep
                    label={t(
                      'dataspace.outgoingRequests.detail.timelineReceived'
                    )}
                    at={date(request.receipt.received_at)}
                  />
                )}
                <TimelineStep
                  label={t('dataspace.outgoingRequests.detail.lastUpdateLabel')}
                  at={date(request.updated_at)}
                />
              </ol>
            </Section>
          </div>
        </div>
      </div>

      {step && (
        <ConfirmationModal
          variant={stepCopy[step].variant}
          title={stepCopy[step].title}
          message={stepCopy[step].message}
          confirmLabel={stepCopy[step].confirm}
          cancelLabel={t('dataspace.outgoingRequests.actions.back')}
          loadingLabel={t('dataspace.outgoingRequests.actions.working')}
          closeOnConfirm={false}
          onClose={closeStep}
          onConfirm={confirmStep}
        >
          <div className="flex flex-col gap-3">
            {step === 'refuse' && (
              <Textarea
                label={t(
                  'dataspace.outgoingRequests.actions.refuseReasonLabel'
                )}
                required
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                rows={4}
                maxLength={REASON_MAX_LENGTH}
                placeholder={t(
                  'dataspace.outgoingRequests.actions.refusePlaceholder'
                )}
                error={reasonError ?? undefined}
              />
            )}
            {stepError && <InlineAlert variant="error" message={stepError} />}
          </div>
        </ConfirmationModal>
      )}

      {actions.edit && (
        <OutgoingRequestFormModal
          isOpen={editing}
          draft={request}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setNotice('dataspace.outgoingRequests.form.saved');
          }}
        />
      )}
    </div>
  );
}
