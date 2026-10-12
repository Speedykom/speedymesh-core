import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  DiscoverParams,
  DiscoverResponse,
  DiscoverSummary,
} from './interface';

export const discoverApi = createApi({
  reducerPath: 'discoverApi',
  baseQuery,
  endpoints: (builder) => ({
    discoverSummary: builder.query<DiscoverSummary, void>({
      query: () => '/discover/summary/',
    }),
    discover: builder.query<DiscoverResponse, DiscoverParams>({
      query: ({ type, domain, page, pageSize }) => ({
        url: '/discover/',
        params: {
          type,
          ...(domain ? { domain } : {}),
          ...(page && page > 1 ? { page } : {}),
          ...(pageSize ? { page_size: pageSize } : {}),
        },
      }),
    }),
  }),
});

export const { useDiscoverQuery, useDiscoverSummaryQuery } = discoverApi;
