import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type { SearchParams, SearchResponse } from './interface';

const searchRequest = ({
  q,
  types,
  domain,
  tags,
  owner,
  page,
  pageSize,
  held,
}: SearchParams) => ({
  url: '/search/',
  params: {
    q,
    ...(types?.length ? { types: types.join(',') } : {}),
    ...(domain ? { domain } : {}),
    ...(tags?.length ? { tags: tags.join(',') } : {}),
    ...(owner ? { owner } : {}),
    ...(page && page > 1 ? { page } : {}),
    ...(pageSize ? { page_size: pageSize } : {}),
    ...(held ? { held: 'true' } : {}),
  },
});

export const searchApi = createApi({
  reducerPath: 'searchApi',
  baseQuery,
  endpoints: (builder) => ({
    search: builder.query<SearchResponse, SearchParams>({
      query: searchRequest,
    }),
  }),
});

export const { useSearchQuery } = searchApi;
