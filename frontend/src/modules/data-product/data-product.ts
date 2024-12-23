import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
  DataProductAccessRequest,
  DataProductCreateUpdateRequest,
  DataProductVersion,
  Tag,
  TagCreateRequest,
} from './interface';

export const dataProductApi: any = createApi({
  reducerPath: 'dataProductApi',
  baseQuery,
  tagTypes: ['DataProduct', 'Tag'],
  endpoints: (builder) => ({
    listDataProducts: builder.query<DataProduct[], void>({
      query: () => '/dataproduct',
      providesTags: ['DataProduct'],
    }),
    getDataProduct: builder.query<DataProduct, string>({
      query: (id) => `/dataproduct/${id}/`,
      providesTags: ['DataProduct'],
    }),
    createDataProduct: builder.mutation<void, DataProductCreateUpdateRequest>({
      query: (dataProduct) => ({
        url: '/dataproduct',
        method: 'POST',
        body: dataProduct,
      }),
      invalidatesTags: ['DataProduct'],
    }),
    updateDataProduct: builder.mutation<
      void,
      { id: string; data: DataProductCreateUpdateRequest }
    >({
      query: ({ id, data }) => ({
        url: `/dataproduct/${id}/`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: ['DataProduct'],
    }),
    deleteDataProduct: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['DataProduct'],
    }),
    listObjectVersions: builder.query<
      { status: string; versions: DataProductVersion[] },
      string
    >({
      query: (id) => `/dataproduct/${id}/versions/`,
      providesTags: ['DataProduct'],
    }),
    requestAccess: builder.mutation<
      void,
      { id: string; purpose: string; selected_team: string }
    >({
      query: ({ id, purpose, selected_team }) => ({
        url: `/dataproduct/${id}/request-access/`,
        method: 'PUT',
        body: { purpose, selected_team },
      }),
      invalidatesTags: ['DataProduct'],
    }),
    createTag: builder.mutation<Tag, TagCreateRequest>({
      query: (tag) => ({
        url: '/tags/',
        method: 'POST',
        body: tag,
      }),
      invalidatesTags: ['Tag'],
    }),
    getTags: builder.query<Tag[], void>({
      query: () => '/tags/',
      providesTags: ['Tag'],
    }),
    listDataProductYAMLVersions: builder.query<
      void,
      { id: string; objectName: string }
    >({
      query: ({ id, objectName }) =>
        `/dataproduct/${id}/${encodeURIComponent(objectName)}/versions/`,
    }),
    getDataProductYAMLVersion: builder.query<
      string,
      { id: string; objectName: string; versionId: string }
    >({
      query: ({ id, objectName, versionId }) =>
        `/dataproduct/${id}/${encodeURIComponent(objectName)}/versions/${versionId}/`,
    }),
    getDataProductUsers: builder.query({
      query: ({ dp_id }) => `/dataproduct/${dp_id}/users-access/`,
    }),
    getDataProductRequests: builder.query<
      DataProductAccessRequest,
      { dp_id: string }
    >({
      query: ({ dp_id }) => `/access_requests_dp/?dp_id=${dp_id}`,
    }),
    analyzeDataProduct: builder.mutation<any, any>({
      query: ({ id, question }) => ({
        url: `/dataproduct/${id}/query-model/`,
        method: 'POST',
        body: { question },
      }),
    }),
  }),
});

export const {
  useListDataProductsQuery,
  useGetDataProductQuery,
  useCreateDataProductMutation,
  useUpdateDataProductMutation,
  useDeleteDataProductMutation,
  useRequestAccessMutation,
  useListObjectVersionsQuery,
  useGetTagsQuery,
  useCreateTagMutation,
  useAnalyzeDataProductMutation,
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
  useGetDataProductRequestsQuery,
  useGetDataProductUsersQuery,
} = dataProductApi;
