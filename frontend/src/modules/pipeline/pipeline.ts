// Need to use the React-specific entry point to import createApi
import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';
import {
  PaginatedResponse,
  PaginationParams,
  PipelineData,
  PipelineDeleteRequest,
  TemplateList,
} from './interface';
import { processApi } from '../process/process';

export const pipelineApi = createApi({
  reducerPath: 'pipelineApi',
  baseQuery,
  tagTypes: ['pipelines'],
  endpoints: (builder) => ({
    getAllPipelines: builder.query<
      PaginatedResponse<PipelineData>,
      PaginationParams
    >({
      query: (params) => ({
        url: `pipeline/list/${params.search || ''}`,
        method: 'GET',
        params: {
          page: params.page,
          page_size: params.pageSize,
          filter_field: params.filter_field,
          filter_value: params.filter_value,
        },
        providesTags: ['pipelines'],
      }),
    }),
    getPipeline: builder.query<PipelineData, string>({
      query: (name) => `/pipeline/${name}`,
    }),
    downloadPipeline: builder.query<any, string>({
      query: (name) => `/pipeline/download/${name}`,
    }),
    templates: builder.query<TemplateList, string>({
      query: (query) => `/hop/${query}`,
    }),
    createPipeline: builder.mutation<any, string>({
      query: (body) => ({
        url: '/pipeline/',
        method: 'POST',
        body,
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
      invalidatesTags: ['pipelines'],
    }),
    mergePipeline: builder.mutation<
      any,
      {
        name: string;
        harmonizedSchema: any;
        transforms: any;
        dataProducts: any;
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
      invalidatesTags: ['pipelines'],
      onQueryStarted: async (_, { dispatch, queryFulfilled }) => {
        await queryFulfilled;
        dispatch(processApi.util.invalidateTags(['process']));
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
  useUploadTemplateMutation,
  useDeletePipelineMutation,
  useGetRessourcesQuery,
  useLazyGetRessourcesQuery,
  useListCohisDatasetsQuery,
  useLazyListCohisDatasetsQuery,
  useDownloadCohisDatasetQuery,
  useLazyDownloadCohisDatasetQuery,
} = pipelineApi;
