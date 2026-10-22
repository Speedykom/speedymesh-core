// Need to use the React-specific entry point to import createApi
import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';
import type {
  PaginatedResponse,
  PaginationParams,
  PipelineData,
  PipelineChecks,
  PipelineDeleteRequest,
  TemplateList,
  TestRunState,
} from './interface';
import { processApi } from '../process/process';
import { errorMetadata, logger } from '@/common/utils/logger';
export type MergeProductPayload = {
  name: string;
};

export const pipelineApi = createApi({
  reducerPath: 'pipelineApi',
  baseQuery,
  tagTypes: ['pipelines', 'pipeline', 'pipelineChecks'],
  endpoints: (builder) => ({
    getAllPipelines: builder.query<
      PaginatedResponse<PipelineData>,
      PaginationParams
    >({
      query: (params) => ({
        url: `pipeline/`,
        method: 'GET',
        params: {
          page: params.page,
          page_size: params.pageSize,
          search: params.search || undefined,
          filter_field: params.filter_field,
          filter_value: params.filter_value,
        },
      }),
      providesTags: (result) => [
        'pipelines',
        ...(result?.data?.map(({ name }) => ({
          type: 'pipeline' as const,
          id: name,
        })) ?? []),
      ],
    }),
    getPipeline: builder.query<PipelineData, string>({
      query: (name) => `/pipeline/${name}`,
      providesTags: (result, error, name) => [{ type: 'pipeline', id: name }],
    }),
    checkPipelineName: builder.query<
      { valid: boolean; exists: boolean },
      string
    >({
      query: (name) => ({
        url: `/pipeline/check-name/`,
        params: { name },
      }),
    }),
    downloadPipeline: builder.query<any, string>({
      query: (name) => `/pipeline/download/${name}`,
    }),
    templates: builder.query<TemplateList, string>({
      query: (query) => `/hop/${query}`,
    }),
    startTestRun: builder.mutation<
      { id: string; status: TestRunState['status'] },
      Record<string, unknown>
    >({
      query: (body) => ({ url: '/pipeline/test-run/', method: 'POST', body }),
    }),
    getTestRun: builder.query<TestRunState, string>({
      query: (id) => `/pipeline/test-run/${id}/`,
    }),
    getPipelineChecks: builder.query<PipelineChecks, string>({
      query: (name) => `/pipeline/${name}/checks/`,
      providesTags: (result, error, name) => [
        { type: 'pipelineChecks', id: name },
      ],
    }),
    startSavedTestRun: builder.mutation<
      { id: string; status: TestRunState['status'] },
      string
    >({
      query: (name) => ({ url: `/pipeline/${name}/test-run/`, method: 'POST' }),
    }),
    createPipeline: builder.mutation<any, string | Record<string, any>>({
      query: (body) => ({
        url: '/pipeline/',
        method: 'POST',
        body: typeof body === 'string' ? body : JSON.stringify(body),
        headers: {
          'Content-Type': 'application/json',
        },
      }),
      invalidatesTags: ['pipelines'],
    }),
    uploadPipeline: builder.mutation<any, FormData>({
      query: (formData) => ({
        url: '/pipeline/upload/',
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['pipelines'],
    }),
    uploadExternalFiles: builder.mutation<any, FormData>({
      query: (formData) => ({
        url: '/pipeline/upload-external-files/',
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['pipelines'],
    }),
    updatePipeline: builder.mutation<
      {
        status: string;
        message?: string;
        check_status?: 'success' | 'failed' | 'pending';
        check_text?: string;
      },
      { name: string; created?: string; description?: string }
    >({
      query: ({ name, created, description }) => ({
        url: `/pipeline/${name}`,
        method: 'PUT',
        body: { name, created, description },
      }),
      invalidatesTags: (result, error, { name }) => [
        'pipelines',
        { type: 'pipeline', id: name },
        { type: 'pipelineChecks', id: name },
      ],
    }),
    mergePipeline: builder.mutation<
      any,
      {
        name: string;
        dataProducts: MergeProductPayload[];
      }
    >({
      query: (body) => ({
        url: '/pipeline/merge-pipeline/',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['pipelines'],
    }),
    getAllTemplates: builder.query<TemplateList, string>({
      query: (query) => `/pipeline/template/${query}`,
    }),
    uploadTemplate: builder.mutation<
      { status: string; message?: string },
      string
    >({
      query: (name) => ({
        url: `/pipeline/template/`,
        method: 'POST',
        body: { name },
      }),
    }),
    deletePipeline: builder.mutation<
      { status: string; message?: string },
      PipelineDeleteRequest
    >({
      query: ({ name, dags }) => ({
        url: `/pipeline/delete/${name}`,
        body: { dags },
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, { name }) => [
        'pipelines',
        { type: 'pipeline', id: name },
      ],
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      onQueryStarted: async ({ name }, { dispatch, queryFulfilled }) => {
        try {
          await queryFulfilled;
          dispatch(processApi.util.invalidateTags(['process']));
        } catch (error) {
          logger.error('Pipeline deletion failed', errorMetadata(error));
        }
      },
    }),
    getRessources: builder.mutation<
      any,
      | {
          resource: string;
          base_url: string;
          username: string;
          password: string;
        }
      | { resource: string; connection_id: string }
    >({
      // A saved connection (connection module) replaces the three
      // credentials; its password stays on the server.
      query: ({ resource, ...credentials }) => ({
        url: `/pipeline/dhis2/${resource}`,
        method: 'POST',
        body: credentials,
      }),
    }),
    // COHIS Integration APIs
    listCohisDatasets: builder.query<string[], { token: string }>({
      query: ({ token }) => ({
        url: `/shared-datasets/`,
        params: { token },
      }),
    }),
    downloadCohisDataset: builder.query<
      Blob,
      { token: string; fileName: string }
    >({
      query: ({ token, fileName }) => ({
        url: `/shared-datasets/download/${fileName}/`,
        params: { token },
        responseHandler: (response) => response.blob(),
      }),
    }),
  }),
});

export const {
  useGetAllPipelinesQuery,
  useGetPipelineQuery,
  useDownloadPipelineQuery,
  useCreatePipelineMutation,
  useUploadPipelineMutation,
  useMergePipelineMutation,
  useUploadExternalFilesMutation,
  useUpdatePipelineMutation,
  useGetAllTemplatesQuery,
  useStartTestRunMutation,
  useGetTestRunQuery,
  useGetPipelineChecksQuery,
  useStartSavedTestRunMutation,
  useUploadTemplateMutation,
  useDeletePipelineMutation,
  useGetRessourcesMutation,
  useListCohisDatasetsQuery,
  useLazyListCohisDatasetsQuery,
  useDownloadCohisDatasetQuery,
  useLazyDownloadCohisDatasetQuery,
  useCheckPipelineNameQuery,
} = pipelineApi;
