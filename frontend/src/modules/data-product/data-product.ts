import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
  DataProductAccessRequest,
  DataProductCreateUpdateRequest,
  //DataProductVersion,
} from './interface';

export const dataProductApi: any = createApi({
  reducerPath: 'dataProductApi',
  baseQuery,
  tagTypes: ['DataProduct'],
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
  useAnalyzeDataProductMutation,
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
  useGetDataProductRequestsQuery,
  useGetDataProductUsersQuery,
} = dataProductApi;
