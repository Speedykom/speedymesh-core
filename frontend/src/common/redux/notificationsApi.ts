import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from './api';

export const notificationsApi = createApi({
  reducerPath: 'notificationsApi',
  baseQuery,
  endpoints: (builder) => ({
    getNotifications: builder.query({
      query: () => 'notifications/',
    }),
  }),
});

export const { useGetNotificationsQuery } = notificationsApi;
