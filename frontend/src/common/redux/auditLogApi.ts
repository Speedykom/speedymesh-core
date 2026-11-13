import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from './api';

export interface AuditLogRow {
  id: string;
  event_type: string;
  resource_type: string;
  resource_id: string;
  user_id: string;
  timestamp: string;
  /** Placeholders for this event's message, limited to the ones it uses. */
  message_params?: Record<string, unknown>;
}

export interface AuditLogListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: AuditLogRow[];
}

export interface AuditLogListParams {
  page?: number;
  page_size?: number;
  search?: string;
  event_type?: string;
  resource_type?: string;
}

export const auditLogApi = createApi({
  reducerPath: 'auditLogApi',
  baseQuery,
  tagTypes: ['AuditLog'],
  endpoints: (builder) => ({
    getAuditLogs: builder.query<AuditLogListResponse, AuditLogListParams>({
      query: (params) => ({
        url: 'audit-logs/',
        method: 'GET',
        params,
      }),
      providesTags: ['AuditLog'],
    }),
  }),
});

export const { useGetAuditLogsQuery } = auditLogApi;
