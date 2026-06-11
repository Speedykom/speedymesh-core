import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  UserDashboardStats,
  UserMonthlyStats,
  RecentActivityResponse,
} from './interface';

export const userDashboardApi = createApi({
  reducerPath: 'userDashboardApi',
  baseQuery,
  tagTypes: ['UserDashboard'],
  endpoints: (builder) => ({
    getUserDashboardStats: builder.query<UserDashboardStats, void>({
      query: () => 'dashboard/user-stats/',
      providesTags: ['UserDashboard'],
    }),
    getUserDashboardMonthly: builder.query<UserMonthlyStats, number>({
      query: (months = 12) => `dashboard/user-monthly/?months=${months}`,
      providesTags: ['UserDashboard'],
    }),
    getUserRecentActivity: builder.query<RecentActivityResponse, number>({
      query: (limit = 8) => `dashboard/user-recent-activity/?limit=${limit}`,
      providesTags: ['UserDashboard'],
    }),
  }),
});

export const {
  useGetUserDashboardStatsQuery,
  useGetUserDashboardMonthlyQuery,
  useGetUserRecentActivityQuery,
} = userDashboardApi;
