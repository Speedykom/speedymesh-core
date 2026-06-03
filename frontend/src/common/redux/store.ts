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
import sidebarSlice from '../components/Dashboard/SidebarSlice';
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

export const store = configureStore({
  reducer: {
    [adminApi.reducerPath]: adminApi.reducer,
    [dataContractApi.reducerPath]: dataContractApi.reducer,
    [dashboardApi.reducerPath]: dashboardApi.reducer,
    [dataProductApi.reducerPath]: dataProductApi.reducer,
    [thumbnailApi.reducerPath]: thumbnailApi.reducer,
    [chartApi.reducerPath]: chartApi.reducer,
    [processApi.reducerPath]: processApi.reducer,
    [pipelineApi.reducerPath]: pipelineApi.reducer,
    [hopApi.reducerPath]: hopApi.reducer,
    [authApi.reducerPath]: authApi.reducer,
    [hopAuthApi.reducerPath]: hopAuthApi.reducer,
    [userApi.reducerPath]: userApi.reducer,
    [roleApi.reducerPath]: roleApi.reducer,
    [dataProductApi.reducerPath]: dataProductApi.reducer,
    [accessRequestApi.reducerPath]: accessRequestApi.reducer,
    [notificationsApi.reducerPath]: notificationsApi.reducer,
    [backupApi.reducerPath]: backupApi.reducer,
    [publicApi.reducerPath]: publicApi.reducer,
    [superAdminDashboardApi.reducerPath]: superAdminDashboardApi.reducer,
    [orgDashboardApi.reducerPath]: orgDashboardApi.reducer,
    [teamDashboardApi.reducerPath]: teamDashboardApi.reducer,
    [userDashboardApi.reducerPath]: userDashboardApi.reducer,
    auth: authReducer,
    sidebar: sidebarSlice,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware()
      .concat(adminApi.middleware)
      .concat(dataContractApi.middleware)
      .concat(dashboardApi.middleware)
      .concat(thumbnailApi.middleware)
      .concat(dataProductApi.middleware)
      .concat(chartApi.middleware)
      .concat(processApi.middleware)
      .concat(authApi.middleware)
      .concat(hopAuthApi.middleware)
      .concat(pipelineApi.middleware)
      .concat(hopApi.middleware)
      .concat(userApi.middleware)
      .concat(roleApi.middleware)
      .concat(dataContractApi.middleware)
      .concat(dataProductApi.middleware)
      .concat(accessRequestApi.middleware)
      .concat(notificationsApi.middleware)
      .concat(backupApi.middleware)
      .concat(publicApi.middleware)
      .concat(superAdminDashboardApi.middleware)
      .concat(orgDashboardApi.middleware)
      .concat(teamDashboardApi.middleware)
      .concat(userDashboardApi.middleware),
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
// Inferred type: {posts: PostsState, comments: CommentsState, users: UsersState}
export type AppDispatch = typeof store.dispatch;
