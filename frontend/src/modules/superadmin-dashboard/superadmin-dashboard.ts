import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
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
    getRecentActivity: builder.query<RecentActivityResponse, number>({
      query: (limit = 8) => `dashboard/recent-activity/?limit=${limit}`,
      providesTags: ['SuperAdminDashboard'],
    }),
  }),
});

export const {
  useGetDashboardStatsQuery,
  useGetDashboardMonthlyQuery,
  useGetRecentActivityQuery,
} = superAdminDashboardApi;
