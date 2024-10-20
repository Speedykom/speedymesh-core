import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';

export const adminApi = createApi({
  reducerPath: 'adminApi',
  baseQuery,
  tagTypes: ['admin'],
  endpoints: (builder) => ({
    listTeams: builder.query<any[], void>({
      query: () => '/teams',
      providesTags: ['admin'],
    }),
    listTeam: builder.query<any[], string>({
      query: (id) => `/teams/${id}`,
      providesTags: ['admin'],
    }),
    listMembers: builder.query<any[], void>({
      query: () => '/teams/members',
      providesTags: ['admin'],
    }),
    listMember: builder.query<any[], string>({
      query: (id) => `/team/members/${id}`,
      providesTags: ['admin'],
    }),
    listOrganizations: builder.query<any[], void>({
      query: () => '/organizations',
      providesTags: ['admin'],
    }),
    listOrganization: builder.query<any[], string>({
      query: (id) => `/organizations/${id}`,
      providesTags: ['admin'],
    }),
    listRequests: builder.query<any[], void>({
      query: () => '/access_requests',
      providesTags: ['admin'],
    }),
  }),
});

export const {
  useListTeamsQuery,
  useListTeamQuery,
  useListOrganizationsQuery,
  useListOrganizationQuery,
  useListMembersQuery,
  useListMemberQuery,
  useListRequestsQuery,
} = adminApi;
