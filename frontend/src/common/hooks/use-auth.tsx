import { useRouter } from 'next/router';

import React, { useEffect, useRef } from 'react';
import getConfig from 'next/config';
import keycloak from '@/common/config/keycloak';
import i18n from '@/i18n';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { loginWithKeycloak } from '@/common/config/keycloak';
import {
  selectIsAuthenticated,
  setCredentials,
  useLoginMutation,
  useMeQuery,
} from '@/modules/auth/auth';
import { OAuthParams } from '@/modules/auth/interface';
import { useDispatch, useSelector } from 'react-redux';
import { Loading } from '../components/ui/Loading';
import { parseQuery } from '../utils/misc';

const { publicRuntimeConfig } = getConfig();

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
    // Must match backend KEYCLOAK_REDIRECT_URI exactly; Keycloak rejects mismatched redirect_uri
    loginWithKeycloak(`${window.location.origin}/`).catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Keycloak sign-in failed', error);
      toast.error(t('login.signInFailed'), { position: 'top-right' });
    });
  };

  const goToLogin = () => {
    const base = (publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_URL ?? '').replace(
      /\/$/,
      ''
    );
    const realm = encodeURIComponent(
      publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_REALM ?? ''
    );
    const nonce = () =>
      `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

    const params = new URLSearchParams({
      client_id: publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID ?? '',
      redirect_uri: `${window.location.origin}/`,
      response_type: 'code',
      response_mode: 'fragment',
      scope: 'openid',
      state: nonce(),
      nonce: nonce(),
      prompt: 'login',
      kc_locale: (i18n.language || 'en').slice(0, 2),
    });

    window.location.assign(
      `${base}/realms/${realm}/protocol/openid-connect/auth?${params}`
    );
  };

  useEffect(() => {
    // Check if token is not expired
    if (isAuthenticated) {
      refetch();
    }
  }, [router.asPath, isAuthenticated]);

  useEffect(() => {
    const hash = window.location.hash.substring(1);
    if (!oauthRef.current && isLoginPage && hash) {
      const params = parseQuery(hash) as OAuthParams;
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

          router.push('/home');
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading) {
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
