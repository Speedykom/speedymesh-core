// The Audit Trail page's filters, and how they become a request.
//
// The list, the stats and the CSV export must all be asked for with the same
// filters, so that the export holds exactly what the page shows (SPEED-1667).
// They all build their query here.

export type DateRange = 'all' | 'today' | '7d' | '30d';
export type Severity = 'info' | 'warning' | 'critical';

// The category slugs the backend knows (audit_log/classification.py), in the
// order the design lists them.
export const AUDIT_CATEGORIES = [
  'sign_in_access',
  'roles_permissions',
  'user_lifecycle',
  'data_products',
  'pipelines',
  'data_contracts',
  'access_requests',
  'organizations_teams',
] as const;

export const DATE_RANGES: DateRange[] = ['all', 'today', '7d', '30d'];
export const SEVERITIES: Severity[] = ['info', 'warning', 'critical'];

export interface AuditFilters {
  search: string;
  dateRange: DateRange;
  severities: Severity[];
  /** Category slugs, as the backend names them (audit_log/classification.py). */
  categories: string[];
  /**
   * One day picked on the activity chart, as YYYY-MM-DD, a calendar day in
   * the viewer's time zone (the one the chart counts days in). It narrows the
   * list and the export, not the stats, so the chart keeps every day to pick
   * from.
   */
  day?: string | null;
  /**
   * Event types and categories whose words on the page (an event's title, a
   * category's name, in the viewer's language) contain the search text. Worked
   * out from `search` by namedBySearch; sent with it so the backend, which
   * only stores codes, finds them too.
   */
  searchEventTypes?: string[];
  searchCategories?: string[];
}

export const EMPTY_FILTERS: AuditFilters = {
  search: '',
  dateRange: 'all',
  severities: [],
  categories: [],
};

export interface AuditQueryParams {
  page?: number;
  page_size?: number;
  search?: string;
  event_type?: string;
  resource_type?: string;
  filters?: AuditFilters;
}

const DAYS_IN_RANGE: Record<Exclude<DateRange, 'all' | 'today'>, number> = {
  '7d': 7,
  '30d': 30,
};

// The start of a preset range, as the viewer's calendar days: "last 7 days" is
// today and the six days before it. It is always midnight, never "now minus N
// days", so the request stays the same all day and RTK Query does not take it
// for a new one every time the clock moves.
export function startOfRange(range: DateRange, now: Date): string | undefined {
  if (range === 'all') return undefined;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range !== 'today') {
    start.setDate(start.getDate() - (DAYS_IN_RANGE[range] - 1));
  }
  return start.toISOString();
}

// The viewer's time zone, as an IANA name ("Africa/Nairobi"), sent with the
// stats so "Today" and the chart's days are the viewer's calendar days, the
// ones the list groups events by. Undefined when the browser does not say.
export function viewerTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

// From the first to the last instant of a calendar day (YYYY-MM-DD) in the
// viewer's time zone. Built from the date's parts, so a day with a clock
// change still runs from its midnight to the next.
export function localDayBounds(day: string): { start: string; end: string } {
  const [year, month, date] = day.split('-').map(Number);
  const start = new Date(year, month - 1, date);
  const next = new Date(year, month - 1, date + 1);
  return {
    start: start.toISOString(),
    end: new Date(next.getTime() - 1).toISOString(),
  };
}

// The number on the Filters button: each chosen severity and category, and the
// date range when it is not "all time". The search text has its own box and is
// not counted.
export function activeFilterCount(filters: AuditFilters): number {
  return (
    (filters.dateRange === 'all' ? 0 : 1) +
    filters.severities.length +
    filters.categories.length
  );
}

// The query string, without the leading "?". Several severities or categories
// are repeated keys (severity=warning&severity=critical): that is what the
// backend's multiple-choice filters read, and RTK Query's own `params` would
// join them with commas instead.
export function buildAuditQuery(
  params: AuditQueryParams,
  now: Date = new Date()
): string {
  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.page_size !== undefined) {
    query.set('page_size', String(params.page_size));
  }
  if (params.event_type) query.set('event_type', params.event_type);
  if (params.resource_type) query.set('resource_type', params.resource_type);

  const { filters } = params;
  const search = (filters ? filters.search : params.search)?.trim();
  if (search) {
    query.set('search', search);
    filters?.searchEventTypes?.forEach((type) =>
      query.append('search_event_type', type)
    );
    filters?.searchCategories?.forEach((category) =>
      query.append('search_category', category)
    );
  }

  if (filters) {
    if (filters.day) {
      const { start, end } = localDayBounds(filters.day);
      query.set('start_date', start);
      query.set('end_date', end);
    } else {
      const start = startOfRange(filters.dateRange, now);
      if (start) query.set('start_date', start);
    }
    filters.severities.forEach((severity) =>
      query.append('severity', severity)
    );
    filters.categories.forEach((category) =>
      query.append('category', category)
    );
  }
  return query.toString();
}

type Translate = (key: string, options?: Record<string, unknown>) => unknown;

// Shorter text would name almost every title ("a" is in most of them). Same
// floor as the backend's organization search (MIN_ORGANIZATION_TEXT_LENGTH).
const MIN_NAMING_TEXT_LENGTH = 3;

// Lower case, without accents, so "evenement" finds "Événement".
function fold(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// True when every word of the text is somewhere in the label, so "data
// product" and "product data" both find "Data Product Published".
function names(label: unknown, words: string[]) {
  if (typeof label !== 'string') return false;
  const folded = fold(label);
  return words.every((word) => folded.includes(word));
}

/**
 * The event types and categories the search text names by the words the page
 * shows for them, in the viewer's language. Empty fields are left out, so
 * filters with nothing named stay equal to the filters as they were chosen.
 */
export function namedBySearch(
  search: string,
  t: Translate
): Pick<AuditFilters, 'searchEventTypes' | 'searchCategories'> {
  const text = fold(search.trim());
  if (text.length < MIN_NAMING_TEXT_LENGTH) return {};
  const words = text.split(/\s+/);

  const events = t('homeDashboard.eventType', { returnObjects: true });
  const searchEventTypes =
    events && typeof events === 'object'
      ? Object.entries(events as Record<string, { title?: unknown }>)
          .filter(([, group]) => names(group?.title, words))
          .map(([type]) => type)
      : [];
  const searchCategories = AUDIT_CATEGORIES.filter((category) =>
    names(t(`auditTrailModule.categories.${category}`), words)
  );

  return {
    ...(searchEventTypes.length ? { searchEventTypes } : {}),
    ...(searchCategories.length
      ? { searchCategories: [...searchCategories] }
      : {}),
  };
}
