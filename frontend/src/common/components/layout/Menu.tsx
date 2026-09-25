import React from 'react';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import {
  House,
  LayoutDashboard,
  BarChart2,
  Database,
  FileText,
  Workflow,
  Inbox,
  Users,
  Building2,
  UsersRound,
  Library,
  Globe,
  ShieldCheck,
  Layers,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useSelector } from 'react-redux';
import { selectMenuVisibility } from '@/common/redux/SidebarSlice';
import { isModuleEnabled } from '@/common/utils/modules';
import { isNavItemVisible } from '@/common/utils/navVisibility';
import branding from '@/common/config/branding';
import type { NavItemConfig } from '@/common/config/branding';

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
  Inbox,
  Users,
  Building2,
  UsersRound,
  Library,
  Globe,
  ShieldCheck,
};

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

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.user_data.role;

  const isVisible = (item: NavItemConfig) =>
    isNavItemVisible(item, {
      hasPermission,
      isUserInTeamOrOrg: !!isUserInTeamOrOrg,
      userRealmRole: userRealmRole ?? undefined,
      isModuleEnabled,
    });

  const filteredManagementLinks = branding.navigation
    .filter((item) => item.section === 'management')
    .filter(isVisible)
    .sort((a, b) => a.order - b.order);

  const showManagementSection = filteredManagementLinks.length > 0;

  const fromCatalog = router.query.from === 'catalog';
  const isLinkActive = (href: string) => {
    if (href === '/data-catalog' && fromCatalog) return true;
    if (href === '/data-products' && fromCatalog) return false;
    return router.pathname === href || router.pathname.startsWith(`${href}/`);
  };

  const isMenuVisible = useSelector(selectMenuVisibility);
  if (!isMenuVisible) return null;

  // Active state uses a subtle tinted background + primary text (instead of
  // full primary fill) so the sidebar stays quiet at a glance. The left
  // accent bar mirrors common navigation patterns and makes the current
  // section unmistakable when the sidebar is collapsed.
  // Active items get extra vertical padding so they read as a deliberate
  // "you are here" plate instead of a lightly-tinted background. Idle items
  // keep the tighter padding so the list stays scannable.
  const itemBase = (active: boolean, open: boolean) =>
    [
      'group relative flex items-center rounded-lg text-[13px] font-medium transition-all duration-150',
      open
        ? active
          ? 'gap-3 px-4 py-3'
          : 'gap-3 px-3 py-2.5'
        : active
          ? 'justify-center py-3'
          : 'justify-center py-2.5',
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

  const mainItems = branding.navigation
    .filter((item) => (item.section ?? 'main') === 'main')
    .filter(isVisible)
    .sort((a, b) => a.order - b.order);

  return (
    <nav className="px-3 py-6 space-y-10">
      {mainItems.length > 0 && (
        <div className="space-y-2">
          {mainItems.map((item) => {
            const active = isLinkActive(item.href);
            const Icon = NAV_ICONS[item.icon] ?? Layers;
            return (
              <Link key={item.key} href={item.href} passHref legacyBehavior>
                <a
                  className={itemBase(active, isOpen)}
                  title={isOpen ? undefined : t(item.title)}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  {activeAccent(active)}
                  <Icon
                    className={`w-[18px] h-[18px] flex-shrink-0 ${
                      active ? '' : 'text-gray-500 group-hover:text-gray-700'
                    }`}
                    strokeWidth={active ? 2.25 : 2}
                  />
                  {isOpen && <span className="truncate">{t(item.title)}</span>}
                </a>
              </Link>
            );
          })}
        </div>
      )}

      {showManagementSection && (
        <div className="space-y-2">
          {isOpen && (
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-gray-400 select-none">
              {t('managementSidebarMenu.managementBtn')}
            </p>
          )}
          {filteredManagementLinks.map((link) => {
            const active = isLinkActive(link.href);
            const LinkIcon = NAV_ICONS[link.icon] ?? Layers;
            return (
              <Link key={link.key} href={link.href} passHref legacyBehavior>
                <a
                  className={itemBase(active, isOpen)}
                  title={isOpen ? undefined : t(link.title)}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  {activeAccent(active)}
                  <LinkIcon
                    className={`w-[18px] h-[18px] flex-shrink-0 ${
                      active ? '' : 'text-gray-500 group-hover:text-gray-700'
                    }`}
                    strokeWidth={active ? 2.25 : 2}
                  />
                  {isOpen && <span className="truncate">{t(link.title)}</span>}
                </a>
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );
};
