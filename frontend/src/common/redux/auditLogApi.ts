import {
  createApi,
  type FetchBaseQueryMeta,
} from '@reduxjs/toolkit/query/react';
import { baseQuery } from './api';
import {
  buildAuditQuery,
  viewerTimeZone,
  type AuditFilters,
  type AuditQueryParams,
  type Severity,
} from '@/modules/audit-trail/filters';

export interface AuditLogRow {
  id: string;
  event_type: string;
  resource_type: string;
  resource_id: string;
  user_id: string;
  timestamp: string;
  /** The category slug (audit_log/classification.py), or null for none. */
  category?: string | null;
  severity?: Severity;
  /** Placeholders for this event's message, limited to the ones it uses. */
  message_params?: Record<string, unknown>;
}

/**
 * The export file with what the backend says about it. A file cut at the
 * backend's limit looks complete, so the backend marks it in the
 * X-Audit-Export-* headers (audit_log/views.py).
 */
export interface AuditExportResult {
  file: Blob;
  /** How many events the file may hold at most. */
  limit: number;
  /** How many events matched, inside the viewer's scope and the filters. */
  total: number;
  /** True when more events matched than the file holds. */
  truncated: boolean;
}

export interface AuditLogListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: AuditLogRow[];
}

/** The list's own parameters, plus the page's filters. */
export type AuditLogListParams = AuditQueryParams;

export interface AuditStatsPerson {
  user_id: string;
  /** Null when Keycloak does not know the person. */
  name: string | null;
  count: number;
}

export interface AuditDailyActivity {
  /** ISO date (YYYY-MM-DD) in the viewer's time zone. Days with no events are not listed. */
  date: string;
  count: number;
  critical: boolean;
  warning: boolean;
}

export interface AuditLogStats {
  total_logs: number;
  today: number;
  last_7_days: number;
  logs_by_event_type: Record<string, number>;
  /** Count per category slug under the other filters (the category filter itself does not narrow it). */
  logs_by_category: Record<string, number>;
  logs_by_resource_type: Record<string, number>;
  top_users: AuditStatsPerson[];
  /** Only team admins get one; everyone else gets null. */
  most_active: AuditStatsPerson | null;
  daily: AuditDailyActivity[];
  date_range: { start: string; end: string; days: number } | null;
}

/**
 * One event as GET /audit-logs/<id>/ returns it for the detail view: the
 * list's fields, plus who did it, the organization and the readable details.
 * The raw metadata is not sent (AuditLogDetailPageSerializer).
 */
export interface AuditLogDetail extends AuditLogRow {
  actor: {
    /** Null when Keycloak does not know the person. */
    name: string | null;
    /** Their highest platform role, e.g. "team_admin", or null. */
    role: string | null;
  };
  /** The organization the event names, or the one of who did it. */
  organization: string | null;
  details: { key: string; value: string | number | boolean }[];
}

function withQuery(path: string, query: string) {
  return query ? `${path}?${query}` : path;
}

export const auditLogApi = createApi({
  reducerPath: 'auditLogApi',
  baseQuery,
  tagTypes: ['AuditLog'],
  endpoints: (builder) => ({
    getAuditLogs: builder.query<AuditLogListResponse, AuditLogListParams>({
      query: (params) => ({
        url: withQuery('audit-logs/', buildAuditQuery(params)),
        method: 'GET',
      }),
      providesTags: ['AuditLog'],
    }),
    // Counts, the daily activity and the category counts, under the same
    // search and filters as the list. "Today" and the daily activity are
    // counted in the viewer's time zone, the days the list groups by.
    getAuditLogStats: builder.query<AuditLogStats, AuditFilters>({
      query: (filters) => {
        const query = new URLSearchParams(buildAuditQuery({ filters }));
        const timeZone = viewerTimeZone();
        if (timeZone) query.set('tz', timeZone);
        return {
          url: withQuery('audit-logs/stats/', query.toString()),
          method: 'GET',
        };
      },
      providesTags: ['AuditLog'],
    }),
    getAuditLog: builder.query<AuditLogDetail, string>({
      query: (id) => ({ url: `audit-logs/${id}/`, method: 'GET' }),
    }),
    // The CSV of exactly what the page shows: the caller's scope, the active
    // filters and the search text. Used as a lazy query; the file is not kept.
    exportAuditLogs: builder.query<AuditExportResult, AuditFilters>({
      query: (filters) => ({
        url: withQuery('audit-logs/export/', buildAuditQuery({ filters })),
        responseHandler: (response: Response) => response.blob(),
      }),
      // The headers are only on the response, so read them here. A backend that
      // does not send them gives a file that is taken as complete. The shared
      // baseQuery declares no meta type, so it is read as the fetch meta it is.
      transformResponse: (file: Blob, meta): AuditExportResult => {
        const headers = (meta as FetchBaseQueryMeta | undefined)?.response
          ?.headers;
        return {
          file,
          limit: Number(headers?.get('X-Audit-Export-Limit')) || 0,
          total: Number(headers?.get('X-Audit-Export-Total')) || 0,
          truncated: headers?.get('X-Audit-Export-Truncated') === 'true',
        };
      },
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useGetAuditLogsQuery,
  useGetAuditLogStatsQuery,
  useGetAuditLogQuery,
  useLazyExportAuditLogsQuery,
} = auditLogApi;
