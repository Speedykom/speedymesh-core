import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';

interface AccessRequest {
  id: string;
  requester: string;
  requester_team: string;
  resource: string;
  resource_team: string;
  resource_type: string;
  creation_date: string;
  status: string;
  access_type: string;
  resource_name: string;
  user_language: string;
  access_scope: string;
}

export const accessRequestApi = createApi({
  reducerPath: 'accessRequestApi',
  baseQuery,
  tagTypes: ['AccessRequest'],
  endpoints: (builder) => ({
    accessRequests: builder.query<AccessRequest[], void>({
      query: () => '/access_requests/',
      providesTags: ['AccessRequest'],
    }),
    getMyAccessRequests: builder.query<AccessRequest[], void>({
      query: () => 'access_requests/my_requests',
      providesTags: ['AccessRequest'],
    }),
    cancelAccessRequest: builder.mutation<void, string>({
      query: (requestId) => ({
        url: `access_requests/${requestId}/cancel`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AccessRequest'],
    }),
  }),
});

export const {
  useAccessRequestsQuery,
  useGetMyAccessRequestsQuery,
  useCancelAccessRequestMutation,
} = accessRequestApi;
