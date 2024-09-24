import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';

interface DataContract {
  id: string;
  name: string;
  owner_name: string;
  description: string;
  status: string;
  consumers: string[];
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
