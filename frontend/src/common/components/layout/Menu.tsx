import React from 'react';
import type { AnimationControls } from 'framer-motion';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import {
  House,
  LayoutDashboard,
  BarChart2,
  Database,
  FileText,
  ChartColumn,
  Users,
  Building2,
  UsersRound,
  Globe,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useSelector } from 'react-redux';
import { selectMenuVisibility } from '@/common/redux/SidebarSlice';

const ICON_MAP: Record<string, LucideIcon> = {
  '/speedymesh/home.png': House,
  '/speedymesh/graph.png': LayoutDashboard,
  '/speedymesh/chart.png': BarChart2,
  '/speedymesh/mdi.png': Database,
  '/speedymesh/tasks.png': FileText,
  '/speedymesh/flow.png': ChartColumn,
  '/speedymesh/user.png': Users,
  '/speedymesh/catalog.png': Globe,
};

interface MenuProps {
  controlstextopacity?: AnimationControls;
  controlstext?: AnimationControls;
  isOpen: boolean;
}

export const MenuData = [
  {
    name: 'dashboard',
    items: [
      {
        title: 'home',
        href: '/home',
        icon: '/speedymesh/home.png',
        scope: '',
      },
      {
        title: 'dashboards',
        href: '/dashboards',
        icon: '/speedymesh/graph.png',
        scope: 'dashboard:read',
        requiresMembership: true,
      },
      {
        title: 'charts',
        href: '/charts',
        icon: '/speedymesh/chart.png',
        scope: 'chart:read',
        requiresMembership: true,
      },
      {
        title: 'dataCatalog',
        href: '/data-catalog',
        icon: '/speedymesh/catalog.png',
        scope: 'data-product:read',
        requiresMembership: true,
      },
      {
        title: 'dataProducts',
        href: '/data-products',
        icon: '/speedymesh/mdi.png',
        scope: 'data-product:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
      },
      {
        title: 'dataContracts',
        href: '/data-contracts',
        icon: '/speedymesh/tasks.png',
        scope: 'data-contract:read',
        requiresMembership: true,
        deniedRole: ['organization_admin'],
      },
      {
        title: 'pipelines',
        href: '/pipelines',
        icon: '/speedymesh/flow.png',
        scope: 'pipeline:read',
        deniedRole: ['super_admin', 'organization_admin'],
      },
      {
        title: 'accessRequests',
        href: '/access-requests',
        icon: '/speedymesh/tasks.png',
        scope: '',
        requiresMembership: true,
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
];

export const SideNavLinks = ({ isOpen }: MenuProps) => {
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

  const itemBase = (active: boolean, open: boolean) =>
    [
      'flex items-center rounded-lg text-sm font-medium transition-colors duration-200',
      open ? 'gap-3 px-3 py-2.5' : 'justify-center py-2.5',
      active
        ? 'bg-primary text-white shadow-sm'
        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
    ].join(' ');

  return (
    <nav className="px-4 py-4 space-y-1">
      {MenuData.map((group) => (
        <div key={group.name} className="space-y-1">
          {group.items
            .filter(
              ({ scope, requiresMembership, deniedRole }: any) =>
                (scope === '' || hasPermission(scope)) &&
                (!requiresMembership || isUserInTeamOrOrg) &&
                (!deniedRole || !deniedRole.includes(userRealmRole || ''))
            )
            .map((item) => {
              const active = isLinkActive(item.href);
              const IconComponent = ICON_MAP[item.icon] ?? House;
              return (
                <Link key={item.title} href={item.href} passHref legacyBehavior>
                  <a
                    className={itemBase(active, isOpen)}
                    title={isOpen ? undefined : t(`menu.${item.title}`)}
                  >
                    <IconComponent
                      className={`w-5 h-5 flex-shrink-0 ${
                        active ? '' : 'opacity-70'
                      }`}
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
      ))}

      {showManagementSection && (
        <div className="pt-1">
          <div className="mx-1 mt-2 mb-2 border-t border-gray-100" />
          {isOpen && (
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-gray-400 select-none">
              {t('managementSidebarMenu.managementBtn')}
            </p>
          )}

          {/* Management nav items — same style as regular items */}
          <div className="space-y-1">
            {filteredManagementLinks.map((link, i) => {
              const active = isLinkActive(link.href);
              const LinkIcon = link.icon;
              return (
                <Link key={i} href={link.href} passHref legacyBehavior>
                  <a
                    className={itemBase(active, isOpen)}
                    title={isOpen ? undefined : t(link.text)}
                  >
                    <LinkIcon
                      className={`w-5 h-5 flex-shrink-0 ${
                        active ? '' : 'opacity-70'
                      }`}
                    />
                    {isOpen && <span className="truncate">{t(link.text)}</span>}
                  </a>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
};
