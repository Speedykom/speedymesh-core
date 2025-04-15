import React, { useEffect, useState } from 'react';
import {
  FiBarChart2,
  FiDatabase,
  FiFileText,
  FiGitMerge,
  FiUsers,
} from 'react-icons/fi';
import { BiHome, BiTable } from 'react-icons/bi';
import { MdOutlineAdminPanelSettings } from 'react-icons/md';
import { motion, AnimationControls } from 'framer-motion';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import { IoIosArrowDown } from 'react-icons/io';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';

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
        icon: BiHome,
        scope: '',
      },
      {
        title: 'dashboards',
        href: '/dashboards',
        icon: BiTable,
        scope: 'dashboard:read',
        requiresMembership: true,
      },
      {
        title: 'charts',
        href: '/charts',
        icon: FiBarChart2,
        scope: 'chart:read',
        requiresMembership: true,
      },
      {
        title: 'dataProducts',
        href: '/data-products',
        icon: FiDatabase,
        scope: 'data-product:read',
        requiresMembership: true,
      },
      {
        title: 'dataContracts',
        href: '/data-contracts',
        icon: FiFileText,
        scope: 'data-contract:read',
        requiresMembership: true,
      },
      {
        title: 'pipelines',
        href: '/pipelines',
        icon: FiGitMerge,
        scope: 'pipeline:read',
      },
    ],
  },
  {
    name: 'settings',
    items: [
      {
        title: 'accounts',
        href: '/users',
        icon: FiUsers,
        scope: 'organization:read',
      },
    ],
  },
];

interface IManagementLinks {
  href: string;
  text: string;
  scope: string;
  allowedRole?: string[];
}

const ManagementLinks: Array<IManagementLinks> = [
  {
    href: '/organizations',
    text: 'managementSidebarMenu.orgBtn',
    scope: 'organization:read',
    allowedRole: ['super_admin'],
  },
  {
    href: '/organizations/teams',
    text: 'managementSidebarMenu.teamsBtn',
    scope: 'team:read',
    allowedRole: ['organization_admin'],
  },
  {
    href: '/organizations/users',
    text: 'managementSidebarMenu.usersBtn',
    scope: 'users:delete',
    allowedRole: ['team_admin'],
  },
];

export const SideNavLinks = (prop: MenuProps) => {
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  const [subMenu, setSubMenu] = useState<boolean>(false);
  const router = useRouter();

  const { data: userData } = useMeQuery('');
  const isUserInTeamOrOrg = userData?.team_org_membership;

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.user_data.role;
  const filteredManagementLinks = ManagementLinks.filter(
    (link) =>
      hasPermission(link.scope) &&
      (!link.allowedRole || link.allowedRole.includes(userRealmRole || ''))
  );

  const showManagementSection = filteredManagementLinks.length > 0;

  // Check if current path is in management links
  const isManagementActive = filteredManagementLinks.some(
    (link) =>
      router.pathname === link.href ||
      router.pathname.startsWith(`${link.href}/`)
  );

  // Open management submenu if we're on a management page
  useEffect(() => {
    if (isManagementActive && !subMenu) {
      setSubMenu(true);
    }
  }, [isManagementActive, subMenu]);

  const isLinkActive = (href: string) => {
    return router.pathname === href || router.pathname.startsWith(`${href}/`);
  };

  const itemVariants = {
    open: {
      x: 0,
      opacity: 1,
      transition: {
        duration: 0.3,
      },
    },
    closed: {
      x: -10,
      opacity: 0,
      transition: {
        duration: 0.2,
      },
    },
  };

  return (
    <>
      {MenuData.map((group) => (
        <div key={group.name} className="my-4 flex flex-col space-y-1 px-2">
          {group.items
            .filter(
              ({ scope, requiresMembership }) =>
                (scope === '' || hasPermission(scope)) &&
                (!requiresMembership || isUserInTeamOrOrg)
            )
            .map((item) => {
              const active = isLinkActive(item.href);
              return (
                <Link key={item.title} href={item.href} passHref legacyBehavior>
                  <a
                    className={`rounded-lg font-medium px-3 py-3 flex items-center w-full cursor-pointer transition-all duration-300 ${
                      active
                        ? 'text-[#00764B] bg-[#00764B26]'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                    title={prop.isOpen ? '' : t(`menu.${item.title}`)}
                  >
                    <motion.div
                      initial={false}
                      animate={prop.isOpen ? { scale: 1 } : { scale: 1.2 }}
                      transition={{ duration: 0.2 }}
                    >
                      <item.icon
                        className={`text-lg ${active ? 'text-[#00764B]' : 'text-gray-500'}`}
                      />
                    </motion.div>

                    {prop.isOpen && (
                      <motion.p
                        variants={itemVariants}
                        initial="closed"
                        animate="open"
                        className="ml-3 text-sm truncate"
                      >
                        {t(`menu.${item.title}`)}
                      </motion.p>
                    )}
                  </a>
                </Link>
              );
            })}
        </div>
      ))}

      {showManagementSection && (
        <div className="px-2 mt-auto mb-8">
          <motion.div
            className={`rounded-lg font-medium px-3 py-3 flex items-center w-full cursor-pointer ${
              isManagementActive
                ? 'text-[#00764B] bg-[#00764B26]'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
            onClick={() => setSubMenu(!subMenu)}
            transition={{ duration: 0.2 }}
            title={prop.isOpen ? '' : t('managementSidebarMenu.managementBtn')}
          >
            <motion.div
              initial={false}
              animate={prop.isOpen ? { scale: 1 } : { scale: 1.2 }}
              transition={{ duration: 0.2 }}
            >
              <MdOutlineAdminPanelSettings
                className={`text-lg ${isManagementActive ? 'text-[#00764B]' : 'text-gray-500'}`}
              />
            </motion.div>
            {prop.isOpen && (
              <motion.div
                className="flex items-center justify-between w-full"
                variants={itemVariants}
                initial="closed"
                animate="open"
              >
                <span
                  className={`ml-3 text-sm truncate ${isManagementActive ? 'text-[#00764B]' : 'text-gray-600'}`}
                >
                  {t('managementSidebarMenu.managementBtn')}
                </span>
                <motion.div
                  animate={{ rotate: subMenu ? 180 : 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <IoIosArrowDown
                    className={
                      isManagementActive ? 'text-[#00764B]' : 'text-gray-500'
                    }
                  />
                </motion.div>
              </motion.div>
            )}
          </motion.div>

          {prop.isOpen && (
            <motion.div
              className="pl-10 space-y-2 flex flex-col text-sm overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{
                height: subMenu ? 'auto' : 0,
                opacity: subMenu ? 1 : 0,
              }}
              transition={{
                duration: 0.3,
                ease: 'easeInOut',
              }}
            >
              {filteredManagementLinks.map(
                (link: IManagementLinks, i: number) => {
                  const active = isLinkActive(link.href);
                  return (
                    <motion.div
                      key={i}
                      initial={{ x: -10, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ delay: i * 0.1, duration: 0.2 }}
                    >
                      <Link href={link.href} passHref legacyBehavior>
                        <a
                          className={`py-2 block transition-colors duration-200 ${
                            active
                              ? 'text-[#00764B] font-medium'
                              : 'text-gray-500 hover:text-gray-700'
                          }`}
                        >
                          {t(link.text)}
                        </a>
                      </Link>
                    </motion.div>
                  );
                }
              )}
            </motion.div>
          )}
        </div>
      )}
    </>
  );
};
