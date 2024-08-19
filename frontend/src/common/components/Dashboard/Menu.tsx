import React from 'react';
import {
  FiBarChart2,
  FiDatabase,
  FiFileText,
  FiGitMerge,
  FiUsers,
} from 'react-icons/fi';
import { BiHome, BiTable, BiGitPullRequest } from 'react-icons/bi';

import { motion, AnimationControls } from 'framer-motion';
import { usePermission } from '@/common/hooks/use-permission';
import { NavLink } from '../link';
import { useTranslation } from 'react-i18next';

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
      {
        title: 'dataProducts',
        href: '/data-products',
        icon: FiGitMerge,
        scope: '',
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

  return (
    <>
      {MenuData.map((group) => (
        <div key={group.name} className="my-4 flex flex-col">
          {group.items
            .filter(({ scope }) => scope === '' || hasPermission(scope))
            .map((item) => (
              <NavLink
                key={item.title}
                href={item.href}
                activeClassName="bg-prim text-white hover:bg-prim-hover"
                className="hover:bg-gray-400/40 px-4 py-3 flex w-full cursor-pointer"
              >
                <item.icon className="text-lg" />
                <motion.p animate={prop.controlstext} className="ml-4 text-sm">
                  {prop.isOpen ? t(`menu.${item.title}`) : ''}
                </motion.p>
              </NavLink>
            ))}
        </div>
      ))}
    </>
  );
};
