import Keycloak, { KeycloakInitOptions } from 'keycloak-js';
import { getPublicEnv } from '@/common/config/public-env';

let instance: Keycloak | null = null;
let initialized = false;

const requestedScope = (): string => 'openid';

const getKeycloak = (): Keycloak => {
  if (typeof window === 'undefined') {
    throw new Error('keycloak-js is browser-only and cannot run during SSR');
  }

  if (!instance) {
    const url = getPublicEnv('NEXT_PUBLIC_KEYCLOAK_URL');
    const realm = getPublicEnv('NEXT_PUBLIC_KEYCLOAK_REALM');
    const clientId = getPublicEnv('NEXT_PUBLIC_KEYCLOAK_CLIENT_ID');

    if (!url || !realm || !clientId) {
      const missing = [
        !url && 'NEXT_PUBLIC_KEYCLOAK_URL',
        !realm && 'NEXT_PUBLIC_KEYCLOAK_REALM',
        !clientId && 'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID',
      ].filter(Boolean);
      throw new Error(
        `Keycloak is not configured, missing: ${missing.join(', ')}`
      );
    }

    instance = new Keycloak({ url, realm, clientId });
  }

  return instance;
};

const initialize = async (options: KeycloakInitOptions): Promise<Keycloak> => {
  const keycloak = getKeycloak();
  if (initialized) {
    return keycloak;
  }

  try {
    initialized = true;
    await keycloak.init({
      checkLoginIframe: false,
      // The backend does the code exchange (auth/views.py) and sends no code_verifier, so PKCE must stay off
      pkceMethod: false,
      ...options,
    });
  } catch (error) {
    instance = null;
    initialized = false;
    throw error;
  }

  return keycloak;
};

export const loginWithKeycloak = async (redirectUri: string): Promise<void> => {
  if (initialized) {
    return getKeycloak().login({ redirectUri, scope: requestedScope() });
  }

  await initialize({
    onLoad: 'login-required',
    redirectUri,
    scope: requestedScope(),
  });
};

export const promptLoginWithKeycloak = async (
  redirectUri: string,
  locale?: string
): Promise<void> => {
  const keycloak = await initialize({});
  return keycloak.login({
    redirectUri,
    prompt: 'login',
    locale,
    scope: requestedScope(),
  });
};
