import { createApi } from '@reduxjs/toolkit/query/react';
import type {
  DataProductPreviewResponse,
  DataProductLineageResponse,
} from './interface';
import { baseQuery } from '@/common/redux/api';
import type {
  CreateTokenRequest,
  DataProduct,
  DataProductCatalogResponse,
  DataProductAccessRequest,
  DataProductCreateUpdateRequest,
  DataProductToken,
  DataProductVersion,
  DataProductVersionsResponse,
  DataProductYamlVersionResponse,
  GenerateDownloadLinkResponse,
  Tag,
  Domain,
  TagCreateRequest,
  ValidationResult,
  ValidationRunState,
  ValidationTrend,
  ValidationTrendDays,
  CreateExposureRequest,
  DataProductExposure,
  ExposureDetails,
  DataProductExposureEnhanced,
  DataProductPermission,
} from './interface';

export interface GISProductMap {
  map_id: string;
  title: string;
  viewer_is_owner: boolean;
}

export interface GISEmbedToken {
  ticket: string;
  expires_in: number;
}

export const dataProductApi: any = createApi({
  reducerPath: 'dataProductApi',
  baseQuery,
  tagTypes: [
    'DataProduct',
    'AccessRequest',
    'Tag',
    'ValidationResult',
    'ValidationHistory',
    'ValidationRun',
    'Exposure',
    'Domain',
    'Permissions',
  ],
  endpoints: (builder) => ({
    listDataProducts: builder.query<
      DataProduct[],
      {
        page?: number;
        filter?: string;
        tab?: string;
        tags?: string;
        search?: string;
      }
    >({
      query: ({
        page = 1,
        filter = 'All',
        tab = '1',
        tags = '',
        search = '',
      }) => ({
        url: '/dataproduct',
        params: { page, filter, tab, tags, search },
      }),
      providesTags: [{ type: 'DataProduct', id: 'LIST' }],
    }),
    listDataProductsCatalog: builder.query<
      DataProductCatalogResponse,
      {
        page?: number;
        search?: string;
        tags?: string;
        domain?: string;
        recommended?: boolean;
        /** Only the products whose latest validation passed every check. */
        compliant?: boolean;
      }
    >({
      query: ({
        page = 1,
        search = '',
        tags = '',
        domain = '',
        recommended = false,
        compliant = false,
      }) => ({
        url: '/dataproduct/catalog/',
        params: {
          page,
          search,
          tags,
          ...(domain ? { domain } : {}),
          ...(recommended ? { recommended: true } : {}),
          ...(compliant ? { compliant: true } : {}),
        },
      }),
      providesTags: [{ type: 'DataProduct', id: 'CATALOG' }],
    }),
    getDataProduct: builder.query<DataProduct, string>({
      query: (id) => `/dataproduct/${id}/`,
      providesTags: ['DataProduct'],
    }),
    getGISProductMaps: builder.query<{ maps: GISProductMap[] }, string>({
      query: (id) => `/gis/products/${id}/maps`,
    }),
    createGISEmbedToken: builder.mutation<GISEmbedToken, string>({
      query: (mapId) => ({
        url: `/gis/maps/${mapId}/embed-token`,
        method: 'POST',
      }),
    }),
    getDataProductPreview: builder.query<
      DataProductPreviewResponse,
      {
        id: string;
        page?: number;
        pageSize?: number;
        search?: string;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
      }
    >({
      query: ({
        id,
        page = 1,
        pageSize = 10,
        search = '',
        sortBy = '',
        sortDir = 'asc',
      }) => ({
        url: `/dataproduct/${id}/preview/`,
        params: {
          page,
          page_size: pageSize,
          ...(search ? { search } : {}),
          ...(sortBy ? { sort_by: sortBy, sort_dir: sortDir } : {}),
        },
      }),
      providesTags: ['DataProduct'],
    }),
    getDataProductLineage: builder.query<DataProductLineageResponse, string>({
      query: (id) => `/lineage/dataproduct/${id}/`,
      providesTags: (result, error, id) => [{ type: 'DataProduct', id }],
    }),
    getDataProductLineageByName: builder.query<
      DataProductLineageResponse,
      string
    >({
      query: (name) =>
        `/lineage/dataproduct/by-name/${encodeURIComponent(name)}/`,
    }),
    createDataProduct: builder.mutation<void, DataProductCreateUpdateRequest>({
      query: (dataProduct) => ({
        url: '/dataproduct',
        method: 'POST',
        body: dataProduct,
      }),
      invalidatesTags: [{ type: 'DataProduct', id: 'LIST' }, 'Permissions'],
    }),
    createLightweightDataProduct: builder.mutation<
      {
        status: string;
        data_product: DataProduct;
        warning?: string;
        superset_url?: string;
      },
      DataProductCreateUpdateRequest
    >({
      query: (dataProduct) => ({
        url: '/dataproduct/create-lightweight/',
        method: 'POST',
        body: dataProduct,
      }),
      invalidatesTags: [{ type: 'DataProduct', id: 'LIST' }, 'Permissions'],
    }),
    checkDagStatus: builder.mutation<
      {
        status: 'pending' | 'success' | 'error';
        message?: string;
        superset_redirect_url?: string;
      },
      { id: string }
    >({
      query: ({ id }) => ({
        url: `/dataproduct/${id}/check-dag-status/`,
        method: 'POST',
      }),
    }),
    batchDagStatus: builder.mutation<
      { statuses: Record<string, string> },
      { names: string[] }
    >({
      query: ({ names }) => ({
        url: `/dataproduct/batch-dag-status/`,
        method: 'POST',
        body: { names },
      }),
    }),
    updateDataProduct: builder.mutation<
      void,
      // The backend applies this with DRF's partial=True, so callers that
      // only need to change one field (e.g. add-merged.tsx's pipeline
      // reconciliation) can send just that field instead of the whole
      // record — Partial reflects what the endpoint actually accepts.
      { id: string; data: Partial<DataProductCreateUpdateRequest> }
    >({
      query: ({ id, data }) => ({
        url: `/dataproduct/${id}/`,
        method: 'PUT',
        body: data,
      }),
      // The whole DataProduct group, not just the list: the product's own page
      // (and its preview, versions and lineage) provide the bare tag, which an
      // id-only invalidation never matches, so they kept showing the old record.
      invalidatesTags: ['DataProduct'],
    }),
    deleteDataProduct: builder.mutation<void, string>({
      query: (id) => ({
        url: `/dataproduct/${id}/`,
        method: 'DELETE',
      }),
      // The whole group, like the update: the catalog provides the bare tag, so
      // an id-only invalidation left a deleted product listed until a reload.
      invalidatesTags: ['DataProduct'],
    }),
    listObjectVersions: builder.query<
      { status: string; versions: DataProductVersion[] },
      string
    >({
      query: (id) => `/dataproduct/${id}/versions/`,
      providesTags: ['DataProduct'],
    }),
    listDomains: builder.query<Domain[], void>({
      query: () => ({
        url: '/domains/list/',
        method: 'GET',
      }),
      providesTags: ['Domain'],
    }),
    getDataProductsPermissions: builder.query<DataProductPermission[], void>({
      query: () => '/dataproduct/permissions/',
      providesTags: ['Permissions'],
    }),
    getDataProductPermissionsById: builder.query<DataProductPermission, string>(
      {
        query: (id) => `/dataproduct/permissions/${id}/`,
        providesTags: (result, error, id) => [{ type: 'DataProduct', id }],
      }
    ),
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
      query: (id) => `/access-requests/${id}/history`,
    }),
    revokeAccess: builder.mutation({
      query: ({ dpId, requestId }) => ({
        url: `/access-requests/${dpId}/${requestId}/revoke`,
        method: 'PATCH',
        body: {
          user_language:
            localStorage.getItem('language')?.toUpperCase() || 'EN',
        },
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
    getTags: builder.query<{ tags: Tag[] }, void>({
      query: () => '/tags/',
      providesTags: ['Tag'],
    }),
    listDataProductYAMLVersions: builder.query<
      DataProductVersionsResponse,
      { id: string; objectName: string }
    >({
      query: ({ id, objectName }) =>
        `/dataproduct/${id}/${encodeURIComponent(objectName)}/versions/`,
    }),
    getDataProductYAMLVersion: builder.query<
      DataProductYamlVersionResponse,
      { id: string; objectName: string; versionId: string }
    >({
      query: ({ id, objectName, versionId }) =>
        `/dataproduct/${id}/${encodeURIComponent(objectName)}/versions/${versionId}/`,
    }),
    getDataProductUsers: builder.query({
      query: ({ dp_id }) => `/dataproduct/${dp_id}/users-access/`,
      providesTags: (result, error, { dp_id }) => [
        { type: 'DataProduct', id: dp_id },
      ],
    }),
    getDataProductRequests: builder.query<
      DataProductAccessRequest,
      { dp_id: string }
    >({
      query: ({ dp_id }) => `/access_requests_dp/?dp_id=${dp_id}`,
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
    // Run the validation again (SPEED-1865): whether the caller may, and
    // whether a run is in progress; then starting one in the background.
    getValidationRunState: builder.query<
      ValidationRunState,
      { dataProductId: string }
    >({
      query: ({ dataProductId }) => ({
        url: `dataproduct/${dataProductId}/validation-runs/`,
      }),
      providesTags: (result, error, { dataProductId }) => [
        { type: 'ValidationRun', id: dataProductId },
      ],
    }),
    startValidationRun: builder.mutation<
      { status: 'started' },
      { dataProductId: string }
    >({
      query: ({ dataProductId }) => ({
        url: `dataproduct/${dataProductId}/validation-runs/`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, { dataProductId }) => [
        { type: 'ValidationRun', id: dataProductId },
      ],
    }),
    // The health chart: one point per run in the period, refreshed with the
    // history when a new run arrives (SPEED-1870).
    getValidationTrend: builder.query<
      ValidationTrend,
      { dataProductId: string; days: ValidationTrendDays }
    >({
      query: ({ dataProductId, days }) => ({
        url: `dataproduct/${dataProductId}/validation-trend/`,
        params: { days },
      }),
      providesTags: (result, error, { dataProductId }) => [
        { type: 'ValidationHistory', id: dataProductId },
      ],
    }),
    getDataProductHasData: builder.query<
      { has_data: boolean; size?: number; last_modified?: string },
      { dataProductId: string }
    >({
      query: ({ dataProductId }) => `/dataproduct/${dataProductId}/has-data/`,
      providesTags: (result, error, { dataProductId }) => [
        { type: 'DataProduct', id: dataProductId },
      ],
      keepUnusedDataFor: 0,
    }),
    getDataProductExposures: builder.query<
      DataProductExposureEnhanced[],
      string
    >({
      query: (dataProductId) => ({
        url: `/external/v1/dataproduct/${dataProductId}/expose`,
      }),
      providesTags: (result, error, dataProductId) => [
        { type: 'Exposure', id: dataProductId },
      ],
    }),
    createExposure: builder.mutation<
      DataProductExposure,
      { dataProductId: string; request: CreateExposureRequest }
    >({
      query: ({ dataProductId, request }) => ({
        url: `/external/v1/dataproduct/${dataProductId}/expose`,
        method: 'POST',
        body: request,
      }),
      invalidatesTags: (result, error, { dataProductId }) => [
        { type: 'Exposure', id: dataProductId },
      ],
    }),
    getExposureDetails: builder.query<ExposureDetails, string>({
      query: (token) => ({
        url: `/external/v1/exposed/${token}`,
      }),
    }),
    revokeExposure: builder.mutation<void, string>({
      query: (token) => ({
        url: `/external/v1/dataproduct/revoke/${token}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Exposure'],
    }),
    updateExposure: builder.mutation<
      DataProductExposure,
      { token: string; request: Partial<CreateExposureRequest> }
    >({
      query: ({ token, request }) => ({
        url: `/external/v1/exposed/${token}`,
        method: 'PUT',
        body: request,
      }),
      invalidatesTags: ['Exposure'],
    }),
    getExposureAnalytics: builder.query<
      {
        total_exposures: number;
        active_exposures: number;
        expired_exposures: number;
        total_downloads: number;
        recent_activity: Array<{
          exposure_id: string;
          exposure_name: string;
          downloads: number;
          last_accessed: string;
        }>;
      },
      string
    >({
      query: (dataProductId) => ({
        url: `/external/v1/dataproduct/${dataProductId}/expose/analytics`,
      }),
      providesTags: (result, error, dataProductId) => [
        { type: 'Exposure', id: `${dataProductId}-analytics` },
      ],
    }),
    createDownloadToken: builder.mutation<
      DataProductToken,
      { ownerId: string; request: CreateTokenRequest }
    >({
      query: ({ ownerId, request }) => ({
        url: `/external/v1/dataproduct/${ownerId}/`,
        method: 'POST',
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
    bulkCreateExposures: builder.mutation<
      DataProductExposure[],
      {
        dataProductId: string;
        requests: CreateExposureRequest[];
      }
    >({
      query: ({ dataProductId, requests }) => ({
        url: `/external/v1/dataproduct/${dataProductId}/expose/bulk`,
        method: 'POST',
        body: { exposures: requests },
      }),
      invalidatesTags: (result, error, { dataProductId }) => [
        { type: 'Exposure', id: dataProductId },
      ],
    }),
    bulkRevokeExposures: builder.mutation<void, { tokens: string[] }>({
      query: ({ tokens }) => ({
        url: `/external/v1/exposed/bulk-revoke`,
        method: 'POST',
        body: { tokens },
      }),
      invalidatesTags: ['Exposure'],
    }),
    getExposureTemplates: builder.query<
      Array<{
        id: string;
        name: string;
        duration: string;
        description: string;
        is_default: boolean;
      }>,
      void
    >({
      query: () => ({
        url: '/external/v1/exposure-templates',
      }),
    }),
    createExposureFromTemplate: builder.mutation<
      DataProductExposure,
      {
        dataProductId: string;
        templateId: string;
        exposureName: string;
        customDuration?: string;
      }
    >({
      query: ({ dataProductId, templateId, exposureName, customDuration }) => ({
        url: `/external/v1/dataproduct/${dataProductId}/expose/from-template`,
        method: 'POST',
        body: {
          template_id: templateId,
          exposure_name: exposureName,
          ...(customDuration && { duration: customDuration }),
        },
      }),
      invalidatesTags: (result, error, { dataProductId }) => [
        { type: 'Exposure', id: dataProductId },
      ],
    }),
    downloadDataProductPreview: builder.query<
      Blob,
      {
        id: string;
        search?: string;
        sortBy?: string;
        sortDir?: 'asc' | 'desc';
      }
    >({
      query: ({ id, search = '', sortBy = '', sortDir = 'asc' }) => ({
        url: `/dataproduct/${id}/preview/download/`,
        params: {
          ...(search ? { search } : {}),
          ...(sortBy ? { sort_by: sortBy, sort_dir: sortDir } : {}),
        },
        responseHandler: (response: Response) => response.blob(),
      }),
    }),
  }),
});

export const {
  useListDataProductsQuery,
  useListDataProductsCatalogQuery,
  useGetDataProductQuery,
  useGetGISProductMapsQuery,
  useCreateGISEmbedTokenMutation,
  useGetDataProductPreviewQuery,
  useGetDataProductLineageQuery,
  useGetDataProductLineageByNameQuery,
  useCreateDataProductMutation,
  useCreateLightweightDataProductMutation,
  useUpdateDataProductMutation,
  useDeleteDataProductMutation,
  useGetDataProductsPermissionsQuery,
  useGetDataProductPermissionsByIdQuery,
  useRequestAccessMutation,
  useUpdateAccessRequestMutation,
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
  useListObjectVersionsQuery,
  useGetTagsQuery,
  useCreateTagMutation,
  useListDataProductYAMLVersionsQuery,
  useGetDataProductYAMLVersionQuery,
  useGetDataProductRequestsQuery,
  useGetDataProductUsersQuery,
  useCheckDataProductNameQuery,
  useListDomainsQuery,
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
  useGetValidationRunStateQuery,
  useStartValidationRunMutation,
  useGetValidationTrendQuery,
  useGetDataProductHasDataQuery,
  useGetDataProductExposuresQuery,
  useCreateExposureMutation,
  useGetExposureDetailsQuery,
  useRevokeExposureMutation,
  useUpdateExposureMutation,
  useGetExposureAnalyticsQuery,
  useBulkCreateExposuresMutation,
  useBulkRevokeExposuresMutation,
  useGetExposureTemplatesQuery,
  useCreateExposureFromTemplateMutation,
  useLazyDownloadDataProductPreviewQuery,
  useCreateDownloadTokenMutation,
  useListDownloadTokensQuery,
  useGenerateDownloadLinkQuery,
  useCheckDagStatusMutation,
  useBatchDagStatusMutation,
} = dataProductApi;
