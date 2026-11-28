// Need to use the React-specific entry point to import createApi
import { createApi, retry } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import { ChartList, DashboardStatus, RestrictedDataProduct } from './interface';

export const dashboardApi = createApi({
  reducerPath: 'dashboardApi',
  baseQuery,
  endpoints: (builder) => ({
    getDashboards: builder.query<any, string>({
      query: (query) => `superset/list/${query}`,
    }),
    getFavoriteDashboards: builder.query<any, number[]>({
      query: (query) => ({
        url: '/superset/dashboard/favorite-status/' + JSON.stringify(query),
      }),
    }),
    enableDashboard: builder.mutation<DashboardStatus, string>({
      query: (uid) => ({
        url: `/superset/dashboard/enable-embed`,
        method: 'POST',
        body: { uid },
      }),
    }),
    addDashboardToFavorites: builder.mutation<any, number>({
      query: (id) => ({
        url: `/superset/dashboard/add-favorite`,
        method: 'POST',
        body: { id },
      }),
    }),

    removeDashboardFromFavorites: builder.mutation<any, number>({
      query: (id) => ({
        url: `/superset/dashboard/remove-favorite`,
        method: 'DELETE',
        body: { id },
      }),
    }),

    generateGuestToken: builder.mutation<
      { token: string; restricted_data_products?: RestrictedDataProduct[] },
      { id: string; uuid: string }
    >({
      query: ({ id, uuid }) => ({
        url: `/superset/guest/token`,
        method: 'POST',
        body: { id, uuid },
      }),
    }),

    getDashboardChartCount: builder.query<{ chart_count: number }, string>({
      query: (id) => `superset/dashboard/${id}/chart-count`,
    }),
  }),
});

// A 202 means Superset queued a render; asking again queues another one.
const staggeredBaseQuery = retry(baseQuery, {
  retryCondition: (error, _args, { attempt }) =>
    attempt <= 3 && error.status !== 202,
});

const thumbnailResponseHandler = async (response: Response) =>
  new Promise(async (resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(await response.blob());
  });

const thumbnailValidateStatus = (response: Response) =>
  response.ok && response.status !== 202;

export const thumbnailApi = createApi({
  reducerPath: 'thumbnailApi',
  baseQuery: staggeredBaseQuery,
  endpoints: (builder) => ({
    getDashboardThumbnail: builder.query<string, string>({
      query: (id) => ({
        url: `/superset/dashboard/${id}/thumbnail`,
        responseHandler: thumbnailResponseHandler,
        validateStatus: thumbnailValidateStatus,
      }),
      keepUnusedDataFor: 300,
    }),
    getChartThumbnail: builder.query<string, string>({
      query: (id) => ({
        url: `/superset/chart/${id}/thumbnail`,
        responseHandler: thumbnailResponseHandler,
        validateStatus: thumbnailValidateStatus,
      }),
      keepUnusedDataFor: 300,
    }),
  }),
});

export const chartApi = createApi({
  reducerPath: 'chartApi',
  baseQuery,
  endpoints: (builder) => ({
    getCharts: builder.query<ChartList, string>({
      query: (query) => `superset/list/charts/${query}`,
    }),
  }),
});

export const {
  useGetDashboardsQuery,
  useGetFavoriteDashboardsQuery,
  useEnableDashboardMutation,
  useGenerateGuestTokenMutation,
  useAddDashboardToFavoritesMutation,
  useRemoveDashboardFromFavoritesMutation,
  useLazyGetDashboardChartCountQuery,
} = dashboardApi;

export const { useGetChartsQuery } = chartApi;

export const {
  useGetDashboardThumbnailQuery,
  useLazyGetDashboardThumbnailQuery,
  useLazyGetChartThumbnailQuery,
} = thumbnailApi;
