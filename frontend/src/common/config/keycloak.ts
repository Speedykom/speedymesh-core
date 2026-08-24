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
    const url = publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_URL;
    const realm = publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_REALM;
    const clientId = publicRuntimeConfig.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID;

    const missing = [
      !url && 'NEXT_PUBLIC_KEYCLOAK_URL',
      !realm && 'NEXT_PUBLIC_KEYCLOAK_REALM',
      !clientId && 'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID',
    ].filter(Boolean);

    if (missing.length > 0) {
      throw new Error(
        `Keycloak is not configured, missing: ${missing.join(', ')}`
      );
    }

    instance = new Keycloak({ url, realm, clientId });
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
      // The backend does the code exchange (auth/views.py) and sends no code_verifier, so PKCE must stay off
      pkceMethod: false,
    });
  } catch (error) {
    instance = null;
    initialized = false;
    throw error;
  }
};
