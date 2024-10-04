import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { DataContracts } from './interface';

interface ListDataContractsParams {
  searchName: string;
  team: string;
  page: string;
}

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
  }),
});

export const { useListDataContractsQuery } = dataContractApi;
