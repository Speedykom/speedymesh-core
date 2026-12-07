import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import {
  dashboardApi,
  chartApi,
  thumbnailApi,
} from '@/modules/superset/superset';
import { processApi } from '@/modules/process/process';
import authReducer, { authApi, hopAuthApi } from '@/modules/auth/auth';
import { pipelineApi } from '@/modules/pipeline/pipeline';
import { connectionApi } from '@/modules/connection/connection';
import { hopApi } from '@/modules/pipeline/hop';
import { userApi } from '@/modules/user/user';
import { roleApi } from '@/modules/roles/role';
import sidebarSlice from './SidebarSlice';
import tourSlice from './TourSlice';
import connectivitySlice from './connectivitySlice';
import { dataContractApi } from '../../modules/data-contract/data-contract';
import { dataProductApi } from '../../modules/data-product/data-product';
import { accessRequestApi } from '@/modules/access-request/access-request';
import { adminApi } from '@/modules/admin/admin';
import { notificationsApi } from './notificationsApi';
import { auditLogApi } from './auditLogApi';
import { backupApi } from '@/modules/backup/backup';
import { publicApi } from '@/modules/public/publicApi';
import { superAdminDashboardApi } from '@/modules/superadmin-dashboard/superadmin-dashboard';
import { orgDashboardApi } from '@/modules/org-dashboard/org-dashboard';
import { teamDashboardApi } from '@/modules/team-dashboard/team-dashboard';
import { userDashboardApi } from '@/modules/user-dashboard/user-dashboard';
import { tenantMgmtApi } from '@/modules/tenant-mgmt/tenant-mgmt';
import { searchApi } from '@/modules/search/search';
import { discoverApi } from '@/modules/discover/discover';
import { profileApi } from '@/modules/profile/profile';
import { appAccessApi } from '@/modules/app-access/app-access';
import { dataspaceApi } from '@/modules/dataspace/dataspace-api';
import { dataspaceApprovalsApi } from '@/modules/dataspace/dataspace-approvals';
import { dataspaceRolesApi } from '@/modules/dataspace/dataspace-roles-api';
import { isModuleEnabled } from '@/common/utils/modules';

// Core slices — always registered regardless of NEXT_PUBLIC_MODULES
// accessRequestApi is here (not feature-gated) because data-products pages
// use access-request hooks internally regardless of nav visibility.
// dataProductApi is here too — the Standard User Home dashboard calls its
// catalog, permissions and domains queries unconditionally, regardless of
// whether the data-products module/nav item is enabled.
// Dashboard and chart hook consumers are mounted behind their respective
// module gates, so their APIs can be omitted entirely when disabled.
const coreApis = [
  adminApi,
  authApi,
  hopAuthApi,
  userApi,
  roleApi,
  notificationsApi,
  auditLogApi,
  publicApi,
  accessRequestApi,
  dataProductApi,
  superAdminDashboardApi,
  orgDashboardApi,
  teamDashboardApi,
  userDashboardApi,
  tenantMgmtApi,
  searchApi,
  discoverApi,
  profileApi,
  appAccessApi,
];

// Feature slices — registered only when the corresponding module is enabled
const featureApis = [
  ...(isModuleEnabled('data-contracts') ? [dataContractApi] : []),
  ...(isModuleEnabled('dashboards') ? [dashboardApi, thumbnailApi] : []),
  ...(isModuleEnabled('charts') ? [chartApi] : []),
  ...(isModuleEnabled('pipelines')
    ? [pipelineApi, hopApi, processApi, connectionApi]
    : []),
  ...(isModuleEnabled('backups') ? [backupApi] : []),
  ...(isModuleEnabled('dataspace')
    ? [dataspaceApi, dataspaceApprovalsApi, dataspaceRolesApi]
    : []),
];

const allApis = [...coreApis, ...featureApis];

export const store = configureStore({
  reducer: {
    ...Object.fromEntries(allApis.map((api) => [api.reducerPath, api.reducer])),
    auth: authReducer,
    sidebar: sidebarSlice,
    tour: tourSlice,
    connectivity: connectivitySlice,
  },
  middleware: (getDefaultMiddleware) =>
    allApis.reduce(
      (mw: any, api) => mw.concat(api.middleware),
      getDefaultMiddleware()
    ),
});

// Lets a query opt into refetchOnFocus / refetchOnReconnect (both off by
// default, so nothing changes for queries that don't ask). The dataspace
// role query relies on it to pick up a newly granted role.
setupListeners(store.dispatch);

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
