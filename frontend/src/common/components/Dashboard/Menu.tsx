import React, { useEffect, useState } from 'react';
import { motion, AnimationControls } from 'framer-motion';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import { IoIosArrowDown } from 'react-icons/io';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  useMeQuery,
  clearCredentials,
  useLogoutFromHopMutation,
  useLogoutMutation,
} from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useDispatch } from 'react-redux';
import { toast } from 'react-toastify';
import Image from 'next/image';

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
        title: 'dataProducts',
        href: '/data-products',
        icon: '/speedymesh/mdi.png',
        scope: 'data-product:read',
        requiresMembership: true,
      },
      {
        title: 'dataContracts',
        href: '/data-contracts',
        icon: '/speedymesh/tasks.png',
        scope: 'data-contract:read',
        requiresMembership: true,
      },
      {
        title: 'pipelines',
        href: '/pipelines',
        icon: '/speedymesh/flow.png',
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
        icon: '/speedymesh/user.png',
        scope: 'team:read',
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
  const dispatch = useDispatch();

  const { data: userData } = useMeQuery('');
  const isUserInTeamOrOrg = userData?.team_org_membership;

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.user_data.role;

  const [logout] = useLogoutMutation();
  const [logoutFromHop] = useLogoutFromHopMutation();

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

  const handleSignOut = async () => {
    try {
      await logout().unwrap();
      try {
        await logoutFromHop().unwrap();
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(err);
      }
      dispatch(clearCredentials());
      router.push('/');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.log(err);
      toast.error(t('somethingWentWrong'), { position: 'top-right' });
    }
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
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="space-y-3 px-4 py-6">
        {MenuData.map((group) => (
          <div key={group.name} className="space-y-3">
            {group.items
              .filter(
                ({ scope, requiresMembership }) =>
                  (scope === '' || hasPermission(scope)) &&
                  (!requiresMembership || isUserInTeamOrOrg)
              )
              .map((item) => {
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.title}
                    href={item.href}
                    passHref
                    legacyBehavior
                  >
                    <a
                      className={`group relative flex items-center text-sm font-medium rounded-full transition-all duration-200 ${
                        prop.isOpen ? 'px-4 py-4' : 'px-0 py-4 justify-center'
                      } ${
                        active
                          ? 'bg-primary text-white shadow-sm'
                          : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                      }`}
                      title={prop.isOpen ? '' : t(`menu.${item.title}`)}
                    >
                      <motion.div
                        initial={false}
                        animate={prop.isOpen ? { scale: 1 } : { scale: 1.1 }}
                        transition={{ duration: 0.2 }}
                        className="flex-shrink-0"
                      >
                        <Image
                          src={item.icon}
                          alt={t(`menu.${item.title}`)}
                          width={20}
                          height={20}
                          className={`${
                            active
                              ? 'brightness-0 invert'
                              : 'opacity-70 group-hover:opacity-100'
                          }`}
                        />
                      </motion.div>

                      {prop.isOpen && (
                        <motion.span
                          variants={itemVariants}
                          initial="closed"
                          animate="open"
                          className="ml-3 truncate"
                        >
                          {t(`menu.${item.title}`)}
                        </motion.span>
                      )}
                    </a>
                  </Link>
                );
              })}
          </div>
        ))}

        {showManagementSection && (
          <div className="space-y-3 mt-6">
            <motion.div
              className={`group relative flex items-center text-sm font-medium rounded-full cursor-pointer transition-all duration-200 ${
                prop.isOpen ? 'px-4 py-3' : 'px-0 py-3 justify-center'
              } ${
                isManagementActive
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`}
              onClick={() => setSubMenu(!subMenu)}
              transition={{ duration: 0.2 }}
              title={
                prop.isOpen ? '' : t('managementSidebarMenu.managementBtn')
              }
            >
              <motion.div
                initial={false}
                animate={prop.isOpen ? { scale: 1 } : { scale: 1.1 }}
                transition={{ duration: 0.2 }}
                className="flex-shrink-0"
              >
                <Image
                  src="/speedymesh/mdi.png"
                  alt={t('managementSidebarMenu.managementBtn')}
                  width={20}
                  height={20}
                  className={`${
                    isManagementActive
                      ? 'brightness-0 invert'
                      : 'opacity-70 group-hover:opacity-100'
                  }`}
                />
              </motion.div>

              {prop.isOpen && (
                <motion.div
                  className="flex items-center justify-between w-full"
                  variants={itemVariants}
                  initial="closed"
                  animate="open"
                >
                  <span className="ml-3 truncate">
                    {t('managementSidebarMenu.managementBtn')}
                  </span>
                  <motion.div
                    animate={{ rotate: subMenu ? 180 : 0 }}
                    transition={{ duration: 0.3 }}
                    className="flex-shrink-0 ml-2"
                  >
                    <IoIosArrowDown
                      className={`w-4 h-4 ${
                        isManagementActive
                          ? 'text-white'
                          : 'text-gray-500 group-hover:text-gray-700'
                      }`}
                    />
                  </motion.div>
                </motion.div>
              )}
            </motion.div>

            {prop.isOpen && (
              <motion.div
                className="ml-8 space-y-2 overflow-hidden"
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
                            className={`block px-4 py-2.5 text-sm rounded-full transition-colors duration-200 ${
                              active
                                ? 'bg-primary text-white font-medium'
                                : 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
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

        <div className="space-y-3 mt-6">
          <motion.button
            onClick={handleSignOut}
            className={`group relative flex items-center w-full text-sm font-medium rounded-full text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-all duration-200 ${
              prop.isOpen ? 'px-4 py-4' : 'px-0 py-4 justify-center'
            }`}
            title={prop.isOpen ? '' : t('menu.signOut')}
          >
            <motion.div
              initial={false}
              animate={prop.isOpen ? { scale: 1 } : { scale: 1.1 }}
              transition={{ duration: 0.2 }}
              className="flex-shrink-0"
            >
              <Image
                src="/speedymesh/signout.png"
                alt={t('menu.signOut')}
                width={25}
                height={25}
                className="opacity-70 group-hover:opacity-100"
              />
            </motion.div>

            {prop.isOpen && (
              <motion.span
                variants={itemVariants}
                initial="closed"
                animate="open"
                className="ml-3 truncate"
              >
                {t('logOut')}
              </motion.span>
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
};
