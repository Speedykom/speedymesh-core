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
export const SEGMENT_LABELS: Record<string, string> = {
  home: 'menu.home',
  'data-catalog': 'menu.dataCatalog',
  discover: 'menu.discover',
  dataspace: 'menu.dataspace',
  'process-chains': 'menu.processChains',
  'data-products': 'menu.dataProducts',
  'data-contracts': 'menu.dataContracts',
  pipelines: 'menu.pipelines',
  connections: 'menu.connections',
  dashboards: 'menu.dashboards',
  charts: 'menu.charts',
  'access-requests': 'menu.accessRequests',
  accounts: 'menu.accounts',
  organizations: 'managementSidebarMenu.orgBtn',
  teams: 'managementSidebarMenu.teamsBtn',
  'my-profile': 'topbar.yourProfile',
  'sovereign-tenants': 'managementSidebarMenu.tenantsBtn',
  search: 'search.title',
  'my-requests': 'dataspace.tabs.requestsSent',
  publications: 'dataspace.tabs.myShares',
  'team-approvals': 'dataspace.tabs.teamApprovals',
  approvals: 'dataspace.tabs.approvals',
  'requests-received': 'dataspace.tabs.requestsReceived',
  transfers: 'dataspace.tabs.transfers',
  audit: 'dataspace.tabs.audit',
  'audit-trail': 'menu.auditTrail',
};

interface BreadcrumbsContextValue {
  lastOverride: string | null;
  setLastOverride: (label: string | null) => void;
  tabLabel: string | null;
  setTabLabel: (label: string | null) => void;
  middleOverride: Breadcrumb[] | null;
  setMiddleOverride: (crumbs: Breadcrumb[] | null) => void;
}

const BreadcrumbsContext = createContext<BreadcrumbsContextValue | null>(null);

export const BreadcrumbsProvider = ({ children }: { children: ReactNode }) => {
  const [lastOverride, setLastOverride] = useState<string | null>(null);
  const [tabLabel, setTabLabel] = useState<string | null>(null);
  const [middleOverride, setMiddleOverride] = useState<Breadcrumb[] | null>(
    null
  );
  const value = useMemo(
    () => ({
      lastOverride,
      setLastOverride,
      tabLabel,
      setTabLabel,
      middleOverride,
      setMiddleOverride,
    }),
    [lastOverride, tabLabel, middleOverride]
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
  const tabLabel = ctx?.tabLabel ?? null;
  const middleOverride = ctx?.middleOverride ?? null;

  return useMemo(() => {
    // asPath is more accurate than pathname for dynamic routes because it
    // reflects the actual URL. Strip query string / hash before splitting.
    const path = router.asPath.split('?')[0].split('#')[0];
    const rawSegments = path.split('/').filter(Boolean);
    // The route pattern says which segments are names from the URL rather
    // than sections: /pipelines/[name] must show a pipeline called "discover"
    // as itself, not as the Discover page. A catch-all covers the rest.
    const routeSegments = (router.pathname ?? '').split('/').filter(Boolean);
    const firstCatchAll = routeSegments.findIndex(
      (s) => s.startsWith('[...') || s.startsWith('[[...')
    );
    const isDynamic = (i: number) =>
      (firstCatchAll !== -1 && i >= firstCatchAll) ||
      Boolean(routeSegments[i]?.startsWith('['));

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
      const i18nKey = isDynamic(i) ? undefined : SEGMENT_LABELS[segment];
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

      // A tab crumb follows the last segment, so that one stays a link.
      crumbs.push({ label, href: isLast && !tabLabel ? undefined : href });
    });

    // A page reached from several places can replace the steps between Home and
    // its own crumb, so the trail names where the user came from instead of the
    // route's own section.
    if (middleOverride && crumbs.length > 2) {
      crumbs.splice(1, crumbs.length - 2, ...middleOverride);
    }

    if (tabLabel) crumbs.push({ label: tabLabel });

    return crumbs;
  }, [
    router.asPath,
    router.pathname,
    lastOverride,
    tabLabel,
    middleOverride,
    t,
  ]);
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

/**
 * Pages whose route is a section root with its own tab bar call this to add the
 * active tab as a final crumb, e.g. Home > Dataspace > Publications. The tab's
 * name can depend on who is reading, which the route alone cannot express.
 * Passing `null` removes it.
 */
export const useSetTabBreadcrumb = (label: string | null | undefined) => {
  const ctx = useContext(BreadcrumbsContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setTabLabel(label ?? null);
    return () => ctx.setTabLabel(null);
  }, [ctx, label]);
};

/**
 * Replaces the breadcrumb steps between Home and the page's own (last) crumb.
 * Pass `[]` for none, or `null` to keep the route-derived steps. `crumbs` can be
 * a new array on every render: it is only re-applied when its content changes.
 */
export const useSetBreadcrumbMiddle = (crumbs: Breadcrumb[] | null) => {
  const ctx = useContext(BreadcrumbsContext);
  const key = crumbs
    ? JSON.stringify(crumbs.map((crumb) => [crumb.label, crumb.href]))
    : null;
  useEffect(() => {
    if (!ctx) return;
    ctx.setMiddleOverride(
      key
        ? (JSON.parse(key) as [string, string | null][]).map(
            ([label, href]) => ({ label, href: href ?? undefined })
          )
        : null
    );
    return () => ctx.setMiddleOverride(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.setMiddleOverride, key]);
};
