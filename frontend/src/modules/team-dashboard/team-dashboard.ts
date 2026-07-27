import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  ActivityQueryArgs,
  TeamDashboardStats,
  TeamMonthlyStats,
  TeamInboundRequestsResponse,
  RecentActivityResponse,
} from './interface';

export const teamDashboardApi = createApi({
  reducerPath: 'teamDashboardApi',
  baseQuery,
  tagTypes: ['TeamDashboard'],
  endpoints: (builder) => ({
    getTeamDashboardStats: builder.query<TeamDashboardStats, void>({
      query: () => 'dashboard/team-stats/',
      providesTags: ['TeamDashboard'],
    }),
    getTeamDashboardMonthly: builder.query<TeamMonthlyStats, number>({
      query: (months = 12) => `dashboard/team-monthly/?months=${months}`,
      providesTags: ['TeamDashboard'],
    }),
    getTeamRecentActivity: builder.query<
      RecentActivityResponse,
      ActivityQueryArgs | void
    >({
      query: (args) => {
        const { limit = 8, offset = 0 } = args ?? {};
        return `dashboard/team-recent-activity/?limit=${limit}&offset=${offset}`;
      },
      providesTags: ['TeamDashboard'],
    }),
    getTeamInboundRequests: builder.query<TeamInboundRequestsResponse, void>({
      query: () => 'dashboard/team-inbound-requests/',
      providesTags: ['TeamDashboard'],
    }),
  }),
});

export const {
  useGetTeamDashboardStatsQuery,
  useGetTeamDashboardMonthlyQuery,
  useGetTeamRecentActivityQuery,
  useGetTeamInboundRequestsQuery,
} = teamDashboardApi;
