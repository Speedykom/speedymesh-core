import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { DataContract } from './interface';

export const dataContractApi = createApi({
  reducerPath: 'dataContractApi',
  baseQuery,
  tagTypes: ['DataContract'],
  endpoints: (builder) => ({
    createDataContract: builder.mutation<DataContract, Partial<DataContract>>({
      query: (body) => ({
        url: '/datacontract/',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DataContract'],
    }),
  }),
});

export const { useCreateDataContractMutation } = dataContractApi;
