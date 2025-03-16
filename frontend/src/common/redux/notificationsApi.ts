import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from './api';

export const notificationsApi = createApi({
  reducerPath: 'notificationsApi',
  baseQuery,
  tagTypes: ['Notifications', 'UnreadCount'],
  endpoints: (builder) => ({
    getNotifications: builder.query({
      query: () => 'notifications/',
      providesTags: ['Notifications'],
    }),
    markRead: builder.mutation({
      query: (id) => ({
        url: `notifications/${id}/mark-read/`,
        method: 'POST',
      }),
      invalidatesTags: ['Notifications', 'UnreadCount'],
    }),
    markAllRead: builder.mutation({
      query: () => ({
        url: 'notifications/mark-all-read/',
        method: 'POST',
      }),
      invalidatesTags: ['Notifications', 'UnreadCount'],
    }),
    clear: builder.mutation({
      query: (id) => ({
        url: `notifications/${id}/clear/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Notifications', 'UnreadCount'],
    }),
    clearAll: builder.mutation({
      query: () => ({
        url: 'notifications/clear/',
        method: 'DELETE',
      }),
      invalidatesTags: ['Notifications', 'UnreadCount'],
    }),
    getUnreadCount: builder.query({
      query: () => 'notifications/unread-count/',
      providesTags: ['UnreadCount'],
    }),
  }),
});

export const {
  useGetNotificationsQuery,
  useMarkReadMutation,
  useMarkAllReadMutation,
  useClearMutation,
  useClearAllMutation,
  useGetUnreadCountQuery,
} = notificationsApi;
