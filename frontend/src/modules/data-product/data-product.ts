import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
  DataProductCreateUpdateRequest,
  DataProductVersion,
} from './interface';

export const dataProductApi = createApi({
  reducerPath: 'dataProductApi',
  baseQuery,
  tagTypes: ['DataProduct'],
  endpoints: (builder) => ({
    listDataProducts: builder.query<DataProduct[], void>({
      query: () => '/data-products/',
      providesTags: ['DataProduct'],
    }),
    getDataProduct: builder.query<DataProduct, string>({
      query: (id) => `/data-products/${id}/`,
      providesTags: ['DataProduct'],
    }),
    createDataProduct: builder.mutation<void, DataProductCreateUpdateRequest>({
      query: (dataProduct) => ({
        url: '/data-products/',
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
        url: `/data-products/${id}/`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: ['DataProduct'],
    }),
    deleteDataProduct: builder.mutation<void, string>({
      query: (id) => ({
        url: `/data-products/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['DataProduct'],
    }),
    listObjectVersions: builder.query<
      { status: string; versions: DataProductVersion[] },
      string
    >({
      query: (id) => `/data-products/${id}/versions/`,
      providesTags: ['DataProduct'],
    }),
    uploadObjectVersion: builder.mutation<void, { id: string; file: File }>({
      query: ({ id, file }) => ({
        url: `/data-products/${id}/upload/`,
        method: 'POST',
        body: file,
        formData: true,
      }),
      invalidatesTags: ['DataProduct'],
    }),
    deleteObjectVersion: builder.mutation<
      void,
      { id: string; versionId: string }
    >({
      query: ({ id, versionId }) => ({
        url: `/data-products/${id}/delete-version/`,
        method: 'DELETE',
        params: { version_id: versionId },
      }),
      invalidatesTags: ['DataProduct'],
    }),
  }),
});

export const {
  useListDataProductsQuery,
  useGetDataProductQuery,
  useCreateDataProductMutation,
  useUpdateDataProductMutation,
  useDeleteDataProductMutation,
  useListObjectVersionsQuery,
  useUploadObjectVersionMutation,
  useDeleteObjectVersionMutation,
} = dataProductApi;
