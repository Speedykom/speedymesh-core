import {
  BaseQueryFn,
  FetchArgs,
  fetchBaseQuery,
  FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import getConfig from 'next/config';
import router from 'next/router';
import secureLocalStorage from 'react-secure-storage';
import { toast } from 'react-toastify';
import i18n from '../../i18n';
import { logger } from '../utils/logger';

const { publicRuntimeConfig } = getConfig();

export const baseQueryWithAuthHeader = fetchBaseQuery({
  baseUrl: `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/`,
  prepareHeaders: (headers, { endpoint }) => {
    const tokens = secureLocalStorage.getItem('tokens') as {
      accessToken: string;
      refreshToken: string;
    };

    if (tokens) {
      headers.set(
        'AUTHORIZATION',
        `Bearer ${
          endpoint === 'logout' ? tokens.refreshToken : tokens.accessToken
        }`
      );
    }

    return headers;
  },
});

// Endpoints where a 401 describes the reset token carried in the request, not
// the session. Ending the session and redirecting on those would replace the
// "link expired" screen with the login page.
const RESET_TOKEN_ENDPOINTS = new Set([
  'verifyResetToken',
  'confirmResetPassword',
]);

// One refresh attempt shared across concurrent 401s so we don't spam the token endpoint
let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  const tokens = secureLocalStorage.getItem('tokens') as {
    accessToken: string;
    refreshToken: string;
  } | null;

  if (!tokens?.refreshToken) return false;

  try {
    // Route through the backend — it holds the client_secret Keycloak requires
    const res = await fetch(
      `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/auth/key-auth`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: tokens.refreshToken }),
      }
    );

    if (!res.ok) return false;

    const data = await res.json();
    secureLocalStorage.setItem('tokens', {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    });
    return true;
  } catch {
    return false;
  }
}

export const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const result = await baseQueryWithAuthHeader(args, api, extraOptions);

  // Handle non-JSON responses specifically
  if (
    result.error &&
    result.error.status === 'PARSING_ERROR' &&
    result.error.originalStatus === 200
  ) {
    try {
      const blob = new Blob([result.error.data], {
        type: 'application/octet-stream',
      });
      const blobToBase64 = (blob: Blob): Promise<string> => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              resolve(reader.result);
            } else {
              reject(new Error('Failed to convert blob to base64'));
            }
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      };
      const dataUrl = `data:${blob.type};base64,${await blobToBase64(blob)}`;
      return { data: dataUrl };
    } catch (e) {
      return {
        error: {
          status: 'CUSTOM_ERROR',
          error: 'Failed to process binary data.',
        },
      };
    }
  }

  if (
    result.error?.status === 401 &&
    !RESET_TOKEN_ENDPOINTS.has(api.endpoint)
  ) {
    const sentAuthHeader =
      !!result.meta?.request?.headers?.get('authorization');

    if (sentAuthHeader) {
      // The logout endpoint sends the refresh token itself — a 401 there means
      // the session is already dead, so skip the refresh attempt.
      if (api.endpoint !== 'logout') {
        if (!refreshPromise) {
          refreshPromise = tryRefreshToken().finally(() => {
            refreshPromise = null;
          });
        }

        const refreshed = await refreshPromise;

        if (refreshed) {
          // prepareHeaders will pick up the new token from secureLocalStorage
          return baseQueryWithAuthHeader(args, api, extraOptions);
        }
      }

      // Refresh token expired/missing or this was a logout call — end the session
      api.dispatch({ payload: undefined, type: 'auth/clearCredentials' });
      router.push('/');
    }
  } else if (result.error) {
    const supportCode = result.meta?.response?.headers.get('X-Request-ID');
    const status = result.error.status;

    logger.error('API request failed', {
      endpoint: api.endpoint,
      status,
      supportCode: supportCode || undefined,
    });

    if (supportCode && (typeof status !== 'number' || status >= 500)) {
      toast.error(i18n.t('apiError.supportCode', { code: supportCode }));
    }
  }
  // For non-401 errors, return the error as-is so RTK Query can handle it properly
  // This preserves the backend error response structure

  return result;
};
