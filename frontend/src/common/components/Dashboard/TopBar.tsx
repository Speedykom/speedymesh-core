'use client';

import type React from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { MagnifyingGlassIcon } from '@heroicons/react/24/solid';
import { ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { Bell, ChevronDown, LogOut, User } from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import {
  clearCredentials,
  selectCurrentUser,
  selectCurrentUserId,
  useLogoutFromHopMutation,
  useLogoutMutation,
} from '@/modules/auth/auth';
import { selectSidebarExpanded } from '@/common/components/Dashboard/SidebarSlice';
import { toast } from 'react-toastify';
import NotificationPopup from '../NotificationPopup';
import {
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
} from '@/common/redux/notificationsApi';
import {
  useGetUserAvatarQuery,
  useGetUserRolesQuery,
} from '@/modules/user/user';
import { store } from '@/common/redux/store';
import Image from 'next/image';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
import { useSearch } from '@/common/contexts/SearchContext';

interface LanguageOption {
  code: string;
  name: string;
  flag: string;
}

interface TopBarProps {
  route?: string;
}

export default function TopBar({ route = '' }: TopBarProps) {
  const myId = selectCurrentUserId(store.getState());
  const {
    data: avatarData,
    isLoading,
    isError,
  } = useGetUserAvatarQuery(myId ?? '', { skip: !myId });
  const [imageData, setImageData] = useState(avatarData || '');
  const { searchQuery, setSearchQuery } = useSearch();

  useEffect(() => {
    if (!isLoading && !isError && avatarData) {
      setImageData(avatarData);
    }
  }, [avatarData, isLoading, isError]);

  const notificationRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const dispatch = useDispatch();
  const [logout] = useLogoutMutation();
  const [logoutFromHop] = useLogoutFromHopMutation();
  const currentUser = useSelector(selectCurrentUser);
  const username = currentUser?.given_name;
  const { t, i18n } = useTranslation();
  const [showNotifications, setShowNotifications] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const lastScrollY = useRef(0);

  const languages: LanguageOption[] = [
    { code: 'en', name: 'English', flag: 'EN' },
    { code: 'fr', name: 'Français', flag: 'FR' },
  ];

  const routeConfig = {
    home: {
      title: t('topbar.homeTitle'),
      hasSearch: false,
      searchPlaceholder: '',
    },
    pipelines: {
      title: t('topbar.dataPipelines'),
      hasSearch: true,
      searchPlaceholder: t('topbar.searchDataPipelines'),
    },
    users: {
      title: t('topbar.appAccounts'),
      hasSearch: false,
      searchPlaceholder: '',
    },
    'data-products': {
      title: t('topbar.dataProducts'),
      hasSearch: true,
      searchPlaceholder: t('topbar.searchDataProducts'),
    },
    'access-requests': {
      title: t('topbar.accessRequests'),
      hasSearch: false,
      searchPlaceholder: '',
    },
    'data-contracts': {
      title: t('topbar.dataContracts'),
      hasSearch: true,
      searchPlaceholder: t('topbar.searchDataContracts'),
    },
    dashboards: {
      title: t('topbar.supersetDashboards'),
      hasSearch: true,
      searchPlaceholder: t('topbar.searchDashboards'),
    },
    charts: {
      title: t('topbar.charts'),
      hasSearch: true,
      searchPlaceholder: t('topbar.searchCharts'),
    },
    accounts: {
      title: t('menu.accounts'),
      hasSearch: false,
      searchPlaceholder: '',
    },
  };

  const currentConfig = routeConfig[route as keyof typeof routeConfig];
  const isMinimalView = !currentConfig;

  const handleLogout = async () => {
    logout()
      .then(() => {
        return logoutFromHop().catch((err) => {
          // eslint-disable-next-line no-console
          console.warn(err);
        });
      })
      .then(() => {
        dispatch(clearCredentials());
        router.push('/');
      })
      .catch(() => {
        toast.error(t('user.profile.somethingWentWrong'), {
          position: 'top-right',
        });
      });
  };

  const [langFading, setLangFading] = useState(false);

  const changeLanguage = (lng: string) => {
    setLangFading(true);
    setTimeout(() => {
      i18n.changeLanguage(lng);
      localStorage.setItem('language', lng);
      setLangFading(false);
    }, 150);
  };

  const currentLanguage =
    languages.find((lang) => lang.code === i18n.language) || languages[0];

  const { isConnected } = useWebSocket();
  const pollingInterval = isConnected ? 0 : 30000;

  const {
    data: notifData,
    refetch: refetchNotifications,
    isFetching: isNotificationsFetching,
  } = useGetNotificationsQuery(undefined, { pollingInterval });

  const {
    data: unreadCountData,
    refetch: refetchUnreadCount,
    isFetching: isUnreadCountFetching,
  } = useGetUnreadCountQuery(undefined, { pollingInterval });

  useEffect(() => {
    if (isConnected) {
      if (!isNotificationsFetching) {
        refetchNotifications();
      }
      if (!isUnreadCountFetching) {
        refetchUnreadCount();
      }
    }
  }, [isConnected, refetchNotifications, refetchUnreadCount]);

  const notificationButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        showNotifications &&
        notificationRef.current &&
        notificationButtonRef.current &&
        !notificationRef.current.contains(event.target as Node) &&
        !notificationButtonRef.current.contains(event.target as Node)
      ) {
        setShowNotifications(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifications]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > lastScrollY.current && y > 80) {
        setIsHidden(true);
      } else {
        setIsHidden(false);
      }
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
  };

  const isSidebarExpanded = useSelector(selectSidebarExpanded);

  const { data: roles } = useGetUserRolesQuery();
  const validRoles = [
    'super_admin',
    'organization_admin',
    'team_admin',
    'standard_user',
  ];

  const displayRole =
    roles?.roles.find((r: string) => validRoles.includes(r)) ?? 'unknown';

  const UserAvatar = ({ size = 'sm' }: { size?: 'sm' | 'lg' }) => {
    const dim = size === 'lg' ? 48 : 36;
    const cls =
      size === 'lg'
        ? 'w-12 h-12 rounded-full bg-teal-600 flex items-center justify-center text-white overflow-hidden'
        : 'w-9 h-9 rounded-full bg-teal-600 flex items-center justify-center text-white font-semibold text-sm overflow-hidden';
    return (
      <div className={cls}>
        {imageData ? (
          <Image
            src={imageData || '/placeholder.svg'}
            width={dim}
            height={dim}
            alt=""
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <span
            className={
              size === 'lg' ? 'text-lg font-semibold' : 'text-sm font-semibold'
            }
          >
            {username?.charAt(0).toUpperCase() || 'X'}
          </span>
        )}
      </div>
    );
  };

  const LanguageMenu = () => (
    <Menu as="div" className="relative inline-block text-left">
      <Menu.Button className="flex items-center gap-2 text-gray-600 hover:text-gray-800 focus:outline-none">
        <span className="text-sm font-medium tracking-wide">
          {currentLanguage.flag}
        </span>
        <span className="text-sm">{currentLanguage.name}</span>
        <ChevronDown className="w-4 h-4" />
      </Menu.Button>
      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform scale-95 opacity-0"
        enterTo="transform scale-100 opacity-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform scale-100 opacity-100"
        leaveTo="transform scale-95 opacity-0"
      >
        <Menu.Items className="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-xl shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50 border border-gray-100">
          <div className="py-2">
            {languages.map((language) => (
              <Menu.Item key={language.code}>
                {({ active }) => (
                  <button
                    onClick={() => changeLanguage(language.code)}
                    className={`${active ? 'bg-gray-50' : ''} ${
                      currentLanguage.code === language.code
                        ? 'font-medium text-gray-900'
                        : 'text-gray-700'
                    } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                  >
                    <div className="mr-3 w-6 h-6 flex items-center justify-center rounded-md bg-gray-100 text-xs font-bold">
                      {language.flag}
                    </div>
                    {language.name}
                  </button>
                )}
              </Menu.Item>
            ))}
          </div>
        </Menu.Items>
      </Transition>
    </Menu>
  );

  const UserMenu = () => (
    <Menu as="div" className="relative inline-block text-left">
      <Menu.Button className="flex items-center gap-3 hover:bg-gray-50 rounded-lg pl-1 pr-2 py-1 focus:outline-none">
        <UserAvatar size="sm" />
        <div className="hidden md:flex flex-col items-start leading-tight">
          <span className="text-sm font-medium text-gray-900">
            {username || t('topbar.user')}
          </span>
          <span className="text-xs text-gray-500">
            {t(`roleLabels.${displayRole}`)}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 text-gray-500 ml-1" />
      </Menu.Button>
      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform scale-95 opacity-0"
        enterTo="transform scale-100 opacity-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform scale-100 opacity-100"
        leaveTo="transform scale-95 opacity-0"
      >
        <Menu.Items className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-50 focus:outline-none">
          <div className="px-5 py-4 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-900">
              {username || t('topbar.user')}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t(`roleLabels.${displayRole}`)}
            </p>
          </div>

          <div className="py-2">
            <Menu.Item>
              {({ active }) => (
                <Link
                  href="/users/myprofile"
                  className={`${active ? 'bg-gray-50' : ''} flex items-center gap-3 px-5 py-2.5 text-sm text-gray-700 transition-colors duration-150`}
                >
                  <User className="w-4 h-4 text-gray-600" />
                  {t('topbar.yourProfile')}
                </Link>
              )}
            </Menu.Item>
            {displayRole !== 'super_admin' && (
              <Menu.Item>
                {({ active }) => (
                  <Link
                    href="/access-requests"
                    className={`${active ? 'bg-gray-50' : ''} flex items-center gap-3 px-5 py-2.5 text-sm text-gray-700 transition-colors duration-150`}
                  >
                    <ClipboardDocumentIcon className="w-4 h-4 text-gray-600" />
                    {t('topbar.accessRequests')}
                  </Link>
                )}
              </Menu.Item>
            )}
          </div>

          <div className="border-t border-gray-100 py-2">
            <Menu.Item>
              {({ active }) => (
                <button
                  onClick={handleLogout}
                  className={`${active ? 'bg-red-50' : ''} flex items-center gap-3 px-5 py-2.5 w-full text-sm text-red-500 font-medium transition-colors duration-150`}
                >
                  <LogOut className="w-4 h-4" />
                  {t('topbar.logOut')}
                </button>
              )}
            </Menu.Item>
          </div>
        </Menu.Items>
      </Transition>
    </Menu>
  );

  // Bell + numeric unread count (count logic carried over from `main`,
  // restyled in red to match HEAD's minimal look). Shared by both layouts.
  const NotificationButton = () => (
    <button
      ref={notificationButtonRef}
      onClick={() => setShowNotifications(!showNotifications)}
      className="relative text-gray-600 hover:text-gray-800 focus:outline-none"
    >
      <Bell className="w-6 h-6" />
      {unreadCountData?.count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-semibold leading-none">
          {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
        </span>
      )}
    </button>
  );

  const NotificationPopupContainer = () => (
    <div className="relative" ref={notificationRef}>
      <NotificationPopup
        isOpen={showNotifications}
        notifications={notifData?.notifications || []}
      />
    </div>
  );

  if (isMinimalView) {
    return (
      <motion.div
        className="fixed top-0 left-0 right-0 bg-white z-30 h-16 border-b border-gray-100"
        animate={{ y: isHidden ? -64 : 0 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
      >
        <motion.div
          animate={{ opacity: langFading ? 0 : 1 }}
          transition={{ duration: 0.15, ease: 'easeInOut' }}
          className={`flex justify-end items-center h-full pr-8 transition-[padding-left] duration-300 ease-in-out ${isSidebarExpanded ? 'lg:pl-[284px]' : 'lg:pl-[94px]'}`}
        >
          <div className="flex items-center gap-6">
            <LanguageMenu />
            <NotificationButton />
            <UserMenu />
          </div>
        </motion.div>

        <NotificationPopupContainer />
      </motion.div>
    );
  }

  return (
    <motion.div
      className="fixed top-0 left-0 right-0 bg-white z-30 h-16 border-b border-gray-100"
      animate={{ y: isHidden ? -64 : 0 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
    >
      <motion.div
        animate={{ opacity: langFading ? 0 : 1 }}
        transition={{ duration: 0.15, ease: 'easeInOut' }}
        className={`flex justify-between items-center h-full pl-[60px] pr-8 md:pl-8 transition-[padding-left] duration-300 ease-in-out ${isSidebarExpanded ? 'lg:pl-[284px]' : 'lg:pl-[94px]'}`}
      >
        <div className="flex items-center min-w-0">
          <h1 className="text-sm sm:text-xl md:text-2xl font-semibold text-gray-900 tracking-tight truncate">
            {currentConfig.title}
          </h1>
        </div>

        {currentConfig.hasSearch && (
          <div className="flex-1 max-w-md mx-8">
            <form onSubmit={handleSearchSubmit} className="relative">
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-4 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                {/* Stable identifier for the search input. */}
                <input
                  type="text"
                  data-testid="global-search-input"
                  placeholder={currentConfig.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm bg-gray-50 hover:bg-white transition-all duration-200 shadow-sm"
                />
              </div>
            </form>
          </div>
        )}

        <div className="flex items-center gap-6">
          <LanguageMenu />
          <NotificationButton />
          <UserMenu />
        </div>
      </motion.div>

      <NotificationPopupContainer />
    </motion.div>
  );
}
