import { NextPageContext } from 'next';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { ErrorState } from '@/common/components/ui/ErrorState';

interface ErrorPageProps {
  statusCode?: number;
}

function ErrorPage({ statusCode }: ErrorPageProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const isNotFound = statusCode === 404;

  const handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleHome = () => {
    router.push('/');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-tremor-background-muted">
      <ErrorState
        title={isNotFound ? t('errorPage.notFoundTitle') : t('errorPage.title')}
        description={
          isNotFound
            ? t('errorPage.notFoundDescription')
            : t('errorPage.description')
        }
        onRetry={isNotFound ? undefined : handleReload}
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
