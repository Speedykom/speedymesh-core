import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { dayHeading, groupByDay } from '@/common/utils/eventDays';
import { wordsKey } from '@/common/utils/eventWords';
import {
  DEFAULT_EVENT_META,
  EVENT_META,
} from '@/common/components/ui/eventMeta';

// Re-exported for the callers that import them from here.
export { DEFAULT_EVENT_META, EVENT_META };

export interface ActivityFeedItem {
  id: string;
  event_type: string;
  resource_name?: string;
  // Makes resource_name a link.
  resource_href?: string;
  user_name?: string;
  outcome?: string;
  /** A sentence naming who did what, shown instead of the resource and user line. */
  description?: string;
  timestamp: string;
}

export function formatRelativeTime(isoString: string, locale: string): string {
  const diff = (new Date(isoString).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day');
  return rtf.format(Math.round(diff / 2592000), 'month');
}

/** "ACCESS_REQUEST_DENIED" -> "Access request denied". */
export function humanizeEventType(eventType: string): string {
  const words = eventType.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The label for an event type: its translation when the app has one, else the
 * type written as words. A new event type therefore never shows a raw or
 * "missing" key before someone adds its translation.
 */
export function useEventTypeLabel() {
  const { t, i18n } = useTranslation();
  return (eventType: string, params?: Record<string, unknown>) => {
    const key = wordsKey(eventType, 'title', params);
    return i18n.exists(key) ? t(key) : humanizeEventType(eventType);
  };
}

const activityContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.85 } },
};

const activityItem = {
  hidden: { opacity: 0, x: -16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.38, ease: 'easeOut' },
  },
};

export function ActivityFeed({
  activities,
  isLoading,
  viewAllLabel,
  noActivityLabel,
  viewAllHref,
  eventLabel,
  eventMeta,
  onSelect,
  groupByDay: byDay = false,
  emptyState,
}: {
  activities: ActivityFeedItem[];
  isLoading: boolean;
  viewAllLabel?: string;
  noActivityLabel: string;
  viewAllHref?: string;
  /** Renders the event-type label for an item; defaults to the type written as words. */
  eventLabel?: (eventType: string, params?: Record<string, unknown>) => string;
  /** Icon/color lookup for this caller's event-type vocabulary; defaults to (and falls back to) the built-in `EVENT_META` table. */
  eventMeta?: Record<string, { color: string; icon: ReactNode }>;
  /** Makes each item a button that opens its detail; the resource name is then plain text, the detail links to it. */
  onSelect?: (activity: ActivityFeedItem) => void;
  /** Heads each day's items with the day, "Today" then each date, as the audit trail does. */
  groupByDay?: boolean;
  /** Replaces the plain empty message, e.g. with an `EmptyState` that offers a next step. */
  emptyState?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const renderItem = (activity: ActivityFeedItem, isLast: boolean) => {
    const meta =
      (eventMeta ?? EVENT_META)[activity.event_type] ?? DEFAULT_EVENT_META;
    const content = (
      <>
        <div className="flex-shrink-0 mt-0.5" style={{ color: meta.color }}>
          {meta.icon}
        </div>
        <div>
          <h3 className="text-[14px] font-medium text-gray-900">
            {eventLabel
              ? eventLabel(activity.event_type, { outcome: activity.outcome })
              : humanizeEventType(activity.event_type)}
          </h3>
          {activity.description ? (
            <p className="mt-1 break-words text-[13px] text-gray-500">
              {activity.description}
            </p>
          ) : (
            (activity.resource_name || activity.user_name) && (
              <p className="text-[13px] text-gray-500 mt-1">
                {activity.resource_name &&
                  (activity.resource_href && !onSelect ? (
                    <Link
                      href={activity.resource_href}
                      className="text-primary hover:underline"
                    >
                      {activity.resource_name}
                    </Link>
                  ) : (
                    activity.resource_name
                  ))}
                {activity.resource_name && activity.user_name && ' — '}
                {activity.user_name}
              </p>
            )
          )}
          <p className="text-[12px] text-gray-400 mt-1.5">
            {formatRelativeTime(activity.timestamp, i18n.language)}
          </p>
        </div>
      </>
    );
    const border = isLast
      ? 'last:border-0 last:pb-0'
      : 'border-b border-gray-100';
    return onSelect ? (
      <motion.div key={activity.id} variants={activityItem} className={border}>
        <button
          type="button"
          className="-mx-3 flex w-[calc(100%+1.5rem)] items-start gap-4 rounded-lg px-3 py-5 text-left hover:bg-tremor-background-muted focus:outline-none focus-visible:bg-tremor-background-muted"
          onClick={() => onSelect(activity)}
        >
          {content}
        </button>
      </motion.div>
    ) : (
      <motion.div
        key={activity.id}
        variants={activityItem}
        className={`flex items-start gap-4 py-5 ${border}`}
      >
        {content}
      </motion.div>
    );
  };

  return (
    <>
      {isLoading ? (
        <div className="min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : activities.length === 0 ? (
        (emptyState ?? (
          <p className="text-[14px] text-gray-400 text-center py-8">
            {noActivityLabel}
          </p>
        ))
      ) : (
        <motion.div
          className="flex flex-col"
          variants={activityContainer}
          initial="hidden"
          animate="visible"
        >
          {byDay
            ? groupByDay(activities, (activity) => activity.timestamp).map(
                (day) => (
                  <section
                    key={day.key}
                    className="pt-6 first:pt-0"
                    data-testid={`activity-day-${day.key}`}
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-tremor-content">
                      {dayHeading(day, i18n.language, {
                        today: t('shared.today'),
                        unknownDate: t('shared.unknownDate'),
                      })}
                    </h3>
                    {day.rows.map((activity, idx) =>
                      renderItem(activity, idx === day.rows.length - 1)
                    )}
                  </section>
                )
              )
            : activities.map((activity, idx) =>
                renderItem(activity, idx === activities.length - 1)
              )}
        </motion.div>
      )}

      {!isLoading && activities.length > 0 && viewAllHref && viewAllLabel && (
        <motion.div
          className="mt-8 text-center pb-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.15, duration: 0.4 }}
        >
          <Link
            href={viewAllHref}
            className="text-[13.5px] font-medium text-primary hover:underline flex items-center justify-center gap-1"
          >
            {viewAllLabel}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </Link>
        </motion.div>
      )}
    </>
  );
}
