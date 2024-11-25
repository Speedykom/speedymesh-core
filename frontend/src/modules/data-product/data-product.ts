import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataProduct,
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
    requestAccess: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/request-access/`,
        method: 'PUT',
      }),
      invalidatesTags: ['DataProduct'],
    }),
    createTag: builder.mutation<Tag, TagCreateRequest>({
      query: (tag) => ({
        url: 'tags/create/',
        method: 'POST',
        body: tag,
      }),
      invalidatesTags: ['Tag'],
    }),
    getTags: builder.query<Tag[], void>({
      query: () => '/tags/',
      providesTags: ['Tag'],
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
} = dataProductApi;
