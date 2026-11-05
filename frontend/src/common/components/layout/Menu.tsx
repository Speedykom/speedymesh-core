import React, { Fragment } from 'react';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import {
  House,
  LayoutDashboard,
  BarChart2,
  Database,
  FileText,
  Workflow,
  Plug,
  Inbox,
  Users,
  Building2,
  UsersRound,
  Library,
  Globe,
  ShieldCheck,
  Search,
  Send,
  Package,
  CheckSquare,
  ClipboardCheck,
  ScrollText,
  Layers,
  Compass,
  BrainCircuit,
  ExternalLink,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useRouter } from 'next/router';
import { useBadgeCounts } from '@/common/hooks/use-badge-counts';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useSelector } from 'react-redux';
import { selectMenuVisibility } from '@/common/redux/SidebarSlice';
import { isModuleEnabled } from '@/common/utils/modules';
import { isNavItemVisible } from '@/common/utils/navVisibility';
import { adhmatLaunchUrl } from '@/common/utils/adhmat-launch-url';
import { getPublicEnv } from '@/common/config/public-env';
import branding from '@/common/config/branding';
import type { NavItemConfig } from '@/common/config/branding';
import { useDataspaceRoles } from '@/modules/dataspace/hooks';
import {
  dataspaceAccess,
  dataspaceNavListed,
  realmRolesFrom,
} from '@/modules/dataspace/roles';

// Allowlist of icons a theme's navigation[].icon may reference by name —
// keeps config.json declarative without letting it import arbitrary
// components. Add to this list as new nav-item icons are needed. Mirrors
// CARD_ICONS in WorkspaceLandingPage.tsx.
const NAV_ICONS: Record<string, LucideIcon> = {
  House,
  LayoutDashboard,
  BarChart2,
  Database,
  FileText,
  Workflow,
  Plug,
  Inbox,
  Users,
  Building2,
  UsersRound,
  Library,
  Globe,
  ShieldCheck,
  BrainCircuit,
  Search,
  Send,
  Package,
  CheckSquare,
  ClipboardCheck,
  ScrollText,
  Compass,
};

// Keeps the current page visible when a long sidebar (e.g. the mobile drawer)
// opens scrolled to the top. Module-level so React only calls it when a link
// becomes active, not on every render.
const scrollIntoViewIfNeeded = (el: HTMLElement | null) =>
  el?.scrollIntoView({ block: 'nearest' });

