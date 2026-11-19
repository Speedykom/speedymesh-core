import Link from 'next/link';
import { Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavVisibilityContext } from '@/common/hooks/use-nav-visibility';
import { pickQuickLinks } from '@/common/utils/navVisibility';
import { NAV_ICONS } from '@/common/components/layout/navIcons';
import branding from '@/common/config/branding';

/**
 * A few places to go from the not-found page: the first items of the sidebar
 * this person can actually open, chosen by the sidebar's own visibility rule so
 * a link never leads to another dead end. Shows nothing when there are none
 * (for example before sign-in).
 */
export const NotFoundLinks = () => {
  const { t } = useTranslation();
  const links = pickQuickLinks(branding.navigation, useNavVisibilityContext());
  if (links.length === 0) return null;

  return (
    <nav aria-label={t('errorPage.quickLinksTitle')} className="mt-8">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-gray-500">
        {t('errorPage.quickLinksTitle')}
      </p>
      <ul className="mt-4 flex flex-wrap justify-center gap-2">
        {links.map((item) => {
          const Icon = NAV_ICONS[item.icon] ?? Layers;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-primary/40 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(item.title)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
