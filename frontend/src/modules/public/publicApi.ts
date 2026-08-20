import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import getConfig from 'next/config';

const { publicRuntimeConfig } = getConfig();

export interface InvitationValidateResponse {
  invited_email: string;
  invited_role: string;
  target_id: string | null;
  target_name: string | null;
  organization_name: string | null;
  team_name: string | null;
  expires_at: string;
}

export const publicApi = createApi({
  reducerPath: 'publicApi',
  baseQuery: fetchBaseQuery({
    baseUrl: `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/`,
  }),
  endpoints: (builder) => ({
    validateInvitation: builder.query<InvitationValidateResponse, string>({
      query: (token) => `/invitations/validate/${token}/`,
    }),
    acceptInvitation: builder.mutation<
      { message: string },
      {
        token: string;
        username: string;
        firstName: string;
        lastName: string;
        password: string;
        language?: string;
      }
    >({
      query: ({ token, ...body }) => ({
        url: `/invitations/accept/${token}/`,
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const { useValidateInvitationQuery, useAcceptInvitationMutation } =
  publicApi;
