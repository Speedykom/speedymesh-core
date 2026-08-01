// Need to use the React-specific entry point to import createApi
import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';
import type {
  PaginatedResponse,
  PaginationParams,
  PipelineData,
  PipelineDeleteRequest,
  TemplateList,
} from './interface';
import { processApi } from '../process/process';
import { logger } from '@/common/utils/logger';
export type MergeProductPayload = {
  name: string;
  schema: Record<string, string>; // { fieldName: hopTypeString }
};

export const pipelineApi = createApi({
  reducerPath: 'pipelineApi',
  baseQuery,
  tagTypes: ['pipelines', 'pipeline'],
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
      { status: string; message?: string },
      { name: string; created: string; description: string }
    >({
      query: ({ name, created, description }) => ({
        url: `/pipeline/${name}`,
        method: 'PUT',
        body: { name, created, description },
      }),
      invalidatesTags: (result, error, { name }) => [
        'pipelines',
        { type: 'pipeline', id: name },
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
          // eslint-disable-next-line no-console
          logger.error(error);
        }
      },
    }),
    getRessources: builder.query<
      any,
      { resource: string; base_url: string; username: string; password: string }
    >({
      query: ({ resource, base_url, username, password }) => ({
        url: `/pipeline/dhis2/${resource}`,
        params: { base_url, username, password },
      }),
    }),
    // COHIS Integration APIs
    listCohisDatasets: builder.query<
      string[],
      { token: string; base_url?: string }
    >({
      query: ({ token, base_url }) => ({
        url: `/shared-datasets/`,
        params: { token, ...(base_url && { base_url }) },
      }),
    }),
    downloadCohisDataset: builder.query<
      Blob,
      { token: string; fileName: string; base_url?: string }
    >({
      query: ({ token, fileName, base_url }) => ({
        url: `/shared-datasets/download/${fileName}/`,
        params: { token, ...(base_url && { base_url }) },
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
  useUploadTemplateMutation,
  useDeletePipelineMutation,
  useGetRessourcesQuery,
  useLazyGetRessourcesQuery,
  useListCohisDatasetsQuery,
  useLazyListCohisDatasetsQuery,
  useDownloadCohisDatasetQuery,
  useLazyDownloadCohisDatasetQuery,
  useCheckPipelineNameQuery,
} = pipelineApi;
