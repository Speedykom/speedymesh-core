import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { useSelector } from 'react-redux';
import { Home } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import { NotFoundLinks } from '@/common/components/ui/NotFoundLinks';
import { selectIsAuthenticated } from '@/modules/auth/auth';

/**
 * The one "page not found" screen. It is shown for an address that does not
 * exist and for anything that is not there for this person (a section that is
 * switched off, an organization outside a dataspace, a role a page does not
 * open), so they all read the same. "Go to home" rather than "Go back": back
 * can lead straight to the page that sent them here. Around it, a way forward:
 * a few links they can open, and the address that did not resolve.
 */
export const NotFound = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const isAuthenticated = useSelector(selectIsAuthenticated);

  const asked = (router.asPath ?? '').split(/[?#]/)[0];

  return (
    <div className="w-full min-h-screen flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-xl text-center flex flex-col items-center">
        <p
          aria-label="404"
          className="text-8xl sm:text-9xl font-bold leading-none tracking-tight text-transparent select-none"
          style={{ WebkitTextStroke: '1px rgb(var(--color-primary-500))' }}
        >
          404
        </p>

        <h1 className="mt-6 text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">
          {t('errorPage.notFoundTitle')}
        </h1>

        <p className="mt-3 max-w-md text-base leading-relaxed text-gray-600">
          {t('errorPage.notFoundDescription')}
        </p>

        {asked && asked !== '/' && (
          <code
            data-testid="not-found-address"
            className="mt-4 max-w-full truncate rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm text-gray-600"
          >
            {asked}
          </code>
        )}

        <Button
          variant="primary"
          size="lg"
          icon={Home}
          // Straight to the home page when signed in: through "/" they would see
          // the landing page for a moment before being sent on.
          onClick={() => router.push(isAuthenticated ? '/home' : '/')}
          className="mt-6 w-full sm:w-auto"
        >
          {t('errorPage.home')}
        </Button>

        <NotFoundLinks />

        <p className="mt-10 text-xs text-gray-500">
          {t('errorPage.adminNote')}
        </p>
      </div>
    </div>
  );
};
