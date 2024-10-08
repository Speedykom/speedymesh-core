import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';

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

interface DataContractList {
  contracts: DataContract[];
}

// Create the API slice for DataContract
export const dataContractApi = createApi({
  reducerPath: 'dataContractApi',
  baseQuery,
  tagTypes: ['DataContracts'],
  endpoints: (builder) => ({
    // Fetch all data contracts
    getAllDataContracts: builder.query<DataContractList, void>({
      query: () => `/datacontract/`,
      providesTags: ['DataContracts'],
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
      invalidatesTags: ['DataContracts'],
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
      invalidatesTags: ['DataContracts'],
    }),

    // Delete a data contract by ID
    deleteDataContract: builder.mutation<{ status: string }, string>({
      query: (id) => ({
        url: `/datacontract/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['DataContracts'],
    }),
  }),
});

export const {
  useGetAllDataContractsQuery,
  useGetDataContractQuery,
  useCreateDataContractMutation,
  useUpdateDataContractMutation,
  useDeleteDataContractMutation,
} = dataContractApi;
