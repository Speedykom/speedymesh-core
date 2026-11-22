import React from 'react';
import {
  Activity,
  Building2,
  CircleCheck,
  CircleX,
  FileCheck,
  KeyRound,
  LogIn,
  Package,
  Trash2,
  UserCog,
  UserPlus,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EVENT_META } from '@/common/components/ui/eventMeta';
import { Status } from '@/common/components/ui/Status';
import type { AuditLogRow } from '@/common/redux/auditLogApi';
import {
  dateLocale,
  formatDateTime,
  formatRelativeTime,
} from '@/common/utils/datetime';
import { eventMessage, eventTitle } from './eventMessage';

type EventIcon = { color: string; icon: React.ReactNode };

const ICON_SIZE = 20;
// Colours from the design tokens (styles/tokens/default.css).
const token = (name: string) => `rgb(var(--color-${name}))`;
const PRIMARY = token('primary');
const BLUE = token('stat-blue');
const VIOLET = token('stat-violet');
const AMBER = token('stat-amber');
const RED = token('stat-red');
const GREEN = token('stat-green');
const MUTED = token('fg-subtle');

function iconOf(Icon: LucideIcon, color: string): EventIcon {
  return { color, icon: <Icon size={ICON_SIZE} aria-hidden="true" /> };
}

// The icon of an event, in the same plain coloured style the home dashboard's
// activity feed uses: first the feed's own icon for the event type
// (EVENT_META), then the audit-only types below, then the event's category.
const AUDIT_EVENT_ICON: Record<string, EventIcon> = {
  ORGANIZATION_DELETED: iconOf(Trash2, RED),
  TEAM_DELETED: iconOf(Trash2, RED),
  ACCESS_REQUEST_DENIED: iconOf(CircleX, RED),
  DATASPACE_PUBLICATION_APPROVED: iconOf(CircleCheck, GREEN),
  DATASPACE_PUBLICATION_TEAM_APPROVED: iconOf(CircleCheck, GREEN),
};

// One icon and one colour per category (audit_log/classification.py), for an
// event type with no icon of its own. An event with no category gets the plain
// activity icon.
const CATEGORY_ICON: Record<string, EventIcon> = {
  sign_in_access: iconOf(LogIn, BLUE),
  roles_permissions: iconOf(UserCog, VIOLET),
  user_lifecycle: iconOf(UserPlus, BLUE),
  data_products: iconOf(Package, PRIMARY),
  pipelines: iconOf(Workflow, VIOLET),
  data_contracts: iconOf(FileCheck, AMBER),
  access_requests: iconOf(KeyRound, PRIMARY),
  organizations_teams: iconOf(Building2, PRIMARY),
};
const NO_CATEGORY_ICON = iconOf(Activity, MUTED);

export function eventIcon(row: AuditLogRow): EventIcon {
  return (
    EVENT_META[row.event_type] ??
    AUDIT_EVENT_ICON[row.event_type] ??
    (row.category ? CATEGORY_ICON[row.category] : undefined) ??
    NO_CATEGORY_ICON
  );
}

// Severities a row is labelled with, after its title: "Warning" or "Critical"
// in words, the same label as the event detail's Severity field. Routine
// (info) events get none, so the risky ones stand out.
const LABELLED_SEVERITIES = new Set(['warning', 'critical']);

const UNKNOWN_DAY = 'unknown';

export interface EventDay {
  /** The local calendar day, as YYYY-MM-DD, or "unknown". */
  key: string;
  /** Midnight at the start of that day, in the viewer's time zone. Null for "unknown". */
  date: Date | null;
  rows: AuditLogRow[];
}

function localDayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// The rows, in the order they came, split into the viewer's calendar days. A
// row whose time cannot be read gets an "unknown" day of its own: an audit
// row is never dropped.
export function groupEventsByDay(rows: AuditLogRow[]): EventDay[] {
  const days: EventDay[] = [];
  for (const row of rows) {
    const time = new Date(row.timestamp);
    const readable = !Number.isNaN(time.getTime());
    const key = readable ? localDayKey(time) : UNKNOWN_DAY;
    const last = days[days.length - 1];
    if (last && last.key === key) {
      last.rows.push(row);
    } else {
      days.push({
        key,
        date: readable
          ? new Date(time.getFullYear(), time.getMonth(), time.getDate())
          : null,
        rows: [row],
      });
    }
  }
  return days;
}

