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
    // This is deliberately same-origin: nginx forwards the bearer token to
    // the backend and returns an HttpOnly cookie for /hop/<slot>/.
    issueHopProxySession: builder.mutation<void, void>({
      query: () => ({
        url: `${window.location.origin}/hop/proxy-session/`,
        method: 'POST',
      }),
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
  useIssueHopProxySessionMutation,
  useLazyRetryHopWorkspaceQuery,
  useMigrateHopWorkspaceMutation,
  useLazyHopInstancesCheckoutQuery,
  useHopInstancesCheckoutQuery,
} = hopApi;
