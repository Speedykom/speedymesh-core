import { dateLocale } from './datetime';

// Splitting a feed of events into the viewer's calendar days, and naming each
// day: "Today", then its date. Shared by the audit trail and the activity feeds.

export const UNKNOWN_DAY = 'unknown';

export interface EventDay<Row> {
  /** The local calendar day, as YYYY-MM-DD, or "unknown". */
  key: string;
  /** Midnight at the start of that day, in the viewer's time zone. Null for "unknown". */
  date: Date | null;
  rows: Row[];
}

export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// The rows, in the order they came, split into the viewer's calendar days. A
// row whose time cannot be read gets an "unknown" day of its own: an event is
// never dropped.
export function groupByDay<Row>(
  rows: Row[],
  timeOf: (row: Row) => string
): EventDay<Row>[] {
  const days: EventDay<Row>[] = [];
  for (const row of rows) {
    const time = new Date(timeOf(row));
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

// "Today" for today, the full date ("25 November 2026") for any other day.
export function dayHeading(
  day: Pick<EventDay<unknown>, 'key' | 'date'>,
  language: string,
  words: { today: string; unknownDate: string }
): string {
  if (!day.date) return words.unknownDate;
  if (day.key === localDayKey(new Date())) return words.today;
  return day.date.toLocaleDateString(dateLocale(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
