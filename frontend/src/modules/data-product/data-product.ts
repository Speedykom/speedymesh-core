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
      query: () => '/dataproduct/',
      providesTags: ['DataProduct'],
    }),
    getDataProduct: builder.query<DataProduct, string>({
      query: (id) => `/dataproduct/${id}/`,
      providesTags: ['DataProduct'],
    }),
    createDataProduct: builder.mutation<void, DataProductCreateUpdateRequest>({
      query: (dataProduct) => ({
        url: '/dataproduct/',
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
    uploadObjectVersion: builder.mutation<void, { id: string; file: File }>({
      query: ({ id, file }) => ({
        url: `/dataproduct/${id}/upload/`,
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
        url: `/dataproduct/${id}/delete-version/`,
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
