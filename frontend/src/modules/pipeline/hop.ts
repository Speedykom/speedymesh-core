import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import secureLocalStorage from 'react-secure-storage';

export const pipelineApi = createApi({
  reducerPath: 'pipelineApi',
  baseQuery: fetchBaseQuery({
    baseUrl: process.env.NEXT_PUBLIC_BASE_URL,
    prepareHeaders: (headers) => {
      const tokens = secureLocalStorage.getItem('tokens') as {
        accessToken: string;
      };
      if (tokens?.accessToken) {
        headers.set('Authorization', `Bearer ${tokens.accessToken}`);
      }
      return headers;
    },
  }),
  endpoints: (builder) => ({
    getHopAvailability: builder.query<{ instance: string }, void>({
      query: () => '/api/hop/',
    }),
  }),
});

export const { useGetHopAvailabilityQuery } = pipelineApi;
