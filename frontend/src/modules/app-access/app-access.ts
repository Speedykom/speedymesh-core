import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  AppAccessScope,
  AppEntry,
  AppMember,
  GrantInput,
  RevokeInput,
  RoleGrant,
  RoleOption,
} from './interface';
import {
  normaliseGrants,
  normaliseMembers,
  normaliseRoles,
  normaliseTenantAdmins,
} from './utils/normalise';

// The relay answers its own refusals (400, 403, 404, 409) and "outcome unknown"
// (502) and "not sent" (503) as JSON the tab words itself, so none of them is
// a reason for the generic support banner or the "server unavailable" overlay.
const RELAY_STATUSES = [400, 401, 403, 404, 409, 422, 502, 503];
const extraOptions = { handledErrorStatuses: RELAY_STATUSES };

const root = ({ appId, organizationId }: AppAccessScope) =>
  `app-access/${encodeURIComponent(appId)}/${encodeURIComponent(organizationId)}`;

export const appAccessApi = createApi({
  reducerPath: 'appAccessApi',
  baseQuery,
  tagTypes: ['Grants'],
  endpoints: (builder) => ({
    apps: builder.query<AppEntry[], string>({
      query: (organizationId) => ({
        url: 'app-access/apps/',
        params: { organization: organizationId },
      }),
      extraOptions,
    }),
    roles: builder.query<RoleOption[], AppAccessScope>({
      query: (scope) => `${root(scope)}/roles/`,
      transformResponse: normaliseRoles,
      extraOptions,
    }),
    members: builder.query<AppMember[], AppAccessScope>({
      query: (scope) => `${root(scope)}/members/`,
      transformResponse: normaliseMembers,
      extraOptions,
    }),
    tenantAdmins: builder.query<string[], AppAccessScope>({
      query: (scope) => `${root(scope)}/tenant-admins/`,
      transformResponse: normaliseTenantAdmins,
      extraOptions,
    }),
    grants: builder.query<RoleGrant[], AppAccessScope>({
      query: (scope) => `${root(scope)}/grants/`,
      transformResponse: normaliseGrants,
      providesTags: ['Grants'],
      extraOptions,
    }),
    grantRole: builder.mutation<unknown, GrantInput>({
      query: ({ subject, role, ...scope }) => ({
        url: `${root(scope)}/grants/`,
        method: 'POST',
        body: { subject, role },
      }),
      extraOptions,
    }),
    revokeRole: builder.mutation<unknown, RevokeInput>({
      query: ({ grantId, ...scope }) => ({
        url: `${root(scope)}/grants/${grantId}/`,
        method: 'DELETE',
      }),
      extraOptions,
    }),
  }),
});

export const {
  useAppsQuery,
  useRolesQuery,
  useMembersQuery,
  useTenantAdminsQuery,
  useGrantsQuery,
  useLazyGrantsQuery,
  useGrantRoleMutation,
  useRevokeRoleMutation,
} = appAccessApi;
