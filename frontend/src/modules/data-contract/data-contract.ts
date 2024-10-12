import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { DataContracts } from './interface';

export interface DataContract {
  id: string;
  name: string;
  owner_name: string;
  description: string;
  status: string;
  terms_conditions: string;
  creation_date: string;
  last_update: string;
  schema: any; // JSON field
  version: string;
  service_level_objectives: any; // JSON field
  quality_attributes: any; // JSON field
  consumers: any[]; // JSON field, assuming array of strings or object
  data_product?: {
    id: string;
    name: string;
    description: string;
  }; // Optional related DataProduct details
}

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
  }),
});

export const {
  useListDataContractsQuery,
  useGetDataContractQuery,
  useCreateDataContractMutation,
  useUpdateDataContractMutation,
  useDeleteDataContractMutation,
} = dataContractApi;
