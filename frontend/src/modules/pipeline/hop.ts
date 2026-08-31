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
    // clears a stuck error state on the backend and starts a new attempt
    retryHopWorkspace: builder.query<any, void>({
      query: () => '/hop/?retry=1',
    }),
    migrateHopWorkspace: builder.mutation<any, { confirm_saved: boolean }>({
      query: (body) => ({
        url: '/hop/migrate/',
        method: 'POST',
        body,
      }),
    }),
    HopInstancesCheckout: builder.query<any, void>({
      query: () => '/hop/checkout/',
    }),
  }),
});

export const {
  useGetHopAvailabilityQuery,
  useLazyRetryHopWorkspaceQuery,
  useMigrateHopWorkspaceMutation,
  useLazyHopInstancesCheckoutQuery,
  useHopInstancesCheckoutQuery,
} = hopApi;
