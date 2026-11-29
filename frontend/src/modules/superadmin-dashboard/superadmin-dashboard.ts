import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  ActivityQueryArgs,
  DashboardStats,
  MonthlyStats,
  RecentActivityResponse,
} from './interface';

export const superAdminDashboardApi = createApi({
  reducerPath: 'superAdminDashboardApi',
  baseQuery,
  tagTypes: ['SuperAdminDashboard'],
  endpoints: (builder) => ({
    getDashboardStats: builder.query<DashboardStats, void>({
      query: () => 'dashboard/stats/',
      providesTags: ['SuperAdminDashboard'],
    }),
    getDashboardMonthly: builder.query<MonthlyStats, number>({
      query: (months = 12) => `dashboard/monthly/?months=${months}`,
      providesTags: ['SuperAdminDashboard'],
    }),
    // Every role reads this one endpoint: the server returns the events the
    // caller's audit trail would show, newest first.
    getRecentActivity: builder.query<
      RecentActivityResponse,
      ActivityQueryArgs | void
    >({
      query: (args) => {
        const { limit = 8, offset = 0 } = args ?? {};
        return `dashboard/recent-activity/?limit=${limit}&offset=${offset}`;
      },
      providesTags: ['SuperAdminDashboard'],
    }),
  }),
});

export const {
  useGetDashboardStatsQuery,
  useGetDashboardMonthlyQuery,
  useGetRecentActivityQuery,
} = superAdminDashboardApi;
