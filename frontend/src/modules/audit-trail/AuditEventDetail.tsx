import { useTranslation } from 'react-i18next';

import RoleBadge from '@/common/components/RoleBadge';
import {
  CroppedText,
  EventDetailActor,
  EventDetailField,
  EventDetailList,
  EventDetailModal,
  EventDetailSkeleton,
} from '@/common/components/ui/EventDetail';
import { Status } from '@/common/components/ui/Status';
import {
  useGetAuditLogQuery,
  type AuditLogRow,
} from '@/common/redux/auditLogApi';
import { formatDateTime } from '@/common/utils/datetime';
import { describeDetail } from './detailWords';
import { eventIcon } from './AuditEventList';
import { eventCodeToWords, eventMessage, eventTitle } from './eventMessage';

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
    <EventDetailModal
      onClose={onClose}
      title={eventTitle(row.event_type, t, i18n, params)}
      time={formatDateTime(row.timestamp, i18n.language)}
      icon={icon}
      color={color}
      sentence={sentence || undefined}
      data-testid="audit-trail-event-detail"
    >
      {isError ? (
        <p
          role="alert"
          className="border-t border-hairline pt-4 text-[13px] text-tremor-content"
          data-testid="audit-trail-event-detail-error"
        >
          {t('auditTrailModule.detail.loadError')}
        </p>
      ) : !detail && isFetching ? (
        <EventDetailSkeleton data-testid="audit-trail-event-detail-loading" />
      ) : (
        <>
          <EventDetailActor
            name={actorName || t('auditTrailModule.unknownActor')}
            avatarName={actorName || undefined}
            badge={
              actorRole && (
                <RoleBadge
                  role={actorRole}
                  label={t(`roleLabels.${actorRole}`, {
                    defaultValue: actorRole,
                  })}
                />
              )
            }
          />

          <EventDetailField label={t('auditTrailModule.detail.severity')}>
            <Status
              status={severity}
              display="dot"
              label={t(`auditTrailModule.severity.${severity}`)}
            />
          </EventDetailField>

          <EventDetailField label={t('auditTrailModule.detail.resource')}>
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
          </EventDetailField>

          {detail?.organization && (
            <EventDetailField label={t('auditTrailModule.detail.organization')}>
              <CroppedText text={detail.organization} />
            </EventDetailField>
          )}

          {detail && detail.details.length > 0 && (
            <EventDetailField label={t('auditTrailModule.detail.details')}>
              <EventDetailList
                data-testid="audit-trail-event-detail-details"
                entries={detail.details.map(({ key, value }) => ({
                  key,
                  ...describeDetail(key, value, t, i18n),
                }))}
              />
            </EventDetailField>
          )}
        </>
      )}
    </EventDetailModal>
  );
}
