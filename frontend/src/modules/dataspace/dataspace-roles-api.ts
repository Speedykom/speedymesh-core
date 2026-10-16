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
  reason?: string;
}

export interface DataspaceRoleHoldersResponse {
  organization_id: string;
  organization_name: string;
  // Whether the organization has joined the dataspace (it is provisioned as a
  // sovereign tenant). Until it has, no role can be given.
  organization_joined: boolean;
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

export const dataspaceRolesApi = createApi({
  reducerPath: 'dataspaceRolesApi',
  baseQuery,
  tagTypes: ['DataspaceRoleHolders'],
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
  }),
});

export const {
  useListDataspaceRoleHoldersQuery,
  useChangeDataspaceRoleMutation,
} = dataspaceRolesApi;
