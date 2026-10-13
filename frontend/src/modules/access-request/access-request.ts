import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  AccessRequest,
  AccessRequestsResponse,
  BadgeCountsResponse,
  BadgePlace,
  IncomingAccessRequestsResponse,
} from './interface';

export const accessRequestApi = createApi({
  reducerPath: 'accessRequestApi',
  baseQuery,
  tagTypes: ['AccessRequest', 'BadgeCounts'],
  endpoints: (builder) => ({
    accessRequests: builder.query<AccessRequest[], void>({
      query: () => '/access_requests/',
      providesTags: ['AccessRequest'],
    }),
    getMyAccessRequests: builder.query<AccessRequestsResponse, void>({
      query: () => '/access_requests/my_requests/',
      providesTags: ['AccessRequest'],
    }),
    getIncomingAccessRequests: builder.query<
      IncomingAccessRequestsResponse,
      void
    >({
      query: () => '/access_requests/',
      providesTags: ['AccessRequest'],
    }),
    // How many new things are waiting in each place that carries a badge.
    getBadgeCounts: builder.query<BadgeCountsResponse, void>({
      query: () => '/badge_counts/',
      providesTags: ['BadgeCounts', 'AccessRequest'],
    }),
    markBadgeSeen: builder.mutation<void, { place: BadgePlace }>({
      query: ({ place }) => ({
        url: '/badge_counts/',
        method: 'POST',
        body: { place },
      }),
      invalidatesTags: ['BadgeCounts'],
    }),
    cancelAccessRequest: builder.mutation<void, string>({
      query: (requestId) => ({
        url: `/access_requests/${requestId}/cancel/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AccessRequest'],
    }),
    revokeAccessRequest: builder.mutation<
      void,
      { dp_id: string; request_id: string }
    >({
      query: ({ dp_id, request_id }) => ({
        url: `/access-requests/${dp_id}/${request_id}/revoke`,
        method: 'PATCH',
        body: {
          user_language:
            typeof window !== 'undefined'
              ? localStorage.getItem('language') || 'EN'
              : 'EN',
        },
      }),
      invalidatesTags: ['AccessRequest'],
    }),
    decideAccessRequest: builder.mutation<
      void,
      {
        request_id: string;
        request_decision: 'APPROVED' | 'DENIED';
        response_notes?: string;
      }
    >({
      query: ({ request_id, request_decision, response_notes }) => ({
        url: '/access_requests/',
        method: 'PATCH',
        body: {
          request_id,
          request_decision,
          response_notes: response_notes || '',
          user_language:
            typeof window !== 'undefined'
              ? localStorage.getItem('language') || 'EN'
              : 'EN',
        },
      }),
      invalidatesTags: ['AccessRequest'],
    }),
  }),
});

export const {
  useAccessRequestsQuery,
  useGetMyAccessRequestsQuery,
  useGetIncomingAccessRequestsQuery,
  useGetBadgeCountsQuery,
  useMarkBadgeSeenMutation,
  useCancelAccessRequestMutation,
  useDecideAccessRequestMutation,
  useRevokeAccessRequestMutation,
} = accessRequestApi;
