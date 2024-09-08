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
    </>
  );
};
