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
    updateTeam: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/teams/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    deleteTeam: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/teams/${id}`,
        method: 'DELETE',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    createTeam: builder.mutation<any, { id: string; body: any }>({
      query: (body) => ({
        url: `/teams`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    listMembers: builder.query<any[], void>({
      query: () => '/teams/members',
      providesTags: ['admin'],
    }),
    listMember: builder.query<any[], string>({
      query: (id) => `/team/members/${id}`,
      providesTags: ['admin'],
    }),
    createMember: builder.mutation<any, { id: string; body: any }>({
      query: (body) => ({
        url: `/team/members`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    updateMember: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/team/members/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    deleteMember: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/team/members/${id}`,
        method: 'DELETE',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    listOrganizations: builder.query<any[], void>({
      query: () => '/organizations',
      providesTags: ['admin'],
    }),
    updateOrganization: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/organizations/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    deleteOrganization: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/organizations/${id}`,
        method: 'DELETE',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    createOrganization: builder.mutation<any, { id: string; body: any }>({
      query: (body) => ({
        url: `/organizations/`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    createUser: builder.mutation<any, { id: string; body: any }>({
      query: (body) => ({
        url: `/account/users`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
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
  useCreateMemberMutation,
  useCreateOrganizationMutation,
  useCreateTeamMutation,
  useDeleteMemberMutation,
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
  useUpdateMemberMutation,
  useUpdateOrganizationMutation,
  useUpdateTeamMutation,
  useCreateUserMutation,
} = adminApi;
