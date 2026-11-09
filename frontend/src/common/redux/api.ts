import {
  BaseQueryFn,
  FetchArgs,
  fetchBaseQuery,
  FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { getPublicEnv } from '@/common/config/public-env';
import router from 'next/router';
import secureLocalStorage from 'react-secure-storage';
import jwt_decode from 'jwt-decode';
import { reportApiFailure } from '../utils/apiFailure';
import {
  serverReachable,
  serverUnavailableDetected,
} from './connectivitySlice';

export const baseQueryWithAuthHeader = fetchBaseQuery({
  baseUrl: `${getPublicEnv('NEXT_PUBLIC_BASE_URL')}/api/`,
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

const GATEWAY_HTTP_STATUSES = [502, 503, 504];

const isGatewayOrNetworkError = (error?: FetchBaseQueryError): boolean => {
  if (!error) return false;
  if (error.status === 'FETCH_ERROR' || error.status === 'TIMEOUT_ERROR') {
    return true;
  }
  // nginx serves the branded 50x page as HTML, which is not JSON. fetchBaseQuery
  // then reports PARSING_ERROR and carries the real HTTP code in originalStatus.
  // Without this branch nginx's own 502 would look like a success and the
  // overlay would only ever fire for a JSON 502 from Superset or EDC — the
  // exact case this feature exists for would be the one it missed.
  if (error.status === 'PARSING_ERROR') {
    return GATEWAY_HTTP_STATUSES.includes(error.originalStatus);
  }
  return (
    typeof error.status === 'number' &&
    GATEWAY_HTTP_STATUSES.includes(error.status)
  );
};

// What a refresh attempt tells us about the session:
//   refreshed   - we hold a new access token, retry the request
//   expired     - Keycloak refused the refresh token, the session is over
//   unavailable - the attempt itself failed (throttled, server error, offline);
//                 this says nothing about the session, so keep it
type RefreshOutcome = 'refreshed' | 'expired' | 'unavailable';

// One refresh attempt shared across concurrent 401s so we don't spam the token endpoint
let refreshPromise: Promise<RefreshOutcome> | null = null;

async function tryRefreshToken(): Promise<RefreshOutcome> {
  const tokens = secureLocalStorage.getItem('tokens') as {
    accessToken: string;
    refreshToken: string;
  } | null;

  if (!tokens?.refreshToken) return 'expired';

  try {
    // Route through the backend — it holds the client_secret Keycloak requires
    const res = await fetch(
      `${getPublicEnv('NEXT_PUBLIC_BASE_URL')}/api/auth/key-auth`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: tokens.refreshToken }),
      }
    );

    if (!res.ok) {
      // 400 and 401 are Keycloak rejecting the refresh token itself: the
      // session really is over. Everything else is transient. The refresh
      // shares the backend's "auth" throttle scope with login (10/min), so a
      // busy page can be answered with 429 while the session is perfectly
      // valid; treating that as a dead session logs the user out mid-task
      // (SPEED-1039).
      return res.status === 400 || res.status === 401
        ? 'expired'
        : 'unavailable';
    }

    const data = await res.json();
    secureLocalStorage.setItem('tokens', {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    });
    return 'refreshed';
  } catch {
    // Network error or the portal is offline. Not proof the session is gone.
    return 'unavailable';
  }
}

export async function getFreshAccessToken(): Promise<string | null> {
  const tokens = secureLocalStorage.getItem('tokens') as {
    accessToken?: string;
  } | null;
  if (!tokens?.accessToken) return null;
  try {
    const { exp } = jwt_decode<{ exp?: number }>(tokens.accessToken);
    if (typeof exp !== 'number') return null;
    if (exp > Date.now() / 1000 + 30) return tokens.accessToken;
    if (!refreshPromise) {
      refreshPromise = tryRefreshToken().finally(() => {
        refreshPromise = null;
      });
    }
    if ((await refreshPromise) !== 'refreshed') return null;
    const refreshed = secureLocalStorage.getItem('tokens') as {
      accessToken?: string;
    } | null;
    return refreshed?.accessToken || null;
  } catch {
    return null;
  }
}

export type BaseQueryExtraOptions = {
  // JSON error statuses this endpoint's callers show to the user themselves.
  // Such an answer came from the backend, so it neither counts toward the
  // "server unavailable" overlay nor raises the generic support-code banner.
  handledErrorStatuses?: number[];
};

const isHandledError = (
  error: FetchBaseQueryError | undefined,
  extraOptions: BaseQueryExtraOptions | undefined
): boolean =>
  typeof error?.status === 'number' &&
  !!extraOptions?.handledErrorStatuses?.includes(error.status);

export const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  BaseQueryExtraOptions
> = async (args, api, extraOptions) => {
  const result = await baseQueryWithAuthHeader(args, api, extraOptions);

  if (
    isGatewayOrNetworkError(result.error) &&
    !isHandledError(result.error, extraOptions)
  ) {
    api.dispatch(serverUnavailableDetected());
  } else {
    // Anything else — a success, a JSON 4xx/5xx, a binary download — came from
    // a server that answered, so clear the failure streak (and the overlay).
    api.dispatch(serverReachable());
  }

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

        const outcome = await refreshPromise;

        if (outcome === 'refreshed') {
          // prepareHeaders will pick up the new token from secureLocalStorage
          const retried = await baseQueryWithAuthHeader(
            args,
            api,
            extraOptions
          );
          // the retried call is an ordinary call: a failure other than the
          // session's 401 is reported like any other, it used to vanish here
          if (
            retried.error &&
            retried.error.status !== 401 &&
            !isHandledError(retried.error, extraOptions)
          ) {
            reportApiFailure(retried);
          }
          return retried;
        }

        if (outcome === 'unavailable') {
          // Keep the session and let the caller handle the failed request.
          return result;
        }
      }

      // Refresh token expired/missing or this was a logout call — end the session
      api.dispatch({ payload: undefined, type: 'auth/clearCredentials' });
      router.push('/');
    }
  } else if (result.error && !isHandledError(result.error, extraOptions)) {
    reportApiFailure(result);
  }
  // For non-401 errors, return the error as-is so RTK Query can handle it properly
  // This preserves the backend error response structure

  return result;
};
