import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { DataContract } from './interface';
import { DataContracts } from './interface';

interface ListDataContractsParams {
  searchName: string;
  team: string;
  page: string;
}

// Create the API slice for DataContract
export const dataContractApi = createApi({
  reducerPath: 'dataContractApi',
  baseQuery,
  tagTypes: ['DataContract'],
  endpoints: (builder) => ({
    listDataContracts: builder.query<DataContracts[], ListDataContractsParams>({
      query: ({ searchName, page, team }) =>
        `/datacontract/?page=${page}&search_name=${searchName}&team=${team}`,
      providesTags: ['DataContract'],
    }),

    // Fetch a single data contract by ID
    getDataContract: builder.query<DataContract, string>({
      query: (id) => `/datacontract/${id}/`,
    }),

    // Create a new data contract
    createDataContract: builder.mutation<DataContract, Partial<DataContract>>({
      query: (body) => ({
        url: '/datacontract/',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DataContract'],
    }),

    // Update an existing data contract
    updateDataContract: builder.mutation<
      DataContract,
      { id: string; body: Partial<DataContract> }
    >({
      query: ({ id, body }) => ({
        url: `/datacontract/${id}/`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['DataContract'],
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
  }),
});

export const {
  useListDataContractsQuery,
  useGetDataContractQuery,
  useCreateDataContractMutation,
  useUpdateDataContractMutation,
  useDeleteDataContractMutation,
  useListDataContractVersionsQuery,
} = dataContractApi;
