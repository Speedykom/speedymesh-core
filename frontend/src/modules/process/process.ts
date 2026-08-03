import { createApi } from '@reduxjs/toolkit/query/react';
import {
  DagForm,
  DagDetails,
  DagDetailsResponse,
  DagRunsResponse,
  DagRunsRequest,
  DagPipelineResponse,
  DagPipelineRequest,
  DagRunTasksResponse,
  DagRunTasksRequest,
  DagDatasetResponse,
} from '../../modules/process/interface';
import { baseQuery } from '@/common/redux/api';

export const processApi = createApi({
  reducerPath: 'processApi',
  baseQuery,
  tagTypes: ['process'],
  endpoints: (builder) => ({
    getDatasourceInfo: builder.query<DagDetailsResponse, string>({
      query: (datasource_id) => `/process/datasource/${datasource_id}/`,
      providesTags: ['process'],
    }),
    getProcess: builder.query<DagDetailsResponse, string>({
      query: (query) => `/process?query=${query}`,
      providesTags: ['process'],
    }),
    getProcessByTaskId: builder.query<DagDetailsResponse, string>({
      query: (taskId) => `/process?taskId=${taskId}`,
      providesTags: ['process'],
    }),
    getDatasetInfo: builder.query<DagDatasetResponse, string>({
      query: (dag_id) => `/process/${dag_id}/dataset`,
    }),
    createProcess: builder.mutation<void, DagForm>({
      query: (dagForm) => ({
        url: '/process',
        method: 'POST',
        body: { ...dagForm },
      }),
      invalidatesTags: ['process'],
    }),
    getProcessPipelineById: builder.query<DagPipelineResponse, string>({
      query: (dag_id) => ({
        url: `/process/${dag_id}/tasks`,
      }),
    }),
    getDagById: builder.query<DagDetails, string>({
      query: (dag_id) => ({
        url: `/process/${dag_id}`,
        method: 'GET',
      }),
    }),

    updateProcessPipelineById: builder.mutation<void, DagPipelineRequest>({
      query: ({ old_pipeline, new_pipeline, dag_id }) => ({
        url: `/process/${dag_id}`,
        body: { old_pipeline, new_pipeline },
        method: 'POST',
      }),
      invalidatesTags: ['process'],
    }),
    toggleProcessStatus: builder.mutation<void, string>({
      query: (dag_id) => ({
        url: `/process/${dag_id}`,
        method: 'PUT',
      }),
      invalidatesTags: ['process'],
    }),
    getProcessHistoryById: builder.query<DagRunsResponse, DagRunsRequest>({
      query: ({ dag_id, limit = 5, offset = 0, state }) => ({
        url: `/process/${dag_id}/dagRuns`,
        params: {
          limit,
          offset,
          ...(state ? { state } : {}),
        },
      }),
      providesTags: ['process'],
    }),
    getProcessHistoryTasksbyId: builder.query<
      DagRunTasksResponse,
      DagRunTasksRequest
    >({
      query: ({ dag_id, dag_run_id }) =>
        `/process/${dag_id}/dagRuns/${dag_run_id}/taskInstances`,
    }),
    runProcessById: builder.mutation<void, string>({
      query: (dag_id) => ({
        url: `/process/${dag_id}/dagRuns`,
        method: 'POST',
      }),
      invalidatesTags: ['process'],
    }),
    cancelProcessRun: builder.mutation<
      void,
      { dag_id: string; dag_run_id: string }
    >({
      query: ({ dag_id, dag_run_id }) => ({
        url: `/process/${dag_id}/dagRuns/${dag_run_id}`,
        method: 'PATCH',
      }),
      invalidatesTags: ['process'],
    }),
    getTaskLog: builder.query<
      { log: string },
      { dag_id: string; dag_run_id: string; task_id: string }
    >({
      query: ({ dag_id, dag_run_id, task_id }) =>
        `/process/${dag_id}/dagRuns/${dag_run_id}/taskInstances/${task_id}/logs`,
    }),
  }),
});

export const {
  useGetDatasourceInfoQuery,
  useGetProcessQuery,
  useGetProcessByTaskIdQuery,
  useCreateProcessMutation,
  useGetDatasetInfoQuery,
  useGetProcessPipelineByIdQuery,
  useGetDagByIdQuery,
  useUpdateProcessPipelineByIdMutation,
  useToggleProcessStatusMutation,
  useGetProcessHistoryByIdQuery,
  useGetProcessHistoryTasksbyIdQuery,
  useRunProcessByIdMutation,
  useCancelProcessRunMutation,
  useGetTaskLogQuery,
} = processApi;
