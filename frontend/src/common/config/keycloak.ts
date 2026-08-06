import Keycloak from 'keycloak-js';
import getConfig from 'next/config';

const { publicRuntimeConfig } = getConfig();

let instance: Keycloak | null = null;
let initialized = false;

const getKeycloak = (): Keycloak => {
  if (typeof window === 'undefined') {
    throw new Error('keycloak-js is browser-only and cannot run during SSR');
  }

  if (!instance) {
    instance = new Keycloak({
      url: publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_URL,
      realm: publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_REALM,
      clientId: publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID,
    });
  }

  return instance;
};


export const loginWithKeycloak = async (redirectUri: string): Promise<void> => {
  const keycloak = getKeycloak();
  if (initialized) {
    return keycloak.login({ redirectUri });
  }

  try {
    initialized = true;
    await keycloak.init({
      onLoad: 'login-required',
      redirectUri,
      checkLoginIframe: false,
      pkceMethod: false,
    });
  } catch (error) {
    // Allow a retry to re-run `init()`, since a failed one leaves the instance
    // without its OIDC endpoints and `login()` would fail too.
    initialized = false;
    throw error;
  }
};
