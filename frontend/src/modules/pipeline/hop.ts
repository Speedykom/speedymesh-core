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
    HopInstancesCheckout: builder.query<any, void>({
      query: () => '/hop/checkout/',
    }),
  }),
});

export const { useGetHopAvailabilityQuery, useHopInstancesCheckoutQuery } =
  hopApi;
