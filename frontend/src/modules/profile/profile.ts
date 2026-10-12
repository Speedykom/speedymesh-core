import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type { ProfileParams, ProfileResponse } from './interface';

export const profileApi = createApi({
  reducerPath: 'profileApi',
  baseQuery,
  endpoints: (builder) => ({
    profile: builder.query<ProfileResponse, ProfileParams>({
      query: ({ type, id, page, pageSize }) => ({
        url: `/profiles/${type}/${encodeURIComponent(id)}/`,
        params: {
          ...(page && page > 1 ? { page } : {}),
          ...(pageSize ? { page_size: pageSize } : {}),
        },
      }),
    }),
  }),
});

export const { useProfileQuery } = profileApi;
