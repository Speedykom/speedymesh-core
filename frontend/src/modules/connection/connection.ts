import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  Connection,
  ConnectionListResponse,
  ConnectionPayload,
  ConnectionSampleResult,
  ConnectionTestResult,
  ConnectionValues,
  FileSampleResult,
  ConnectorType,
} from './interface';

export const connectionApi = createApi({
  reducerPath: 'connectionApi',
  baseQuery,
  tagTypes: ['Connection'],
  endpoints: (builder) => ({
    getConnectionTypes: builder.query<{ types: ConnectorType[] }, void>({
      query: () => '/connections/types/',
    }),
    listConnections: builder.query<ConnectionListResponse, void>({
      query: () => '/connections/',
      providesTags: ['Connection'],
    }),
    createConnection: builder.mutation<Connection, ConnectionPayload>({
      query: (body) => ({ url: '/connections/', method: 'POST', body }),
      invalidatesTags: ['Connection'],
    }),
    updateConnection: builder.mutation<
      Connection,
      { id: string } & Partial<ConnectionPayload>
    >({
      query: ({ id, ...body }) => ({
        url: `/connections/${id}/`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Connection'],
    }),
    deleteConnection: builder.mutation<void, string>({
      query: (id) => ({ url: `/connections/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['Connection'],
    }),
    testConnection: builder.mutation<
      ConnectionTestResult,
      { id: string; values?: ConnectionValues }
    >({
      query: ({ id, values }) => ({
        url: `/connections/${id}/test/`,
        method: 'POST',
        body: values ? { values } : {},
      }),
      // A saved test (no edits) updates the card's status.
      invalidatesTags: (_result, _error, { values }) =>
        values ? [] : ['Connection'],
    }),
    sampleConnection: builder.mutation<
      ConnectionSampleResult,
      { id: string; path: string; query: string; rowsPath?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/connections/${id}/sample/`,
        method: 'POST',
        body,
      }),
    }),
    sampleFileConnection: builder.mutation<
      FileSampleResult,
      { id: string; delimiter: string }
    >({
      query: ({ id, delimiter }) => ({
        url: `/connections/${id}/sample/`,
        method: 'POST',
        body: { delimiter },
      }),
    }),
    testDraftConnection: builder.mutation<
      ConnectionTestResult,
      { type: string; values: ConnectionValues }
    >({
      query: (body) => ({ url: '/connections/test/', method: 'POST', body }),
    }),
  }),
});

export const {
  useGetConnectionTypesQuery,
  useListConnectionsQuery,
  useCreateConnectionMutation,
  useUpdateConnectionMutation,
  useDeleteConnectionMutation,
  useTestConnectionMutation,
  useSampleConnectionMutation,
  useSampleFileConnectionMutation,
  useTestDraftConnectionMutation,
} = connectionApi;
