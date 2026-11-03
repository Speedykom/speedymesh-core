import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  AccessRequests,
  ListTeamsResponse,
  Organization,
  UsersWithRoles,
  OrganizationUpdateApiResponse,
  OrganizationResponse,
  CreateTeamRequest,
  TeamResponse,
  TeamMemberResponse,
  TeamsOfOrganizationAdminResponse,
  UserResponse,
  UserWithNoTeams,
  UserRealmRoleResponse,
  OrganizationMap,
  InvitationItem,
  InvitationsResponse,
  TourAssistantAskRequest,
  TourAssistantAskResponse,
} from './interface';

export const adminApi = createApi({
  reducerPath: 'adminApi',
  baseQuery,
  tagTypes: ['admin'],
  endpoints: (builder) => ({
    getOrganizationsMap: builder.query<OrganizationMap, void>({
      query: () => `/map/`,
      providesTags: ['admin'],
    }),
    listTeams: builder.query<ListTeamsResponse, void>({
      query: () => '/teams/',
      providesTags: ['admin'],
    }),
    listTeam: builder.query<TeamResponse, string>({
      query: (id) => `/teams/${id}/`,
      providesTags: ['admin'],
    }),
    updateTeam: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/teams/${id}/`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    deleteTeam: builder.mutation<any, { id: string }>({
      query: ({ id }) => ({
        url: `/teams/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['admin'],
    }),
    listMembers: builder.query<any[], void>({
      query: () => '/teams/members',
      providesTags: ['admin'],
    }),
    listMember: builder.query<TeamMemberResponse, string>({
      query: (id) => `/teams/members/${id}/`,
      providesTags: ['admin'],
    }),
    updateMember: builder.mutation<any, { id: string; body: any }>({
      query: ({ id, body }) => ({
        url: `/team/members/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    listOrganizations: builder.query<any[], void>({
      query: () => '/organizations/',
      providesTags: ['admin'],
    }),
    getTeamsOfOrganizationAdmin: builder.query<
      TeamsOfOrganizationAdminResponse | any,
      any
    >({
      query: () => '/teams/',
      providesTags: ['admin'],
    }),
    getOrganization: builder.query<OrganizationResponse, { id: string }>({
      query: ({ id }) => `/organizations/${id}/`,
      providesTags: ['admin'],
    }),
    updateOrganization: builder.mutation<
      OrganizationUpdateApiResponse,
      { id: string; body: Organization }
    >({
      query: ({ id, body }) => ({
        url: `/organizations/${id}/`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    deleteOrganization: builder.mutation<string, { id: string }>({
      query: ({ id }) => ({
        url: `/organizations/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['admin'],
    }),
    createOrganization: builder.mutation<
      { id: string; message: string; validation?: string; error?: string },
      { body: { name: string; admin_id?: string } }
    >({
      query: (body) => ({
        url: `/organizations/`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    createTeam: builder.mutation<any, CreateTeamRequest>({
      query: (body) => ({
        url: `/teams/`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    listOrganization: builder.query<any[], string>({
      query: (id) => `/organizations/${id}`,
      providesTags: ['admin'],
    }),
    listRequests: builder.query<AccessRequests, void>({
      query: () => '/access_requests',
      providesTags: ['admin'],
    }),
    listUsersWithRoles: builder.query<UsersWithRoles, void>({
      query: () => '/organizations/users/',
      providesTags: ['admin'],
    }),
    listUsersWithTeamRoles: builder.query<UsersWithRoles, void>({
      query: () => '/teams/users/',
      providesTags: ['admin'],
    }),
    listAccounts: builder.query<
      UserResponse,
      { search?: string; role?: string; org?: string; team?: string }
    >({
      query: ({ search, role, org, team } = {}) => {
        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (role) params.append('role', role);
        if (org) params.append('org', org);
        if (team) params.append('team', team);
        return `/users/?${params.toString()}`;
      },
      providesTags: ['admin'],
    }),
    getRealmRoleOfUser: builder.query<UserRealmRoleResponse, void>({
      query: () => '/myrealmrole/',
      providesTags: ['admin'],
    }),
    getUsersWithNoTeams: builder.mutation<UserWithNoTeams, { search: string }>({
      query: (body) => ({
        url: '/teams/add',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    addUsersToTeam: builder.mutation<
      void,
      { user_ids: Array<string>; team_id: string }
    >({
      query: (body) => ({
        url: '/teams/add',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['admin'],
    }),
    listInvitations: builder.query<InvitationsResponse, void>({
      query: () => '/invitations/',
      providesTags: ['admin'],
    }),
    sendInvitation: builder.mutation<
      InvitationItem,
      {
        email: string;
        role: string;
        lang?: string;
        target_id?: string;
        message?: string;
      }
    >({
      query: (body) => ({
        url: '/invitations/',
        method: 'POST',
        body,
      }),
      extraOptions: { handledErrorStatuses: [502] },
      invalidatesTags: ['admin'],
    }),
    cancelInvitation: builder.mutation<void, string>({
      query: (id) => ({
        url: `/invitations/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['admin'],
    }),
    resendInvitation: builder.mutation<void, string>({
      query: (id) => ({
        url: `/invitations/${id}/resend/`,
        method: 'POST',
      }),
      extraOptions: { handledErrorStatuses: [502] },
      invalidatesTags: ['admin'],
    }),
    checkEmailAvailability: builder.mutation<{ exists: boolean }, string>({
      query: (email) => ({
        url: `/invitations/check-email/?email=${encodeURIComponent(email)}`,
        method: 'GET',
      }),
    }),
    askTourAssistant: builder.mutation<
      TourAssistantAskResponse,
      TourAssistantAskRequest
    >({
      query: (body) => ({
        url: `/tour-assistant/ask/`,
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const {
  useGetOrganizationQuery,
  useListTeamsQuery,
  useListTeamQuery,
  useListOrganizationsQuery,
  useListOrganizationQuery,
  useListMembersQuery,
  useListMemberQuery,
  useListRequestsQuery,
  useListUsersWithRolesQuery,
  useCreateOrganizationMutation,
  useCreateTeamMutation,
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
  useUpdateMemberMutation,
  useUpdateOrganizationMutation,
  useUpdateTeamMutation,
  useListUsersWithTeamRolesQuery,
  useGetTeamsOfOrganizationAdminQuery,
  useListAccountsQuery,
  useGetRealmRoleOfUserQuery,
  useGetUsersWithNoTeamsMutation,
  useAddUsersToTeamMutation,
  useGetOrganizationsMapQuery,
  useListInvitationsQuery,
  useSendInvitationMutation,
  useCancelInvitationMutation,
  useResendInvitationMutation,
  useCheckEmailAvailabilityMutation,
  useAskTourAssistantMutation,
} = adminApi;
