import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { AccessRequest, AccessRequestsResponse } from './interface';

export const accessRequestApi = createApi({
  reducerPath: 'accessRequestApi',
  baseQuery,
  tagTypes: ['AccessRequest'],
  endpoints: (builder) => ({
    accessRequests: builder.query<AccessRequest[], void>({
      query: () => '/access_requests/',
      providesTags: ['AccessRequest'],
    }),
    getMyAccessRequests: builder.query<AccessRequestsResponse, void>({
      query: () => '/access_requests/my_requests/',
      providesTags: ['AccessRequest'],
    }),
    cancelAccessRequest: builder.mutation<void, string>({
      query: (requestId) => ({
        url: `/access_requests/${requestId}/cancel/`,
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
