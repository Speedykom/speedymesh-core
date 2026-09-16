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
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useSelector } from 'react-redux';
import { selectMenuVisibility } from '@/common/redux/SidebarSlice';
import { isModuleEnabled, type FeatureModule } from '@/common/utils/modules';

interface MenuItem {
  title: string;
  href: string;
  icon: LucideIcon;
  scope: string;
  requiresMembership?: boolean;
  deniedRole?: string[];
  module?: FeatureModule;
}

// Icons here mirror the EmptyState icon used on each destination page so the
// sidebar entry and the empty state stay visually consistent (e.g. Workflow
// on Pipelines, Inbox on Access Requests).
export const MenuData: { name: string; items: MenuItem[] }[] = [
  {
    name: 'dashboard',
    items: [
      {
        title: 'home',
        href: '/home/dashboard',
        icon: House,
        scope: '',
      },
      {
        title: 'dashboards',
        href: '/dashboards',
        icon: LayoutDashboard,
        scope: 'dashboard:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
        module: 'dashboards',
      },
      {
        title: 'charts',
        href: '/charts',
        icon: BarChart2,
        scope: 'chart:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
        module: 'charts',
      },
      {
        title: 'dataCatalog',
        href: '/data-catalog',
        icon: Library,
        scope: 'data-product:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
      },
      {
        title: 'dataProducts',
        href: '/data-products',
        icon: Database,
        scope: 'data-product:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
        module: 'data-products',
      },
      {
        title: 'dataspace',
        href: '/dataspace',
        icon: Globe,
        scope: '',
        requiresMembership: true,
        module: 'dataspace',
      },
      {
        title: 'dataContracts',
        href: '/data-contracts',
        icon: FileText,
        scope: 'data-contract:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
        module: 'data-contracts',
      },
      {
        title: 'pipelines',
        href: '/pipelines',
        icon: Workflow,
        scope: 'pipeline:read',
        deniedRole: ['super_admin', 'organization_admin'],
        module: 'pipelines',
      },
      {
        title: 'accessRequests',
        href: '/access-requests',
        icon: Inbox,
        scope: '',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
        module: 'access-requests',
      },
    ],
  },
];

interface IManagementLinks {
  href: string;
  text: string;
  scope: string;
  allowedRole?: string[];
  icon: LucideIcon;
}

const ManagementLinks: Array<IManagementLinks> = [
  {
    href: '/accounts',
    text: 'menu.accounts',
    scope: '',
    allowedRole: ['super_admin', 'organization_admin', 'team_admin'],
    icon: Users,
  },
  {
    href: '/organizations',
    text: 'managementSidebarMenu.orgBtn',
    scope: 'organization:read',
    allowedRole: ['super_admin'],
    icon: Building2,
  },
  {
    href: '/organizations/teams',
    text: 'managementSidebarMenu.teamsBtn',
    scope: 'team:read',
    allowedRole: ['organization_admin'],
    icon: UsersRound,
  },
  {
    href: '/admin/tenants',
    text: 'managementSidebarMenu.tenantsBtn',
    scope: '',
    allowedRole: ['super_admin'],
    icon: ShieldCheck,
  },
];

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

  const filteredManagementLinks = ManagementLinks.filter(
    (link) =>
      (link.scope === '' || hasPermission(link.scope)) &&
      (!link.allowedRole || link.allowedRole.includes(userRealmRole || ''))
  );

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

  return (
    <nav className="px-3 py-6 space-y-10">
      {MenuData.map((group) => {
        const visibleItems = group.items.filter(
          ({ scope, requiresMembership, deniedRole, module }: MenuItem) =>
            (scope === '' || hasPermission(scope)) &&
            (!requiresMembership || isUserInTeamOrOrg) &&
            (!deniedRole || !deniedRole.includes(userRealmRole || '')) &&
            (!module || isModuleEnabled(module))
        );
        if (visibleItems.length === 0) return null;

        return (
          <div key={group.name} className="space-y-2">
            {visibleItems.map((item) => {
              const active = isLinkActive(item.href);
              const Icon = item.icon;
              return (
                <Link key={item.title} href={item.href} passHref legacyBehavior>
                  <a
                    className={itemBase(active, isOpen)}
                    title={isOpen ? undefined : t(`menu.${item.title}`)}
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
                    {isOpen && (
                      <span className="truncate">
                        {t(`menu.${item.title}`)}
                      </span>
                    )}
                  </a>
                </Link>
              );
            })}
          </div>
        );
      })}

      {showManagementSection && (
        <div className="space-y-2">
          {isOpen && (
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-gray-400 select-none">
              {t('managementSidebarMenu.managementBtn')}
            </p>
          )}
          {filteredManagementLinks.map((link, i) => {
            const active = isLinkActive(link.href);
            const LinkIcon = link.icon;
            return (
              <Link key={i} href={link.href} passHref legacyBehavior>
                <a
                  className={itemBase(active, isOpen)}
                  title={isOpen ? undefined : t(link.text)}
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
                  {isOpen && <span className="truncate">{t(link.text)}</span>}
                </a>
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );
};