interface AuditEventListProps {
  rows: AuditLogRow[];
  isLoading?: boolean;
  /** Shown instead of the list when there are no rows. */
  emptyState?: React.ReactNode;
  /** Below the list, for example the pagination. */
  footer?: React.ReactNode;
  /** When given, each event is a button that calls this with the event. */
  onSelect?: (row: AuditLogRow) => void;
}

// The events as a feed, grouped by day: "Today", then each date. Each event
// shows its icon, a title, a sentence naming who did what, and how
// long ago it happened.
export default function AuditEventList({
  rows,
  isLoading,
  emptyState,
  footer,
  onSelect,
}: AuditEventListProps) {
  const { t, i18n } = useTranslation();

  const dayLabel = (day: EventDay) => {
    if (!day.date) return t('auditTrailModule.unknownDate');
    if (day.key === localDayKey(new Date())) {
      return t('auditTrailModule.dateRange.today');
    }
    return day.date.toLocaleDateString(dateLocale(i18n.language), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <div
        className="divide-y divide-hairline"
        data-testid="audit-trail-event-list-loading"
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} className="flex animate-pulse gap-4 px-6 py-5">
            <div className="h-5 w-5 rounded bg-skeleton" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-1/4 rounded bg-skeleton" />
              <div className="h-3 w-2/3 rounded bg-skeleton" />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (rows.length === 0 && emptyState) {
    body = emptyState;
  } else {
    body = (
      <div
        role="list"
        aria-label={t('auditTrailModule.listLabel')}
        className="pb-5 pt-2"
        data-testid="audit-trail-event-list"
      >
        {groupEventsByDay(rows).map((day) => (
          <section key={day.key} data-testid={`audit-trail-day-${day.key}`}>
            <h3 className="px-6 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-tremor-content">
              {dayLabel(day)}
            </h3>
            <div>
              {day.rows.map((row) => {
                const { icon, color } = eventIcon(row);
                const sentence = eventMessage(row, t, i18n);
                const severity =
                  row.severity && LABELLED_SEVERITIES.has(row.severity)
                    ? row.severity
                    : null;
                const content = (
                  <>
                    <span
                      className="mt-0.5 flex-none"
                      style={{ color }}
                      aria-hidden="true"
                    >
                      {icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      {/* A long title pushes the label onto the next line. */}
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[14px] font-medium text-tremor-content-strong">
                          {eventTitle(row.event_type, t, i18n)}
                        </span>
                        {severity && (
                          <Status
                            status={severity}
                            display="dot"
                            label={t(`auditTrailModule.severity.${severity}`)}
                          />
                        )}
                      </span>
                      {sentence && (
                        <span className="mt-1 block break-words text-[13px] text-tremor-content">
                          {sentence}
                        </span>
                      )}
                      <time
                        dateTime={row.timestamp}
                        title={formatDateTime(row.timestamp, i18n.language)}
                        className="mt-1.5 block text-[12px] text-tremor-content-subtle"
                      >
                        {formatRelativeTime(row.timestamp, i18n.language)}
                      </time>
                    </span>
                  </>
                );
                // The row runs to the card's edges, so the hover fills it; the
                // divider stays inset, in line with the text.
                const className =
                  'relative flex w-full items-start gap-4 px-6 py-5 text-left after:absolute after:inset-x-6 after:bottom-0 after:h-px after:bg-hairline last:after:hidden';
                return onSelect ? (
                  <button
                    key={row.id}
                    type="button"
                    role="listitem"
                    data-severity={row.severity ?? 'info'}
                    className={`${className} hover:bg-tremor-background-muted focus:outline-none focus-visible:bg-tremor-background-muted`}
                    onClick={() => onSelect(row)}
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={row.id}
                    role="listitem"
                    data-severity={row.severity ?? 'info'}
                    className={className}
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-white shadow-sm">
      {body}
      {footer}
    </div>
  );
}
