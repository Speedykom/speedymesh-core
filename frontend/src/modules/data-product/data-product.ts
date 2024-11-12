import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
  DataProductCreateUpdateRequest,
  DataProductVersion,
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
    requestAccess: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/request-access/`,
        method: 'PUT',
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
    analyzeDataProduct: builder.mutation<any, any>({
      query: ({ id, question }) => ({
        url: `/pipeline/query-model/`,
        method: 'POST',
        body: { id, question },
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
  useAnalyzeDataProductMutation,
} = dataProductApi;
