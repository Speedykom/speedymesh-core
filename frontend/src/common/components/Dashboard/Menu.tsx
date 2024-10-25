import React, { useState } from 'react';
import {
  FiBarChart2,
  FiDatabase,
  FiFileText,
  FiGitMerge,
  FiUsers,
} from 'react-icons/fi';
import { BiHome, BiTable, BiGitPullRequest } from 'react-icons/bi';
import { MdOutlineAdminPanelSettings } from 'react-icons/md';
import { motion, AnimationControls } from 'framer-motion';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import { IoIosArrowDown, IoIosArrowUp } from 'react-icons/io';
import Link from 'next/link';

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
      },
      {
        title: 'charts',
        href: '/charts',
        icon: FiBarChart2,
        scope: 'chart:read',
      },
      {
        title: 'processChains',
        href: '/process-chains',
        icon: BiGitPullRequest,
        scope: 'process:read',
      },
      {
        title: 'dataProducts',
        href: '/data-products',
        icon: FiDatabase,
        scope: 'data-product:read',
      },
      {
        title: 'dataContracts',
        href: '/data-contracts',
        icon: FiFileText,
        scope: 'data-contract:read',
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
        scope: 'user:read',
      },
    ],
  },
];

export const SideNavLinks = (prop: MenuProps) => {
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  const [subMenu, setSubMenu] = useState<boolean>(false);

  return (
    <>
      {MenuData.map((group) => (
        <div key={group.name} className="my-4 flex flex-col">
          {group.items
            .filter(({ scope }) => scope === '' || hasPermission(scope))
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
      <div className="relative bottom-5">
        <a
          className={`text-gray-500 hover:text-blue-500 px-4 py-3 flex items-center w-full cursor-pointer transition-colors duration-300`}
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
              <IoIosArrowDown className={`mx-2`} />
            ) : (
              <>
                <IoIosArrowUp className={`mx-2`} />
              </>
            )
          ) : (
            <></>
          )}
        </a>
        {prop.isOpen && subMenu && (
          <div className="ok pl-12 mt-[3.5px] space-y-2 flex flex-col text-sm">
            <Link
              className="text-gray-500 hover:text-blue-500 cursor-pointer"
              href="/organizations"
            >
              {t('managementSidebarMenu.orgBtn')}
            </Link>
            <Link
              // please leave it like that we will change it after the next PR
              href={'/organizations/organization/564'}
              className="text-gray-500 hover:text-blue-500 cursor-pointer"
            >
              {t('managementSidebarMenu.teamsBtn')}
            </Link>
            <Link
              // please leave it like that we will change it after the next PR
              href={'/organizations/organization/team/46'}
              className="text-gray-500 hover:text-blue-500 cursor-pointer"
            >
              {t('managementSidebarMenu.usersBtn')}
            </Link>
          </div>
        )}
      </div>
    </>
  );
};
