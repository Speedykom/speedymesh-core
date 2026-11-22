import { X } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from 'react-tooltip';

import Button from '@/common/components/ui/Button';
import type { AuditDailyActivity } from '@/common/redux/auditLogApi';
import { dateLocale } from '@/common/utils/datetime';
import type { DateRange } from './filters';

const DAY_MS = 24 * 60 * 60 * 1000;
// The bars' height at the busiest day, in px. The plot keeps room above it for
// the severity dot.
const MAX_BAR_HEIGHT = 64;
const MIN_BAR_HEIGHT = 4;
const EMPTY_DAY_HEIGHT = 2;

const CRITICAL_DOT = 'rgb(var(--color-status-dot-danger))';
const WARNING_DOT = 'rgb(var(--color-status-dot-warning))';

export interface ChartDay {
  /**
   * The day as YYYY-MM-DD, a calendar day in the viewer's time zone: the
   * stats are asked for in it (viewerTimeZone), and the list groups by it.
   */
  date: string;
  count: number;
  critical: boolean;
  warning: boolean;
}

// How many days the chart draws for the fixed ranges. "Today" is a single day
// and gets no chart; "all time" is sized to the events (see allTimeWindow).
const RANGE_DAYS: Record<'7d' | '30d', number> = { '7d': 7, '30d': 30 };
// "All time" draws at least this many days, so a few recent events still get
// a readable row of bars, and at most as many as the backend sends.
const ALL_TIME_MIN_DAYS = 30;
const ALL_TIME_MAX_DAYS = 90; // DAILY_MAX_DAYS in audit_log/views.py

// The chart walks calendar dates, not instants: a YYYY-MM-DD is read as that
// date's midnight in UTC only to count days, where no clock change can make a
// day 23 or 25 hours long.
const utcDay = (date: string) => Date.parse(`${date}T00:00:00Z`);

/**
 * The first and last day "all time" draws, as UTC midnights. It runs from the
 * first day with events to today. When that is more than ALL_TIME_MAX_DAYS,
 * it is the ALL_TIME_MAX_DAYS ending today, or, when the last event is older
 * than that, ending on the last day with events: the chart is never a row of
 * empty days while the list below holds events.
 */
function allTimeWindow(daily: AuditDailyActivity[], today: number) {
  const dates = daily.map((day) => utcDay(day.date)).sort((a, b) => a - b);
  if (dates.length === 0) {
    return { start: today - (ALL_TIME_MIN_DAYS - 1) * DAY_MS, end: today };
  }
  const first = dates[0];
  const last = dates[dates.length - 1];
  const end = today - last < ALL_TIME_MAX_DAYS * DAY_MS ? today : last;
  const start = Math.min(
    Math.max(first, end - (ALL_TIME_MAX_DAYS - 1) * DAY_MS),
    end - (ALL_TIME_MIN_DAYS - 1) * DAY_MS
  );
  return { start, end };
}

/**
 * Every day the chart draws, oldest first: the last 7 or 30 days for those
 * ranges, and the days with events for "all time" (see allTimeWindow). The
 * backend only lists days that have events (audit_log/views.py
 * _daily_activity), so the others are filled in empty. Days are the viewer's
 * calendar days, as the backend groups them when given the viewer's time zone
 * and as the list groups its rows, so a bar, the list it opens and the Today
 * card all agree on what a day is.
 */
export function chartDays(
  daily: AuditDailyActivity[],
  range: DateRange,
  now: Date = new Date()
): ChartDay[] | null {
  if (range === 'today') return null;
  const byDate = new Map(daily.map((day) => [day.date, day]));
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const { start, end } =
    range === 'all'
      ? allTimeWindow(daily, today)
      : { start: today - (RANGE_DAYS[range] - 1) * DAY_MS, end: today };
  const days: ChartDay[] = [];
  for (let time = start; time <= end; time += DAY_MS) {
    const date = new Date(time).toISOString().slice(0, 10);
    const found = byDate.get(date);
    days.push({
      date,
      count: found?.count ?? 0,
      critical: found?.critical ?? false,
      warning: found?.warning ?? false,
    });
  }
  return days;
}

function barHeight(count: number, busiest: number) {
  if (count === 0 || busiest === 0) return EMPTY_DAY_HEIGHT;
  return Math.max(
    MIN_BAR_HEIGHT,
    Math.round((count / busiest) * MAX_BAR_HEIGHT)
  );
}

interface AuditActivityChartProps {
  daily: AuditDailyActivity[] | undefined;
  dateRange: DateRange;
  isLoading?: boolean;
  /** The day the list is narrowed to, as YYYY-MM-DD, or null for none. */
  selectedDay: string | null;
  /** Called with a day to show its events, or null to show every day again. */
  onSelectDay: (day: string | null) => void;
}

