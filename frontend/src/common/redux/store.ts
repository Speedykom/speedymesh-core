import { configureStore } from '@reduxjs/toolkit';
import {
  dashboardApi,
  chartApi,
  thumbnailApi,
} from '@/modules/superset/superset';
import { processApi } from '@/modules/process/process';
import authReducer, { authApi, hopAuthApi } from '@/modules/auth/auth';
import { pipelineApi } from '@/modules/pipeline/pipeline';
import { hopApi } from '@/modules/pipeline/hop';
import { userApi } from '@/modules/user/user';
import { roleApi } from '@/modules/roles/role';
import sidebarSlice from './SidebarSlice';
import { dataContractApi } from '../../modules/data-contract/data-contract';
import { dataProductApi } from '../../modules/data-product/data-product';
import { accessRequestApi } from '@/modules/access-request/access-request';
import { adminApi } from '@/modules/admin/admin';
import { notificationsApi } from './notificationsApi';
import { backupApi } from '@/modules/backup/backup';
import { publicApi } from '@/modules/public/publicApi';
import { superAdminDashboardApi } from '@/modules/superadmin-dashboard/superadmin-dashboard';
import { orgDashboardApi } from '@/modules/org-dashboard/org-dashboard';
import { teamDashboardApi } from '@/modules/team-dashboard/team-dashboard';
import { userDashboardApi } from '@/modules/user-dashboard/user-dashboard';
import { isModuleEnabled } from '@/common/utils/modules';

// Core slices — always registered regardless of NEXT_PUBLIC_MODULES
// accessRequestApi is here (not feature-gated) because data-products pages
// use access-request hooks internally regardless of nav visibility.
// dataProductApi is here too — the Team Admin Home dashboard calls
// useUpdateAccessRequestMutation from it unconditionally, regardless of
// whether the data-products module/nav item is enabled.
// The Superset dashboard/chart/thumbnail APIs are also core: the
// data-product delete flow (Delete modal) calls useGetChartsQuery() directly,
// and /dashboards/[id] mounts during render before its module guard runs.
// HTTP requests are still suppressed while the module is disabled via the
// RTK Query `skip` option gated on isModuleEnabled('superset') (SPEED-681).
const coreApis = [
  adminApi,
  authApi,
  hopAuthApi,
  userApi,
  roleApi,
  notificationsApi,
  publicApi,
  accessRequestApi,
  dataProductApi,
  superAdminDashboardApi,
  orgDashboardApi,
  teamDashboardApi,
  userDashboardApi,
  dashboardApi,
  thumbnailApi,
  chartApi,
];

// Feature slices — registered only when the corresponding module is enabled
const featureApis = [
  ...(isModuleEnabled('data-contracts') ? [dataContractApi] : []),
  ...(isModuleEnabled('pipelines') ? [pipelineApi, hopApi, processApi] : []),
  ...(isModuleEnabled('backups') ? [backupApi] : []),
];

const allApis = [...coreApis, ...featureApis];

export const store = configureStore({
  reducer: {
    ...Object.fromEntries(allApis.map((api) => [api.reducerPath, api.reducer])),
    auth: authReducer,
    sidebar: sidebarSlice,
  },
  middleware: (getDefaultMiddleware) =>
    allApis.reduce(
      (mw: any, api) => mw.concat(api.middleware),
      getDefaultMiddleware()
    ),
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
