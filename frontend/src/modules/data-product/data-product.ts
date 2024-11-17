import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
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
    requestAccess: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/request-access/`,
        method: 'PUT',
      }),
      invalidatesTags: ['DataProduct'],
    }),
    listDataProductYAMLVersions: builder.query<any, string>({
      query: (objectName) =>
        `/dataproduct/${encodeURIComponent(objectName)}/versions/`,
    }),
    getDataProductYAMLVersion: builder.query<
      string,
      { objectName: string; versionId: string }
    >({
      query: ({ objectName, versionId }) =>
        `/dataproduct/${encodeURIComponent(objectName)}/versions/${versionId}/`,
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
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
} = dataProductApi;
