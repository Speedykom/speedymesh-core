import { baseQuery } from '@/common/redux/api';
import { createApi } from '@reduxjs/toolkit/query/react';

export const hopApi = createApi({
  reducerPath: 'hopApi',
  baseQuery,
  tagTypes: ['hop'],
  endpoints: (builder) => ({
    getHopAvailability: builder.query<any, void>({
      query: () => '/hop/',
    }),
  }),
});

export const { useGetHopAvailabilityQuery } = hopApi;
