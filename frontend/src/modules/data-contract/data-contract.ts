import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  DataContract,
  SchemaImportProposal,
  TransformedDataContract,
} from './interface';

interface ListDataContractsParams {
  searchName: string;
  active?: boolean;
  // Only the caller's own data contracts, for pickers: attaching another's is refused
  owned?: boolean;
}

// Create the API slice for DataContract
export const dataContractApi = createApi({
  reducerPath: 'dataContractApi',
  baseQuery,
  tagTypes: ['DataContract'],
  endpoints: (builder) => ({
    listDataContracts: builder.query<DataContract[], ListDataContractsParams>({
      query: ({ searchName, active, owned }) =>
        `/datacontract/?search_name=${searchName}&active=${active}${owned ? '&owned=true' : ''}`,
      providesTags: ['DataContract'],
    }),
    // Fetch a single data contract by ID
    getDataContract: builder.query<DataContract, string>({
      query: (id) => `/datacontract/${id}/`,
      providesTags: (result, error, id) => [{ type: 'DataContract', id }],
    }),

    // Create a new data contract
    createDataContract: builder.mutation<
      DataContract,
      Partial<TransformedDataContract>
    >({
      query: (body) => ({
        url: '/datacontract/',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DataContract'],
    }),

    // Check if a data contract name already exists
    checkDataContractName: builder.query<
      { valid: boolean; exists: boolean },
      string
    >({
      query: (name) => ({
        url: `/datacontract/check-name/`,
        params: { name },
      }),
    }),

    // Update an existing data contract
    updateDataContract: builder.mutation<
      DataContract,
      { id: string; body: Partial<TransformedDataContract> }
    >({
      query: ({ id, body }) => ({
        url: `/datacontract/${id}/`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'DataContract', id },
        'DataContract',
      ],
    }),

    // Delete a data contract by ID
    deleteDataContract: builder.mutation<{ status: string }, string>({
      query: (id) => ({
        url: `/datacontract/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['DataContract'],
    }),

    // List versions of a specific data contract
    listDataContractVersions: builder.query<any, string>({
      query: (objectName) => `/datacontract/${objectName}/versions/`,
    }),

    // Fetch YAML content of a specific version
    getDataContractYAMLVersion: builder.query<
      any,
      { id: string; versionId: string; objectName: string }
    >({
      query: ({ id, versionId, objectName }) =>
        `/datacontract/${id}/${objectName}/versions/${versionId}/`,
    }),
    rollbackDataContract: builder.mutation<
      { status: string },
      { id: string; versionId: string | null }
    >({
      query: ({ id, versionId }) => ({
        url: `/datacontract/${id}/rollback/`,
        method: 'POST',
        body: { version_id: versionId },
      }),
      invalidatesTags: ['DataContract'],
    }),

    // Preview a schema import: multipart UploadZone -> proposal.
    // Mirrors uploadExternalFiles at modules/pipeline/pipeline.ts, so 413 and
    // 503 responses keep the shared getUploadErrorMessage copy (FILE_TOO_LARGE
    // / VIRUS_SCAN_UNAVAILABLE).
    importSchemaFile: builder.mutation<SchemaImportProposal, FormData>({
      query: (formData) => ({
        url: '/datacontract/import-file/',
        method: 'POST',
        body: formData,
      }),
    }),
  }),
});

export const {
  useListDataContractsQuery,
  useGetDataContractQuery,
  useCreateDataContractMutation,
  useCheckDataContractNameQuery,
  useUpdateDataContractMutation,
  useDeleteDataContractMutation,
  useListDataContractVersionsQuery,
  useGetDataContractYAMLVersionQuery,
  useRollbackDataContractMutation,
  useImportSchemaFileMutation,
} = dataContractApi;
