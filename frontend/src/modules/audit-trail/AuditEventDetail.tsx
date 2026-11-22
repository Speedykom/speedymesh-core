import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import RoleBadge from '@/common/components/RoleBadge';
import { Avatar } from '@/common/components/ui/Avatar';
import Modal from '@/common/components/ui/Modal';
import { Status } from '@/common/components/ui/Status';
import {
  useGetAuditLogQuery,
  type AuditLogRow,
} from '@/common/redux/auditLogApi';
import { formatDateTime } from '@/common/utils/datetime';
import { describeDetail } from './detailWords';
import { eventIcon } from './AuditEventList';
import { eventCodeToWords, eventMessage, eventTitle } from './eventMessage';

// A value as long as it may be (a name with no spaces), cropped to one line with
// "…" so it never pushes the detail wider; the whole value shows on hover.
function Cropped({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <span className={`block min-w-0 truncate ${className}`} title={text}>
      {text}
    </span>
  );
}

// The message params that name what an event is about, most specific first.
// The detail shows the first one the event has as its resource.
const RESOURCE_PARAMS = [
  'productName',
  'resourceName',
  'pipelineName',
  'contractName',
  'connectionName',
  'clientName',
  'teamName',
  'organizationName',
  'roleName',
  'target',
  'invitedEmail',
] as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-hairline pt-4">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-tremor-content-subtle">
        {label}
      </span>
      <div className="min-w-0 text-[14px] text-tremor-content-strong">
        {children}
      </div>
    </div>
  );
}

interface AuditEventDetailProps {
  /** The event picked in the list, or null when the detail is closed. */
  row: AuditLogRow | null;
  onClose: () => void;
}

// One event, opened from the list: who did it and with which role, its
// severity, what it was about, the organization, and the readable details the
// backend lets out (audit_log/serializers.py AuditLogDetailPageSerializer).
// The header and the sentence come from the list's row, so they show at once;
// the rest follows when the event has loaded.
export default function AuditEventDetail({
  row,
  onClose,
}: AuditEventDetailProps) {
  const { t, i18n } = useTranslation();
  const { data, isFetching, isError } = useGetAuditLogQuery(row?.id ?? '', {
    skip: !row,
  });
  // Only this event's answer, never the one of the event opened before.
  const detail = data && row && data.id === row.id ? data : undefined;

  if (!row) return null;

  const { icon, color } = eventIcon(row);
  const sentence = eventMessage(row, t, i18n);
  const params = detail?.message_params ?? row.message_params ?? {};
  const resourceName = RESOURCE_PARAMS.map((key) => params[key]).find(
    (value): value is string => typeof value === 'string' && value !== ''
  );
  const resourceTypeKey = `auditTrailModule.resourceTypes.${row.resource_type}`;
  const resourceType = i18n.exists(resourceTypeKey)
    ? t(resourceTypeKey)
    : eventCodeToWords(row.resource_type);
  const severity = row.severity ?? 'info';
  const actorName = detail?.actor.name;
  const actorRole = detail?.actor.role;

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      title={eventTitle(row.event_type, t, i18n)}
      subtitle={formatDateTime(row.timestamp, i18n.language)}
      icon={
        <span
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg"
          style={{
            color,
            backgroundColor: `color-mix(in srgb, ${color} 12%, white)`,
          }}
          aria-hidden="true"
        >
          {icon}
        </span>
      }
      data-testid="audit-trail-event-detail"
    >
      <div className="flex flex-col gap-4">
        {sentence && (
          // A sentence keeps its lines, but a name in it with no spaces is
          // broken to fit, and a very long one is cropped after three lines.
          <p
            className="line-clamp-3 text-[14px] leading-6 text-tremor-content [overflow-wrap:anywhere]"
            title={sentence}
          >
            {sentence}
          </p>
        )}

        {isError ? (
          <p
            role="alert"
            className="border-t border-hairline pt-4 text-[13px] text-tremor-content"
            data-testid="audit-trail-event-detail-error"
          >
            {t('auditTrailModule.detail.loadError')}
          </p>
        ) : !detail && isFetching ? (
          <div
            className="flex animate-pulse flex-col gap-4 border-t border-hairline pt-4"
            data-testid="audit-trail-event-detail-loading"
          >
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-skeleton" />
              <div className="h-3 w-1/3 rounded bg-skeleton" />
            </div>
            <div className="h-3 w-1/2 rounded bg-skeleton" />
            <div className="h-3 w-2/3 rounded bg-skeleton" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={actorName || undefined} size="sm" />
                <span className="truncate text-[14px] font-medium text-tremor-content-strong">
                  {actorName || t('auditTrailModule.unknownActor')}
                </span>
              </div>
              {actorRole && (
                <RoleBadge
                  role={actorRole}
                  label={t(`roleLabels.${actorRole}`, {
                    defaultValue: actorRole,
                  })}
                />
              )}
            </div>

            <Field label={t('auditTrailModule.detail.severity')}>
              <Status
                status={severity}
                display="dot"
                label={t(`auditTrailModule.severity.${severity}`)}
              />
            </Field>

            <Field label={t('auditTrailModule.detail.resource')}>
              {resourceName ? (
                // The name is cropped; its type stays in view after it.
                <span
                  className="flex min-w-0 gap-1"
                  title={t('auditTrailModule.detail.resourceNamed', {
                    name: resourceName,
                    type: resourceType,
                  })}
                >
                  <span className="min-w-0 truncate">{resourceName}</span>
                  <span className="flex-none text-tremor-content">
                    ({resourceType})
                  </span>
                </span>
              ) : (
                resourceType
              )}
            </Field>

            {detail?.organization && (
              <Field label={t('auditTrailModule.detail.organization')}>
                <Cropped text={detail.organization} />
              </Field>
            )}

            {detail && detail.details.length > 0 && (
              <Field label={t('auditTrailModule.detail.details')}>
                <dl
                  className="flex flex-col gap-2 rounded-lg bg-tremor-background-muted px-4 py-3"
                  data-testid="audit-trail-event-detail-details"
                >
                  {detail.details.map(({ key, value }) => {
                    const { label, text, isCode } = describeDetail(
                      key,
                      value,
                      t,
                      i18n
                    );
                    return (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-4 text-[13px]"
                      >
                        <dt className="flex-none text-tremor-content">
                          {label}
                        </dt>
                        <dd className="min-w-0">
                          <Cropped
                            text={text}
                            className={`text-right text-tremor-content-strong ${
                              isCode ? 'font-mono' : ''
                            }`}
                          />
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </Field>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
