import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createElement } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';

export interface Breadcrumb {
  label: string;
  href?: string;
}

// Route segment → i18n key. When no match, we fall back to the raw segment
// (title-cased). Detail pages should override the last crumb with
// useSetLastBreadcrumb(item.name) to avoid showing an ID.
const SEGMENT_LABELS: Record<string, string> = {
  home: 'menu.home',
  'data-products': 'menu.dataProducts',
  'data-contracts': 'menu.dataContracts',
  pipelines: 'menu.pipelines',
  dashboards: 'menu.dashboards',
  charts: 'menu.charts',
  'access-requests': 'menu.accessRequests',
  accounts: 'menu.accounts',
  organizations: 'managementSidebarMenu.orgBtn',
  teams: 'managementSidebarMenu.teamsBtn',
  users: 'menu.accounts',
  myprofile: 'topbar.yourProfile',
};

interface BreadcrumbsContextValue {
  lastOverride: string | null;
  setLastOverride: (label: string | null) => void;
}

const BreadcrumbsContext = createContext<BreadcrumbsContextValue | null>(null);

export const BreadcrumbsProvider = ({ children }: { children: ReactNode }) => {
  const [lastOverride, setLastOverride] = useState<string | null>(null);
  const value = useMemo(
    () => ({ lastOverride, setLastOverride }),
    [lastOverride]
  );
  return createElement(BreadcrumbsContext.Provider, { value }, children);
};

const titleCase = (segment: string) =>
  segment
    .split('-')
    .map((word) =>
      word.length ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word
    )
    .join(' ');

/**
 * Returns the current breadcrumb trail, auto-derived from the route.
 * The last crumb can be overridden per-page via `useSetLastBreadcrumb`.
 */
export const useBreadcrumbs = (): Breadcrumb[] => {
  const router = useRouter();
  const { t } = useTranslation();
  const ctx = useContext(BreadcrumbsContext);
  const lastOverride = ctx?.lastOverride ?? null;

  return useMemo(() => {
    // asPath is more accurate than pathname for dynamic routes because it
    // reflects the actual URL. Strip query string / hash before splitting.
    const path = router.asPath.split('?')[0].split('#')[0];
    const rawSegments = path.split('/').filter(Boolean);

    // The Home crumb is always the first entry — matches the sidebar Home item
    // and gives users a clear "up" target.
    const crumbs: Breadcrumb[] = [
      { label: t('menu.home'), href: '/home/dashboard' },
    ];
    if (rawSegments.length === 0 || rawSegments[0] === 'home') {
      return crumbs;
    }

    rawSegments.forEach((segment, i) => {
      const href = '/' + rawSegments.slice(0, i + 1).join('/');
      const isLast = i === rawSegments.length - 1;

      let label: string;
      const i18nKey = SEGMENT_LABELS[segment];
      if (i18nKey) {
        const translated = t(i18nKey);
        // If the key is missing, i18next returns the key itself — fall back to
        // the title-cased segment so we never show `menu.foo` in the UI.
        label = translated === i18nKey ? titleCase(segment) : translated;
      } else {
        label = titleCase(segment);
      }

      // Detail routes (e.g. /data-products/[id]) show an ID in the URL — swap
      // in the caller-provided name if one has been registered.
      if (isLast && lastOverride) {
        label = lastOverride;
      }

      crumbs.push({ label, href: isLast ? undefined : href });
    });

    return crumbs;
  }, [router.asPath, lastOverride, t]);
};

/**
 * Detail pages call this once the item is loaded to replace the raw URL
 * segment (usually a UUID) with a human-readable name in the breadcrumbs.
 * Passing `null` restores the default label.
 */
export const useSetLastBreadcrumb = (label: string | null | undefined) => {
  const ctx = useContext(BreadcrumbsContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setLastOverride(label ?? null);
    return () => ctx.setLastOverride(null);
  }, [ctx, label]);
};
