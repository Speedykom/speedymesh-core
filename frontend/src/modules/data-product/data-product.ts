import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  CreateTokenRequest,
  DataProduct,
  DataProductAccessRequest,
  DataProductCreateUpdateRequest,
  DataProductToken,
  DataProductVersion,
  GenerateDownloadLinkResponse,
  Tag,
  TagCreateRequest,
  ValidationResult,
} from './interface';

export const dataProductApi: any = createApi({
  reducerPath: 'dataProductApi',
  baseQuery,
  tagTypes: ['DataProduct', 'Tag', 'ValidationResult', 'ValidationHistory'],
  endpoints: (builder) => ({
    listDataProducts: builder.query<
      DataProduct[],
      { page?: number; filter?: string; tab?: string; tags?: string }
    >({
      query: ({ page = 1, filter = 'All', tab = '1', tags = '' }) => ({
        url: '/dataproduct',
        params: { page, filter, tab, tags },
      }),
      providesTags: [{ type: 'DataProduct', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'DataProduct', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'DataProduct', id: 'LIST' }],
    }),
    deleteDataProduct: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'DataProduct', id: 'LIST' }],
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
      {
        id: string;
        selected_team?: string;
        selected_team_name?: string;
        access_scope: string;
        purpose: string;
      }
    >({
      query: ({
        id,
        selected_team,
        selected_team_name,
        access_scope,
        purpose,
      }) => ({
        url: `/access_requests/`,
        method: 'POST',
        body: {
          dataproduct_id: id,
          ...(selected_team && { selected_team }),
          ...(selected_team_name && { selected_team_name }),
          access_scope,
          purpose,
        },
      }),
      invalidatesTags: ['DataProduct'],
    }),
    updateAccessRequest: builder.mutation<
      void,
      {
        request_id: string;
        request_decision: string;
        user_language?: string;
      }
    >({
      query: ({ request_id, request_decision, user_language = 'EN' }) => ({
        url: `/access_requests/`,
        method: 'PATCH',
        body: {
          request_id,
          request_decision,
          user_language,
        },
      }),
      invalidatesTags: ['DataProduct'],
    }),
    getAccessHistory: builder.query({
      query: (id) => `access-requests/${id}/history`,
    }),
    revokeAccess: builder.mutation({
      query: ({ dpId, requestId }) => ({
        url: `access-requests/${dpId}/${requestId}/revoke`,
        method: 'PATCH',
      }),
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
      query: ({ id, question, dataType, suggestion }) => ({
        url: `/ai_model/${id}/query-model/`,
        method: 'POST',
        body: { question, dataType, suggestion },
      }),
    }),
    checkDataProductName: builder.query<
      { valid: boolean; exists: boolean; message: string },
      string
    >({
      query: (name) => ({
        url: 'dataproduct/check-name/',
        params: { name },
      }),
    }),
    getLatestValidationResult: builder.query<
      ValidationResult,
      { dataProductId: string }
    >({
      query: ({ dataProductId }) => ({
        url: `/dataproduct/${dataProductId}/validation-results/`,
      }),
      transformResponse: (response: ValidationResult[]) => response[0] || null,
      providesTags: (result, error, { dataProductId }) => [
        { type: 'ValidationResult', id: dataProductId },
      ],
    }),
    getValidationHistory: builder.query<
      ValidationResult[],
      { dataProductId: string; limit: number }
    >({
      query: ({ dataProductId, limit }) => ({
        url: `dataproduct/${dataProductId}/validation-results/`,
        params: { history: true, limit },
      }),
      providesTags: (result, error, { dataProductId }) => [
        { type: 'ValidationHistory', id: dataProductId },
      ],
    }),
    createDownloadToken: builder.mutation<
      DataProductToken,
      { ownerId: string; request: CreateTokenRequest }
    >({
      query: ({ ownerId, request }) => ({
        url: `/external/v1/dataproduct/${ownerId}/`,
        method: 'POST',
        params: { key: 'test123' },
        body: request,
      }),
    }),

    listDownloadTokens: builder.query<DataProductToken[], string>({
      query: (dataProductId) => ({
        url: `/external/v1/dataproduct/${dataProductId}/`,
      }),
    }),

    generateDownloadLink: builder.query<
      GenerateDownloadLinkResponse,
      { tokenId: string }
    >({
      query: ({ tokenId }) => ({
        url: `/external/v1/dataproduct/generate-link/${tokenId}/`,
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
  useUpdateAccessRequestMutation,
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
  useListObjectVersionsQuery,
  useGetTagsQuery,
  useCreateTagMutation,
  useAnalyzeDataProductMutation,
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
  useGetDataProductRequestsQuery,
  useGetDataProductUsersQuery,
  useCheckDataProductNameQuery,
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
  useCreateDownloadTokenMutation,
  useListDownloadTokensQuery,
  useGenerateDownloadLinkQuery,
} = dataProductApi;
