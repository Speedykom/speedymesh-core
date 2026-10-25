import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';

// Who the organization admin sees in an organization, with the dataspace roles
// each holds, and the call that gives or takes a role away
// (/api/dataspace-approvals/dataspace-roles/).

export type DataspaceRoleName = 'dataspace_manager' | 'dataspace_user';

export interface DataspaceRoleHolder {
  user_id: string;
  name: string;
  username: string;
  email: string;
  // The teams this person administers in the organization.
  teams: string[];
  team_admin: boolean;
  // True for the organization admin themselves.
  self: boolean;
  dataspace_user: boolean;
  dataspace_manager: boolean;
  // Giving a role is refused for an organization that has not joined the
  // dataspace and for a person in several organizations (the roles are shared
  // between them); `reason` then says why. Taking a role away is always allowed.
  can_grant: boolean;
  can_remove: boolean;
  // Why a role cannot be given: a stable code the screen translates, and its
  // English text, shown as is for a code this screen does not know.
  reason_code?: string;
  reason?: string;
}

export interface DataspaceRoleHoldersResponse {
  organization_id: string;
  organization_name: string;
  // Whether the organization has joined the dataspace (it is provisioned as a
  // sovereign tenant). Until it has, no role can be given.
  organization_joined: boolean;
  // Why it has not: true when the host suspended its dataspace access, false
  // when it never joined or was removed (SPEED-1581). Absent from an older
  // backend, which reads as never joined.
  organization_suspended?: boolean;
  members: DataspaceRoleHolder[];
}

export type DataspaceRoleAction = 'grant' | 'revoke';

export interface ChangeDataspaceRoleRequest {
  organization_id: string;
  user_id: string;
  role: DataspaceRoleName;
  action: DataspaceRoleAction;
}

export interface ChangeDataspaceRoleResponse {
  organization_id: string;
  user_id: string;
  role: string;
  action: DataspaceRoleAction;
}

export const DATASPACE_MANAGER_ROLE = 'dataspace_manager';
export const DATASPACE_USER_ROLE = 'dataspace_user';

// A member of the team admin's own team and whether they hold the Dataspace
// User role (/api/dataspace-approvals/team-dataspace-roles/).
export interface TeamDataspaceMember {
  user_id: string;
  name: string;
  username: string;
  email: string;
  teams: string[];
  dataspace_user: boolean;
  // Giving the role is refused until the organization has joined the dataspace,
  // while the team admin does not hold the role themselves, and for a person in
  // several organizations; `reason` then says why. Taking it away is always
  // allowed.
  can_grant: boolean;
  can_remove: boolean;
  reason?: string;
}

export interface TeamDataspaceMembersResponse {
  teams: string[];
  organization_joined: boolean;
  // Whether the team admin holds the Dataspace User role themselves: they need
  // it before they can give it to their team.
  caller_holds_role: boolean;
  members: TeamDataspaceMember[];
}

export interface ChangeTeamDataspaceRoleRequest {
  user_id: string;
  action: DataspaceRoleAction;
}

export interface ChangeTeamDataspaceRoleResponse {
  user_id: string;
  role: string;
  action: DataspaceRoleAction;
}

export const dataspaceRolesApi = createApi({
  reducerPath: 'dataspaceRolesApi',
  baseQuery,
  tagTypes: ['DataspaceRoleHolders', 'TeamDataspaceMembers'],
  endpoints: (builder) => ({
    listDataspaceRoleHolders: builder.query<
      DataspaceRoleHoldersResponse,
      string
    >({
      query: (organizationId) => ({
        url: 'dataspace-approvals/dataspace-roles/',
        params: { organization_id: organizationId },
      }),
      providesTags: ['DataspaceRoleHolders'],
    }),
    changeDataspaceRole: builder.mutation<
      ChangeDataspaceRoleResponse,
      ChangeDataspaceRoleRequest
    >({
      query: (body) => ({
        url: 'dataspace-approvals/dataspace-roles/',
        method: 'POST',
        body,
      }),
      // The row changes from what the server answered, never before: a refused
      // change must leave the switch where it was.
      async onQueryStarted(request, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            dataspaceRolesApi.util.updateQueryData(
              'listDataspaceRoleHolders',
              request.organization_id,
              (draft) => {
                const row = draft.members.find(
                  (member) => member.user_id === data.user_id
                );
                if (row) row[request.role] = data.action === 'grant';
              }
            )
          );
        } catch {
          // The caller shows the error; the list stays as it was.
        }
      },
    }),
    listTeamDataspaceMembers: builder.query<TeamDataspaceMembersResponse, void>(
      {
        query: () => ({ url: 'dataspace-approvals/team-dataspace-roles/' }),
        providesTags: ['TeamDataspaceMembers'],
      }
    ),
    changeTeamDataspaceRole: builder.mutation<
      ChangeTeamDataspaceRoleResponse,
      ChangeTeamDataspaceRoleRequest
    >({
      query: (body) => ({
        url: 'dataspace-approvals/team-dataspace-roles/',
        method: 'POST',
        body: { ...body, role: DATASPACE_USER_ROLE },
      }),
      // As for the Dataspace Manager switch: the row follows what the server
      // answered, never before, so a refused change leaves the switch alone.
      async onQueryStarted(_request, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            dataspaceRolesApi.util.updateQueryData(
              'listTeamDataspaceMembers',
              undefined,
              (draft) => {
                const row = draft.members.find(
                  (member) => member.user_id === data.user_id
                );
                if (row) row.dataspace_user = data.action === 'grant';
              }
            )
          );
        } catch {
          // The caller shows the error; the list stays as it was.
        }
      },
    }),
  }),
});

export const {
  useListDataspaceRoleHoldersQuery,
  useChangeDataspaceRoleMutation,
  useListTeamDataspaceMembersQuery,
  useChangeTeamDataspaceRoleMutation,
} = dataspaceRolesApi;
