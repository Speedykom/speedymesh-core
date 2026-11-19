import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { useBreadcrumbs } from '@/common/hooks/use-breadcrumbs';
import { useTranslation } from 'react-i18next';

export default function Breadcrumbs() {
  const { t } = useTranslation();
  const crumbs = useBreadcrumbs();

  return (
    <nav
      aria-label={t('shared.breadcrumb')}
      className="flex items-center min-w-0 text-sm"
    >
      <ol className="flex items-center min-w-0 gap-1.5 text-gray-500">
        {crumbs.map((crumb, i) => {
          const isLast = i === crumbs.length - 1;
          return (
            <Fragment key={`${crumb.label}-${i}`}>
              {i > 0 && (
                <ChevronRight
                  className="h-4 w-4 flex-shrink-0 text-gray-300"
                  aria-hidden="true"
                />
              )}
              <li className="min-w-0">
                {isLast || !crumb.href ? (
                  <span
                    className="block truncate font-medium text-gray-800"
                    aria-current={isLast ? 'page' : undefined}
                    title={crumb.label}
                  >
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="block truncate rounded-md px-1 py-0.5 hover:text-primary hover:bg-gray-50 transition-colors"
                    title={crumb.label}
                  >
                    {crumb.label}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
