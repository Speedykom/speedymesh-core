import { useRouter } from 'next/router';

import React, { useEffect, useRef, useState } from 'react';
import i18n from '@/i18n';
import { useTranslation } from 'react-i18next';
import jwt_decode from 'jwt-decode';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import {
  loginWithKeycloak,
  promptLoginWithKeycloak,
} from '@/common/config/keycloak';
import { languageFromLocaleClaim } from '@/common/config/language';
import {
  selectIsAuthenticated,
  setCredentials,
  useLoginMutation,
  useMeQuery,
} from '@/modules/auth/auth';
import { Jwt, OAuthParams } from '@/modules/auth/interface';
import { useDispatch, useSelector } from 'react-redux';
import { Loading } from '../components/ui/Loading';
import SignInFailedToast, {
  type SignInFailure,
} from '../components/SignInFailedToast';
import { errorMetadata, logger } from '../utils/logger';
import { parseQuery } from '../utils/misc';
import {
  reportGlobalError,
  clearGlobalNotification,
} from '../utils/globalNotificationStore';

export interface AuthContextValue {
  signInWithKeyCloak: () => void;
  goToLogin: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);
AuthContext.displayName = 'AuthContext';

export interface AuthProviderProps {
  children: React.ReactNode;
}

const UNPROTECTED_ROUTES = [
  '/',
  '/shared-data-products/[id]',
  '/shared/[id]',
  '/register',
  '/forgot-password',
  '/users/reset-password',
];

const isUnprotectedRoute = (pathname: string): boolean => {
  return UNPROTECTED_ROUTES.some((route) => {
    if (route.includes('[') && route.includes(']')) {
      const routePattern = route.replace(/\[.*?\]/g, '[^/]+');
      const regex = new RegExp(`^${routePattern}$`);
      return regex.test(pathname);
    }
    return route === pathname;
  });
};

// Keycloak sends the user back to the login page with the authorization code
// in the URL fragment. Anything else in the hash is not a sign-in attempt.
const readOAuthCallback = (): OAuthParams | null => {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.substring(1);
  if (!hash) return null;
  const params = parseQuery(hash) as Partial<OAuthParams>;
  return params.code ? (params as OAuthParams) : null;
};

// RTK Query statuses that mean no response arrived at all (the request was
// aborted, the connection dropped, or it timed out). Anything else is an
// answer from the backend, typically 401 when Keycloak refused the code.
const NETWORK_STATUSES = new Set<FetchBaseQueryError['status']>([
  'FETCH_ERROR',
  'TIMEOUT_ERROR',
]);

const exchangeFailureStatus = (
  error: unknown
): FetchBaseQueryError['status'] | undefined =>
  typeof error === 'object' && error !== null && 'status' in error
    ? (error as FetchBaseQueryError).status
    : undefined;

export const AuthProvider = ({ children }: AuthProviderProps): JSX.Element => {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const { refetch } = useMeQuery('', {
    skip: !isAuthenticated,
  });
  const dispatch = useDispatch();
  const [login, { isLoading }] = useLoginMutation();
  const router = useRouter();
  const oauthRef = useRef<OAuthParams | null>(null);
  const isLoginPage = router.pathname === '/';
  const { t } = useTranslation();
  // True from the very first render when we arrive with a code to exchange.
  // The mutation's own isLoading only starts after the first effect, which
  // would let the login page flash while the sign-in is still in flight.
  const [isExchangingCode, setIsExchangingCode] = useState(
    () => isLoginPage && readOAuthCallback() !== null
  );

  useEffect(() => {
    if (
      !isAuthenticated &&
      !isUnprotectedRoute(router.pathname) &&
      router.asPath !== '/'
    ) {
      router.push('/');
    } else if (isAuthenticated && router.asPath === '/') {
      router.push('/home');
    }
  }, [isAuthenticated, router]);

  const signInWithKeyCloak = () => {
    clearGlobalNotification();
    // Must match backend KEYCLOAK_REDIRECT_URI exactly; Keycloak rejects mismatched redirect_uri
    loginWithKeycloak(`${window.location.origin}/`).catch(() => {
      logger.error('Keycloak sign-in failed');
      reportGlobalError('auth-sign-in-error', t('login.signInFailed'));
    });
  };

  const goToLogin = () => {
    clearGlobalNotification();
    // prompt=login so a user who just reset their password lands on the form
    // rather than being waved through by the SSO session they arrived with.
    promptLoginWithKeycloak(
      `${window.location.origin}/`,
      (i18n.language || 'en').slice(0, 2)
    ).catch((error) => {
      logger.error('Keycloak sign-in failed', errorMetadata(error));
      reportGlobalError('auth-sign-in-error', t('login.signInFailed'));
    });
  };

  useEffect(() => {
    // Check if token is not expired
    if (isAuthenticated) {
      refetch();
    }
  }, [router.asPath, isAuthenticated, refetch]);

  useEffect(() => {
    const params = isLoginPage ? readOAuthCallback() : null;
    if (!oauthRef.current && params) {
      oauthRef.current = params;
      login(params)
        .unwrap()
        .then((payload) => {
          dispatch(
            setCredentials({
              permissions: payload.permissions,
              accessToken: payload.access_token,
              refreshToken: payload.refresh_token,
            })
          );

          // The language picked on the Keycloak login page reaches the app only
          // through the token's locale claim, so apply it before the first render.
          const { locale } = jwt_decode<Jwt>(payload.access_token);
          const language = languageFromLocaleClaim(locale);
          if (language) {
            i18n.changeLanguage(language);
            localStorage.setItem('language', language);
          }

          // keep the loading screen up until we are actually on /home
          return router.push('/home');
        })
        .catch((error) => {
          const status = exchangeFailureStatus(error);
          const failure: SignInFailure =
            status !== undefined && NETWORK_STATUSES.has(status)
              ? 'network'
              : 'rejected';
          logger.error('Keycloak sign-in failed', {
            ...errorMetadata(error),
            status,
          });
          // The user lands on the public page with nothing else telling them
          // the login failed, and may not have been watching when it did, so
          // this one stays until closed and offers a fresh Keycloak redirect.
          reportGlobalError(
            'auth-sign-in-error',
            <SignInFailedToast
              failure={failure}
              onRetry={signInWithKeyCloak}
            />,
            { sticky: true }
          );
          // the spent code must not stay in the URL where a reload replays it
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );
        })
        .finally(() => setIsExchangingCode(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading || isExchangingCode) {
    return <Loading />;
  }

  return (
    <AuthContext.Provider
      value={{
        signInWithKeyCloak,
        goToLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error(`useAuth must be used within an AuthProvider`);
  }
  return context;
};
