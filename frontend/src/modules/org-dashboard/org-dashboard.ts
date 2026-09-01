import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type { OrgDashboardStats, OrgMonthlyStats } from './interface';
import type {
  ActivityQueryArgs,
  RecentActivityResponse,
} from '@/modules/superadmin-dashboard/interface';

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
    getOrgRecentActivity: builder.query<
      RecentActivityResponse,
      ActivityQueryArgs | void
    >({
      query: (args) => {
        const { limit = 8, offset = 0 } = args ?? {};
        return `dashboard/org-recent-activity/?limit=${limit}&offset=${offset}`;
      },
      providesTags: ['OrgDashboard'],
    }),
  }),
});

export const {
  useGetOrgDashboardStatsQuery,
  useGetOrgDashboardMonthlyQuery,
  useGetOrgRecentActivityQuery,
} = orgDashboardApi;