// "Daily activity": one bar per day, as tall as the day is busy, with a red or
// amber dot above a day that holds a critical or warning event. Hovering or
// focusing a bar tells its date and numbers; clicking it narrows the list to
// that day, and clicking it again shows every day.
export default function AuditActivityChart({
  daily,
  dateRange,
  isLoading = false,
  selectedDay,
  onSelectDay,
}: AuditActivityChartProps) {
  const { t, i18n } = useTranslation();
  const tooltipId = useId();

  const days = chartDays(daily ?? [], dateRange);
  if (!days) return null;

  const busiest = Math.max(0, ...days.map((day) => day.count));
  // The date is a calendar date, read as UTC midnight (utcDay): format it in
  // UTC too, so it is not moved to the day before west of Greenwich.
  const formatDay = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString(
      dateLocale(i18n.language),
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
    );
  const describe = (day: ChartDay) =>
    [
      formatDay(day.date),
      t('auditTrailModule.activity.events', { count: day.count }),
      day.critical && t('auditTrailModule.activity.critical'),
      !day.critical && day.warning && t('auditTrailModule.activity.warning'),
    ]
      .filter(Boolean)
      .join(', ');

  return (
    <section
      className="rounded-xl border border-hairline bg-white p-5 shadow-sm"
      aria-labelledby={`${tooltipId}-title`}
      data-testid="audit-trail-activity-chart"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id={`${tooltipId}-title`}
            className="text-[14px] font-medium text-tremor-content-strong"
          >
            {t('auditTrailModule.activity.title')}
          </h2>
          <p className="mt-1 text-[12px] text-tremor-content-subtle">
            {t('auditTrailModule.activity.hint')}
          </p>
        </div>
        {selectedDay && (
          <Button
            variant="neutral"
            size="sm"
            icon={X}
            iconPlacement="end"
            onClick={() => onSelectDay(null)}
            aria-label={t('auditTrailModule.activity.showEveryDay')}
            data-testid="audit-trail-activity-clear"
          >
            {formatDay(selectedDay)}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div
          className="mt-4 flex h-20 animate-pulse items-end gap-1"
          data-testid="audit-trail-activity-loading"
        >
          {days.map((day, index) => (
            <div
              key={day.date}
              className="flex-1 rounded-t-[3px] bg-skeleton"
              style={{ height: 12 + ((index * 7) % 40) }}
            />
          ))}
        </div>
      ) : (
        <div
          role="group"
          aria-label={t('auditTrailModule.activity.title')}
          className="mt-4 flex h-20 items-end gap-1"
        >
          {days.map((day) => {
            const selected = day.date === selectedDay;
            const dot = day.critical
              ? CRITICAL_DOT
              : day.warning
                ? WARNING_DOT
                : null;
            return (
              <button
                key={day.date}
                type="button"
                // The whole column is the target, not only the painted bar, so
                // a quiet day is as easy to reach as a busy one.
                className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 focus:outline-none"
                aria-label={describe(day)}
                aria-pressed={selected}
                data-tooltip-id={tooltipId}
                data-tooltip-content={describe(day)}
                data-testid={`audit-trail-activity-day-${day.date}`}
                onClick={() => onSelectDay(selected ? null : day.date)}
              >
                {dot && (
                  <span
                    className="h-1.5 w-1.5 flex-none rounded-full"
                    style={{ backgroundColor: dot }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`w-full flex-none rounded-t-[3px] transition-colors group-focus-visible:ring-2 group-focus-visible:ring-primary ${
                    selected
                      ? 'bg-primary'
                      : day.count === 0
                        ? 'bg-primary/10 group-hover:bg-primary/25'
                        : 'bg-primary/25 group-hover:bg-primary/40'
                  }`}
                  style={{ height: barHeight(day.count, busiest) }}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-hairline pt-4 text-[12px] text-tremor-content">
        <span className="flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: CRITICAL_DOT }}
            aria-hidden="true"
          />
          {t('auditTrailModule.activity.legendCritical')}
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: WARNING_DOT }}
            aria-hidden="true"
          />
          {t('auditTrailModule.activity.legendWarning')}
        </span>
      </div>

      <Tooltip
        id={tooltipId}
        place="top"
        openEvents={{ mouseenter: true, focus: true }}
        closeEvents={{ mouseleave: true, blur: true }}
        globalCloseEvents={{ escape: true }}
        className="!rounded-lg !bg-tremor-content-strong !opacity-100 z-[10002]"
        style={{ fontSize: 12.5, lineHeight: '18px', padding: '8px 12px' }}
      />
    </section>
  );
}
