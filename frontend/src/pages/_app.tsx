import { ToastContainer } from 'react-toastify';
import NextApp, { AppProps } from 'next/app';
import '@/common/styles/globals.css';
import 'react-toastify/dist/ReactToastify.css';
import { Provider } from 'react-redux';
import { store } from '@/common/redux/store';
import { ModalProvider } from '@/common/hooks/use-modal';
import dynamic from 'next/dynamic';
import { AuthProvider } from '@/common/hooks/use-auth';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import 'react-quill/dist/quill.snow.css';
import '@xyflow/react/dist/style.css';
import 'react-tooltip/dist/react-tooltip.css';
import { inter } from '@/lib/typography';
import { WebSocketProvider } from '../common/websocket/WebSocketProvider';
import { ComponentType, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useLazyHopInstancesCheckoutQuery } from '@/modules/pipeline/hop';
import { getHopCheckoutPollDelay } from '@/modules/pipeline/hop-polling';
import { SearchProvider } from '@/common/contexts/SearchContext';
import { ErrorBoundary } from '@/common/components/ErrorBoundary';
import { ServerUnavailableOverlay } from '@/common/components/ServerUnavailableOverlay';
import { BreadcrumbsProvider } from '@/common/hooks/use-breadcrumbs';
import { logger } from '@/common/utils/logger';

function HopInstancesPoller() {
  // please note that this polling does not affect the system or perform any harmful actions
  // it only checks whether the logged in user has a running hop instance (docker container)
  // the process follows a queue and specific conditions, for more details please refer to the documentation ...
  const [checkoutHopInstances] = useLazyHopInstancesCheckoutQuery();

  useEffect(() => {
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;

    const poll = async () => {
      try {
        const data = await checkoutHopInstances().unwrap();
        consecutiveFailures = 0;
        logger.debug('Hop instance poll completed', {
          hasData: Boolean(data),
        });
      } catch {
        consecutiveFailures += 1;
      }

      if (!cancelled) {
        timeout = setTimeout(
          () => void poll(),
          getHopCheckoutPollDelay(consecutiveFailures)
        );
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timeout !== undefined) clearTimeout(timeout);
    };
  }, [checkoutHopInstances]);

  return null;
}

function LanguageFromQuery() {
  // The Keycloak login page appends ?lang= to its forgot-password link, and the
  // reset email appends it to the reset link, so a language chosen outside the
  // app carries into it instead of the page opening in English.
  const router = useRouter();

  useEffect(() => {
    if (!router.isReady) return;

    const raw = Array.isArray(router.query.lang)
      ? router.query.lang[0]
      : router.query.lang;
    if (!raw) return;

    const lang = raw.slice(0, 2).toLowerCase();
    const supported = Object.keys(i18n.options.resources ?? {});
    if (!supported.includes(lang) || i18n.language === lang) return;

    i18n.changeLanguage(lang);
    localStorage.setItem('language', lang);
  }, [router.isReady, router.query.lang]);

  return null;
}

function CsrApp({ Component, pageProps }: AppProps) {
  // ErrorBoundary wraps the whole tree — providers, the Hop poller and the
  // toast container included — so a render failure anywhere (e.g. a malformed
  // poll response or a provider throwing) shows the fallback instead of a blank
  // page. The fallback reads the shared i18n instance directly, so it does not
  // need to sit under I18nextProvider.
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <SearchProvider>
          <ModalProvider>
            <AuthProvider>
              <I18nextProvider i18n={i18n}>
                <ServerUnavailableOverlay />
                <WebSocketProvider>
                  <BreadcrumbsProvider>
                    <LanguageFromQuery />
                    <HopInstancesPoller />
                    <div className={inter.className}>
                      <Component {...pageProps} />
                    </div>
                  </BreadcrumbsProvider>
                </WebSocketProvider>
              </I18nextProvider>
              <ToastContainer />
            </AuthProvider>
          </ModalProvider>
        </SearchProvider>
      </Provider>
    </ErrorBoundary>
  );
}

// We are disabling the SSR for the whole app since the rendering
// depends mainly on the current user status (logged in or not)
// Since the user token is stored in the browser local storage, the CSR / SSR rendering
// will be different.
//
// See more info here: https://nextjs.org/docs/messages/react-hydration-error
const App = dynamic(async () => CsrApp, {
  ssr: false,
}) as ComponentType<AppProps> & {
  getInitialProps?: typeof NextApp.getInitialProps;
};

// Renders every page per request instead of once at build time (Next's
// "automatic static optimization"). The build does not know which deployment
// it is for: _document.tsx writes that deployment's configuration and brand
// into the page from the server's environment (public-env.ts). The app itself
// still renders only in the browser, so the server renders just the document.
App.getInitialProps = NextApp.getInitialProps;

export default App;
