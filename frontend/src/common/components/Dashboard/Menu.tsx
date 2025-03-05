/* eslint-disable @typescript-eslint/no-unused-vars */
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
import { IoIosArrowDown, IoIosArrowUp } from 'react-icons/io';
import Link from 'next/link';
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

  const { data: userData } = useMeQuery('');
  const isUserInTeamOrOrg = userData?.team_org_membership;

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.realm_role;
  const filteredManagementLinks = ManagementLinks.filter(
    (link) =>
      hasPermission(link.scope) &&
      (!link.allowedRole || link.allowedRole.includes(userRealmRole || ''))
  );

  const showManagementSection = filteredManagementLinks.length > 0;

  return (
    <>
      {MenuData.map((group) => (
        <div key={group.name} className="my-4 flex flex-col">
          {group.items
            .filter(
              ({ scope, requiresMembership }) =>
                (scope === '' || hasPermission(scope)) &&
                (!requiresMembership || isUserInTeamOrOrg)
            )
            .map((item) => (
              <a
                key={item.title}
                href={item.href}
                className={`text-gray-500 hover:text-blue-500 px-4 py-3 flex items-center w-full cursor-pointer transition-colors duration-300`}
                style={{ transition: 'color 0.3s' }}
              >
                <item.icon className="text-lg" />
                <motion.p
                  animate={prop.controlstext}
                  className={`ml-4 text-sm ${prop.isOpen ? 'block' : 'hidden'}`}
                >
                  {prop.isOpen ? t(`menu.${item.title}`) : ''}
                </motion.p>
              </a>
            ))}
        </div>
      ))}
      {showManagementSection ? (
        <div className="relative bottom-5">
          <a
            className="text-gray-500 hover:text-blue-500 px-4 py-3 flex items-center w-full cursor-pointer transition-colors duration-300"
            style={{ transition: 'color 0.3s' }}
            onClick={() => setSubMenu(!subMenu)}
          >
            <MdOutlineAdminPanelSettings className="text-lg" />
            <motion.p
              animate={prop.controlstext}
              className={`ml-4 text-sm ${prop.isOpen ? 'block' : 'hidden'}`}
            >
              {prop.isOpen ? t('managementSidebarMenu.managementBtn') : ''}
            </motion.p>
            {prop.isOpen ? (
              !subMenu ? (
                <IoIosArrowDown className="mx-2" />
              ) : (
                <IoIosArrowUp className="mx-2" />
              )
            ) : null}
          </a>
          {prop.isOpen && subMenu && (
            <div className="ok pl-12 mt-[3.5px] space-y-2 flex flex-col text-sm">
              {filteredManagementLinks.map((e: IManagementLinks, i: number) => (
                <Link
                  key={i}
                  className="text-gray-500 hover:text-blue-500 cursor-pointer"
                  href={e.href}
                >
                  {t(e.text)}
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <></>
      )}
    </>
  );
};
