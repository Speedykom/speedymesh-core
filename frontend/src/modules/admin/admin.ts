import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';

export const adminApi = createApi({
  reducerPath: 'adminApi',
  baseQuery,
  tagTypes: ['admin'],
  endpoints: (builder) => ({
    listTeams: builder.query<any[], void>({
      query: () => '/teams',
      providesTags: ['admin'],
    }),
  }),
});

export const { useListTeamsQuery } = adminApi;
