import { ToastContainer } from 'react-toastify';
import { AppProps } from 'next/app';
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
import { inter } from '@/lib/typography';
import { WebSocketProvider } from '../common/websocket/WebSocketProvider';
import { useEffect } from 'react';
import { useHopInstancesCheckoutQuery } from '@/modules/pipeline/hop';
import { SearchProvider } from '@/common/contexts/SearchContext';
import { ErrorBoundary } from '@/common/components/ErrorBoundary';
import { BreadcrumbsProvider } from '@/common/hooks/use-breadcrumbs';

function HopInstancesPoller() {
  // please note that this polling does not affect the system or perform any harmful actions
  // it only checks whether the logged in user has a running hop instance (docker container)
  // the process follows a queue and specific conditions, for more details please refer to the documentation ...
  const { data, refetch } = useHopInstancesCheckoutQuery();

  useEffect(() => {
    const interval = setInterval(() => {
      refetch();
    }, 15000);

    return () => clearInterval(interval);
  }, [refetch]);

  useEffect(() => {
    // eslint-disable-next-line no-console
    console.log(data);
  }, [data]);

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
                <WebSocketProvider>
                  <BreadcrumbsProvider>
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
const App = dynamic(async () => CsrApp, { ssr: false });

export default App;
