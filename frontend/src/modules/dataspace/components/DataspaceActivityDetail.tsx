import Link from 'next/link';
import { Cog, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CroppedText,
  EventDetailActor,
  EventDetailField,
  EventDetailList,
  EventDetailModal,
  type EventDetailEntry,
} from '@/common/components/ui/EventDetail';
import { formatDateTime } from '@/common/utils/datetime';
import {
  activityActor,
  activityGroupOf,
  activityLabel,
  activityResource,
  activitySentence,
  type ApiActivityRow,
} from '../activity';
import { activityEventMeta } from './activityEventMeta';

// One dataspace event, opened from the Audit page or a publication's Audit tab.
// Everything shown comes from the activity row itself: the endpoint returns no
// more about an event, and never its audit metadata.
export function DataspaceActivityDetail({
  row,
  onClose,
}: {
  /** The event picked in the feed, or null when the detail is closed. */
  row: ApiActivityRow | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  if (!row) return null;

  const { icon, color } = activityEventMeta(row.type);
  const actor = activityActor(row);
  const resource = activityResource(row);
  const group = activityGroupOf(row.type);
  const resourceName =
    resource.kind === 'publication'
      ? resource.name
      : resource.kind === 'none'
        ? undefined
        : t(`dataspace.audit.resources.${resource.kind}`);
  const resourceHref = 'href' in resource ? resource.href : undefined;

  const entries: EventDetailEntry[] = [
    {
      key: 'type',
      label: t('dataspace.audit.detail.eventCode'),
      text: row.type,
      isCode: true,
    },
    {
      key: 'id',
      label: t('dataspace.audit.detail.eventId'),
      text: row.id,
      isCode: true,
    },
  ];
  if (row.resource.id) {
    entries.push({
      key: 'resource',
      label: t(`dataspace.audit.detail.resourceIds.${row.resource.type}`),
      text: row.resource.id,
      isCode: true,
    });
  }

  return (
    <EventDetailModal
      onClose={onClose}
      title={activityLabel(row.type, t)}
      time={formatDateTime(row.time, i18n.language)}
      icon={icon}
      color={color}
      sentence={activitySentence(row, t)}
      data-testid="dataspace-activity-detail"
    >
      <EventDetailActor
        name={
          actor.kind === 'person'
            ? actor.name
            : t(`dataspace.audit.actors.${actor.kind}`)
        }
        avatarName={actor.kind === 'person' ? actor.name : undefined}
        icon={
          actor.kind === 'connector' ? (
            <Plug size={16} />
          ) : actor.kind === 'system' ? (
            <Cog size={16} />
          ) : undefined
        }
        badge={
          actor.kind === 'connector' || actor.kind === 'system' ? (
            <span className="flex-none rounded-full bg-tremor-background-muted px-2.5 py-0.5 text-[12px] text-tremor-content">
              {t('dataspace.audit.detail.platform')}
            </span>
          ) : undefined
        }
      />

      {group && (
        <EventDetailField label={t('dataspace.audit.detail.category')}>
          {t(`dataspace.audit.groups.${group}`)}
        </EventDetailField>
      )}

      {row.partner && (
        <EventDetailField label={t('dataspace.audit.detail.partner')}>
          {row.partner.name?.trim() ? (
            <span className="flex min-w-0 flex-col">
              <CroppedText text={row.partner.name.trim()} />
              <CroppedText
                text={row.partner.did}
                className="font-mono text-[12px] text-tremor-content"
              />
            </span>
          ) : (
            <CroppedText text={row.partner.did} className="font-mono" />
          )}
        </EventDetailField>
      )}

      {resourceName && (
        <EventDetailField label={t('dataspace.audit.detail.concerns')}>
          {resourceHref ? (
            <Link
              href={resourceHref}
              onClick={onClose}
              className="block min-w-0 truncate text-primary hover:underline"
              title={resourceName}
            >
              {resourceName}
            </Link>
          ) : (
            <span className="block min-w-0 truncate" title={resourceName}>
              {resourceName}
            </span>
          )}
        </EventDetailField>
      )}

      <EventDetailField label={t('dataspace.audit.detail.details')}>
        <EventDetailList
          entries={entries}
          data-testid="dataspace-activity-detail-details"
        />
      </EventDetailField>
    </EventDetailModal>
  );
}
