import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { CreateSovereignTenantRequest, SovereignTenant } from './interface';

export const tenantMgmtApi = createApi({
  reducerPath: 'tenantMgmtApi',
  baseQuery,
  tagTypes: ['tenant-mgmt'],
  endpoints: (builder) => ({
    listSovereignTenants: builder.query<SovereignTenant[], void>({
      query: () => '/tenant-mgmt/',
      providesTags: ['tenant-mgmt'],
    }),
    createSovereignTenant: builder.mutation<
      SovereignTenant,
      CreateSovereignTenantRequest
    >({
      query: (body) => ({ url: '/tenant-mgmt/', method: 'POST', body }),
      invalidatesTags: ['tenant-mgmt'],
    }),
    refreshSovereignTenantStatus: builder.mutation<SovereignTenant, string>({
      query: (id) => ({
        url: `/tenant-mgmt/${id}/refresh-status/`,
        method: 'POST',
      }),
      invalidatesTags: ['tenant-mgmt'],
    }),
    retrySovereignTenant: builder.mutation<SovereignTenant, string>({
      query: (id) => ({ url: `/tenant-mgmt/${id}/retry/`, method: 'POST' }),
      invalidatesTags: ['tenant-mgmt'],
    }),
    suspendSovereignTenant: builder.mutation<SovereignTenant, string>({
      query: (id) => ({ url: `/tenant-mgmt/${id}/suspend/`, method: 'POST' }),
      invalidatesTags: ['tenant-mgmt'],
    }),
    removeSovereignTenant: builder.mutation<void, string>({
      query: (id) => ({ url: `/tenant-mgmt/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['tenant-mgmt'],
    }),
  }),
});

export const {
  useListSovereignTenantsQuery,
  useCreateSovereignTenantMutation,
  useRefreshSovereignTenantStatusMutation,
  useRetrySovereignTenantMutation,
  useSuspendSovereignTenantMutation,
  useRemoveSovereignTenantMutation,
} = tenantMgmtApi;
