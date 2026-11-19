import { NextPageContext } from 'next';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { NotFound } from '@/common/components/ui/NotFound';

interface ErrorPageProps {
  statusCode?: number;
}

function ErrorPage({ statusCode }: ErrorPageProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleHome = () => {
    router.push('/');
  };

  if (statusCode === 404) return <NotFound />;

  return (
    <div className="min-h-screen flex items-center justify-center bg-tremor-background-muted">
      <ErrorState
        title={t('errorPage.title')}
        description={t('errorPage.description')}
        onRetry={handleReload}
        retryLabel={t('errorPage.reload')}
        onHome={handleHome}
        homeLabel={t('errorPage.home')}
      />
    </div>
  );
}

ErrorPage.getInitialProps = ({ res, err }: NextPageContext) => {
  const statusCode = res?.statusCode ?? (err as any)?.statusCode ?? 404;
  return { statusCode };
};

export default ErrorPage;
