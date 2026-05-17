import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type { OrgDashboardStats, OrgMonthlyStats } from './interface';
import type { RecentActivityResponse } from '@/modules/superadmin-dashboard/interface';

export const orgDashboardApi = createApi({
  reducerPath: 'orgDashboardApi',
  baseQuery,
  tagTypes: ['OrgDashboard'],
  endpoints: (builder) => ({
    getOrgDashboardStats: builder.query<OrgDashboardStats, void>({
      query: () => 'dashboard/org-stats/',
      providesTags: ['OrgDashboard'],
    }),
    getOrgDashboardMonthly: builder.query<OrgMonthlyStats, number>({
      query: (months = 12) => `dashboard/org-monthly/?months=${months}`,
      providesTags: ['OrgDashboard'],
    }),
    getOrgRecentActivity: builder.query<RecentActivityResponse, number>({
      query: (limit = 8) => `dashboard/org-recent-activity/?limit=${limit}`,
      providesTags: ['OrgDashboard'],
    }),
  }),
});

export const {
  useGetOrgDashboardStatsQuery,
  useGetOrgDashboardMonthlyQuery,
  useGetOrgRecentActivityQuery,
} = orgDashboardApi;
