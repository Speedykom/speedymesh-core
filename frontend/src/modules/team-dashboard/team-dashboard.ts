import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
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
    getTeamRecentActivity: builder.query<RecentActivityResponse, number>({
      query: (limit = 8) => `dashboard/team-recent-activity/?limit=${limit}`,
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