export const SideNavLinks = ({
  isOpen,
  onNavigate,
}: {
  isOpen: boolean;
  /** Called when a link is clicked, e.g. to close the mobile drawer on navigation. */
  onNavigate?: () => void;
}) => {
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  const router = useRouter();

  const { data: userData } = useMeQuery('');
  const isUserInTeamOrOrg = userData?.team_org_membership;

  const {
    data: roleData,
    error: roleError,
    isLoading: isRoleLoading,
  } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.user_data.role;
  const realmRoles = realmRolesFrom({
    realmRoles: roleData?.user_data.realm_roles,
    error: roleError,
  });

  // The Dataspace workspace (any /dataspace route) gets its own sidebar,
  // built from the 'dataspace' navigation section instead of main +
  // management. Derived from the route, like the switcher in SideBar.tsx.
  const inDataspace =
    router.pathname === '/dataspace' ||
    router.pathname.startsWith('/dataspace/');
  const dataspaceRoles = useDataspaceRoles();
  const dataspaceAccessState = dataspaceAccess(dataspaceRoles);

  const isVisible = (item: NavItemConfig) =>
    isNavItemVisible(item, {
      hasPermission,
      isUserInTeamOrOrg: !!isUserInTeamOrOrg,
      userRealmRole: userRealmRole ?? undefined,
      isRoleLoading,
      realmRoles,
      isModuleEnabled,
    });

  // Main links first, then management, so management reads as the last
  // group of the same list.
  const sortedNav = (section: string) =>
    branding.navigation
      .filter((item) => (item.section ?? 'main') === section)
      .filter(isVisible)
      .sort((a, b) => a.order - b.order);
  const mainItems = [...sortedNav('main'), ...sortedNav('management')];

  // Only asked for when a link that carries a badge is shown, and never in
  // the Dataspace sidebar.
  const showsBadge = !inDataspace && mainItems.some((i) => i.badge);
  const newCounts = useBadgeCounts(!showsBadge);
  const badgeCounts: Record<string, number> = {
    accessRequests:
      newCounts.access_requests.received + newCounts.access_requests.mine,
    dataProducts:
      newCounts.data_products.team + newCounts.data_products.granted,
    dataContracts: newCounts.data_contracts.granted,
  };

  const fromCatalog = router.query.from === 'catalog';
  // `exact` is for a section's root link (e.g. Dataspace Overview at
  // /dataspace), which would otherwise stay active on every nested page.
  const isLinkActive = (href: string, exact = false) => {
    if (href === '/data-catalog' && fromCatalog) return true;
    if (href === '/data-products' && fromCatalog) return false;
    if (exact) return router.pathname === href;
    return router.pathname === href || router.pathname.startsWith(`${href}/`);
  };

  const isMenuVisible = useSelector(selectMenuVisibility);
  if (!isMenuVisible) return null;

  // Active state uses a subtle tinted background + primary text (instead of
  // full primary fill) so the sidebar stays quiet at a glance. The left
  // accent bar mirrors common navigation patterns and makes the current
  // section unmistakable when the sidebar is collapsed.
  const itemBase = (active: boolean, open: boolean) =>
    [
      'group relative flex items-center rounded-lg text-[13px] font-medium transition-all duration-150',
      // Same size active or not, so the list doesn't shift on navigation.
      open ? 'gap-3 px-3 py-2.5' : 'justify-center py-2.5',
      active
        ? 'bg-primary/10 text-primary shadow-sm'
        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
    ].join(' ');

  const activeAccent = (active: boolean) =>
    active ? (
      <span
        className="nav-active-accent absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-primary"
        aria-hidden="true"
      />
    ) : null;

  // Shared by the main and Dataspace sidebars: a link per item, with a
  // heading (or, when narrow, a divider) wherever a new group starts.
  const renderItems = (items: NavItemConfig[]) => {
    const activeGroup = items.find((item) =>
      isLinkActive(item.href, item.exact)
    )?.group;
    return items.map((item, index) => {
      const active = isLinkActive(item.href, item.exact);
      const Icon = NAV_ICONS[item.icon] ?? Layers;
      const badgeCount = item.badge ? (badgeCounts[item.badge] ?? 0) : 0;
      const badgeText = badgeCount > 99 ? '99+' : String(badgeCount);
      const startsGroup =
        !!item.group && item.group !== items[index - 1]?.group;
      return (
        <Fragment key={item.key}>
          {startsGroup &&
            (isOpen ? (
              <p
                className={`px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest select-none ${
                  item.group === activeGroup ? 'text-gray-800' : 'text-gray-500'
                } ${index > 0 ? 'pt-4' : ''}`}
              >
                {t(item.group as string)}
              </p>
            ) : (
              <hr className="mx-3 my-3 border-gray-300" aria-hidden="true" />
            ))}
          <Link href={item.href} passHref legacyBehavior>
            <a
              ref={active ? scrollIntoViewIfNeeded : undefined}
              className={itemBase(active, isOpen)}
              title={isOpen ? undefined : t(item.title)}
              aria-current={active ? 'page' : undefined}
              onClick={onNavigate}
              data-testid={`nav${item.href.replace(/\//g, '-')}`}
            >
              {activeAccent(active)}
              <Icon
                className={`w-[18px] h-[18px] flex-shrink-0 ${
                  active ? '' : 'text-gray-500 group-hover:text-gray-700'
                }`}
                strokeWidth={active ? 2.25 : 2}
              />
              {isOpen && <span className="truncate">{t(item.title)}</span>}
              {badgeCount > 0 && (
                <motion.span
                  // Re-keyed on the count so the badge pops each time it changes.
                  key={badgeCount}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                  className={
                    isOpen
                      ? 'ml-auto inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-white ring-[3px] ring-primary/25'
                      : 'absolute right-1.5 top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-white ring-[3px] ring-primary/25'
                  }
                  title={t('menu.newItems', { count: badgeCount })}
                >
                  {badgeText}
                  <span className="sr-only">
                    {' '}
                    {t('menu.newItems', { count: badgeCount })}
                  </span>
                </motion.span>
              )}
            </a>
          </Link>
        </Fragment>
      );
    });
  };

  if (inDataspace) {
    // Someone the section is hidden from (no dataspace role, or an organization
    // outside a dataspace) sees no links, only the note below.
    const dataspaceItems = dataspaceNavListed(dataspaceAccessState)
      ? sortedNav('dataspace')
      : [];
    return (
      <nav className="px-3 py-6 space-y-10">
        <div className="space-y-2">
          {isOpen && dataspaceItems.length === 0 && (
            <p className="px-3 text-[12px] leading-relaxed text-gray-500">
              {dataspaceRoles.suspended
                ? t('menu.dataspaceSuspended')
                : t('menu.noDataspaceAccess')}
            </p>
          )}
          {renderItems(dataspaceItems)}
        </div>
      </nav>
    );
  }

  // External apps open in their own tab and check access themselves; the
  // entry is a convenience, not a grant (SPEED-1623).
  const adhmatUrl = adhmatLaunchUrl(
    getPublicEnv('NEXT_PUBLIC_ADHMAT_ENABLED'),
    getPublicEnv('NEXT_PUBLIC_ADHMAT_URL')
  );

  return (
    <nav className="px-3 py-6 space-y-10">
      {mainItems.length > 0 && (
        <div className="space-y-2">{renderItems(mainItems)}</div>
      )}
      {adhmatUrl && (
        <div className="space-y-2">
          {isOpen ? (
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest select-none text-gray-500">
              {t('menu.groups.apps')}
            </p>
          ) : (
            <hr className="mx-3 my-3 border-gray-300" aria-hidden="true" />
          )}
          <a
            href={adhmatUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={itemBase(false, isOpen)}
            title={isOpen ? undefined : t('menu.adhmat')}
            aria-label={`${t('menu.adhmat')} (${t('menu.opensInNewTab')})`}
            onClick={onNavigate}
            data-testid="nav-adhmat"
          >
            <ClipboardCheck
              className="w-[18px] h-[18px] flex-shrink-0 text-gray-500 group-hover:text-gray-700"
              strokeWidth={2}
            />
            {isOpen && (
              <>
                <span className="truncate">{t('menu.adhmat')}</span>
                <ExternalLink
                  className="ml-auto w-3.5 h-3.5 flex-shrink-0 text-gray-400"
                  aria-hidden="true"
                />
              </>
            )}
          </a>
        </div>
      )}
    </nav>
  );
};
