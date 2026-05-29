'use client';

import type React from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  UserIcon,
  ChevronDownIcon,
  ArrowLeftOnRectangleIcon,
  EnvelopeIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/solid';
import { ClipboardDocumentIcon } from '@heroicons/react/24/outline';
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
import { useSearch } from '@/common/context/SearchContext';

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
  const isSidebarExpanded = useSelector(selectSidebarExpanded);
  const sidebarPadding = isSidebarExpanded ? 'lg:pl-[260px]' : 'lg:pl-[70px]';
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

  const languages: LanguageOption[] = [
    {
      code: 'en',
      name: 'English',
      flag: 'EN',
    },
    {
      code: 'fr',
      name: 'Français',
      flag: 'FR',
    },
  ];

  const routeConfig = {
    home: {
      title: t('topbar.dataHub'),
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

  const changeLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
    localStorage.setItem('language', lng);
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

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
  };

  const { data: roles } = useGetUserRolesQuery();
  const validRoles = [
    'super_admin',
    'organization_admin',
    'team_admin',
    'standard_user',
  ];

  const displayRole =
    roles?.roles.find((r: string) => validRoles.includes(r)) ?? 'unknown';

  const renderNotificationControl = () => (
    <div className="relative">
      <button
        ref={notificationButtonRef}
        onClick={() => setShowNotifications(!showNotifications)}
        className="p-2 lg:p-3 hover:bg-gray-50 rounded-xl relative transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
      >
        <Image
          src="/speedymesh/notification.png"
          width={24}
          height={24}
          alt="Notifications"
          className="h-6 w-6 lg:h-7 lg:w-7"
        />
        {unreadCountData?.count > 0 && (
          <span className="absolute -top-1 -right-1 bg-primary text-white rounded-full text-xs w-5 h-5 lg:w-6 lg:h-6 flex items-center justify-center font-semibold shadow-lg animate-pulse">
            {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
          </span>
        )}
      </button>
    </div>
  );

  const renderNotificationPopup = () => (
    <div className="relative" ref={notificationRef}>
      <NotificationPopup
        isOpen={showNotifications}
        notifications={notifData?.notifications || []}
      />
    </div>
  );

  if (isMinimalView) {
    return (
      <div className="fixed top-0 left-0 right-0 bg-white z-30 h-16 ">
        <div
          className={`flex justify-end items-center h-full pl-0 ${sidebarPadding} pr-4 md:pr-8`}
        >
          <div className="flex items-center space-x-3 lg:space-x-4">
            <Menu as="div" className="relative inline-block text-left">
              <div>
                <Menu.Button className="inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1">
                  <div className="w-5 h-5 rounded bg-blue-100 flex items-center justify-center mr-2">
                    <span className="text-xs font-bold text-blue-600">
                      {currentLanguage.flag}
                    </span>
                  </div>
                  <span className="hidden sm:inline">
                    {currentLanguage.name}
                  </span>
                  <ChevronDownIcon className="ml-2 h-4 w-4 transition-transform duration-200" />
                </Menu.Button>
              </div>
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
                            className={`${active ? 'bg-blue-50 text-primary' : 'text-gray-700'} ${
                              currentLanguage.code === language.code
                                ? 'bg-blue-50 text-primary font-medium'
                                : ''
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

            {renderNotificationControl()}

            <Menu as="div" className="relative inline-block text-left">
              <div>
                <Menu.Button className="inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 rounded-lg p-1 hover:bg-gray-50 transition-all duration-200">
                  <div className="flex items-center space-x-3">
                    <div className="flex items-center justify-center w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-primary text-white overflow-hidden shadow-md">
                      {imageData ? (
                        <Image
                          src={imageData || '/placeholder.svg'}
                          width={36}
                          height={36}
                          alt=""
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        <span className="text-sm font-semibold">
                          {username?.charAt(0).toUpperCase() || 'X'}
                        </span>
                      )}
                    </div>
                    <div className="hidden md:flex flex-col items-start">
                      <span className="font-semibold text-gray-800 text-sm">
                        {username || t('topbar.user')}
                      </span>
                      <span className="text-xs text-blue-600 font-medium">
                        {t(`roleLabels.${displayRole}`)}
                      </span>
                    </div>
                    <ChevronDownIcon className="h-4 w-4 text-gray-500" />
                  </div>
                </Menu.Button>
              </div>
              <Transition
                as={Fragment}
                enter="transition ease-out duration-100"
                enterFrom="transform scale-95 opacity-0"
                enterTo="transform scale-100 opacity-100"
                leave="transition ease-in duration-75"
                leaveFrom="transform scale-100 opacity-100"
                leaveTo="transform scale-95 opacity-0"
              >
                <Menu.Items className="absolute right-0 w-64 mt-2 origin-top-right bg-white rounded-xl shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50 border border-gray-100">
                  <div className="p-4 border-b border-gray-100">
                    <div className="flex items-center">
                      <div className="flex-shrink-0">
                        <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-white overflow-hidden shadow-md">
                          {imageData ? (
                            <Image
                              src={imageData || '/placeholder.svg'}
                              width={48}
                              height={48}
                              alt=""
                              className="w-full h-full rounded-full object-cover"
                            />
                          ) : (
                            <span className="text-lg font-semibold">
                              {username?.charAt(0).toUpperCase() || 'X'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="ml-4">
                        <p className="text-sm font-semibold text-gray-800">
                          {username || t('topbar.user')}
                        </p>
                        {currentUser?.email && (
                          <div className="flex items-center text-xs text-gray-500 mt-1">
                            <EnvelopeIcon className="w-3 h-3 mr-1" />
                            <span className="truncate max-w-[140px]">
                              {currentUser.email}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="py-2">
                    <Menu.Item>
                      {({ active }) => (
                        <Link
                          href="/users/myprofile"
                          className={`${
                            active ? 'bg-blue-50 text-primary' : 'text-gray-700'
                          } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                        >
                          <UserIcon className="h-4 w-4 mr-3" />
                          {t('topbar.yourProfile')}
                        </Link>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <Link
                          href="/access-requests"
                          className={`${
                            active ? 'bg-blue-50 text-primary' : 'text-gray-700'
                          } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                        >
                          <ClipboardDocumentIcon className="h-4 w-4 mr-3" />
                          {t('topbar.accessRequests')}
                        </Link>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={handleLogout}
                          className={`${
                            active ? 'bg-red-50 text-red-700' : 'text-gray-700'
                          } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                        >
                          <ArrowLeftOnRectangleIcon className="h-4 w-4 mr-3" />
                          {t('topbar.logOut')}
                        </button>
                      )}
                    </Menu.Item>
                  </div>
                </Menu.Items>
              </Transition>
            </Menu>

            {renderNotificationPopup()}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-0 left-0 right-0 bg-white z-30 h-20 shadow-lg border-b border-gray-100">
      <div
        className={`flex justify-between items-center h-full pl-0 ${sidebarPadding} pr-4 md:pr-8`}
      >
        <div className="flex items-center justify-center px-4 flex-1 md:justify-start">
          <h1 className="ml-6 text-xl lg:text-3xl font-bold text-gray-800 bg-primary bg-clip-text text-transparent">
            {currentConfig.title}
          </h1>
        </div>

        {currentConfig.hasSearch && (
          <div className="flex-1 max-w-md mx-4 lg:mx-8">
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

        <div className="flex items-center space-x-3 lg:space-x-4">
          <Menu as="div" className="relative inline-block text-left">
            <div>
              <Menu.Button className="inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1">
                <div className="w-5 h-5 rounded bg-blue-100 flex items-center justify-center mr-2">
                  <span className="text-xs font-bold text-primary-600">
                    {currentLanguage.flag}
                  </span>
                </div>
                <span className="hidden sm:inline">{currentLanguage.name}</span>
                <ChevronDownIcon className="ml-2 h-4 w-4 transition-transform duration-200" />
              </Menu.Button>
            </div>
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
                          className={`${active ? 'bg-blue-50 text-primary' : 'text-gray-700'} ${
                            currentLanguage.code === language.code
                              ? 'bg-blue-50 text-primary font-medium'
                              : ''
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

          {renderNotificationControl()}

          <Menu as="div" className="relative inline-block text-left">
            <div>
              <Menu.Button className="inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 rounded-lg p-1 hover:bg-gray-50 transition-all duration-200">
                <div className="flex items-center space-x-3">
                  <div className="flex items-center justify-center w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-primary text-white overflow-hidden shadow-md">
                    {imageData ? (
                      <Image
                        src={imageData || '/placeholder.svg'}
                        width={36}
                        height={36}
                        alt=""
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-semibold">
                        {username?.charAt(0).toUpperCase() || 'X'}
                      </span>
                    )}
                  </div>
                  <div className="hidden md:flex flex-col items-start">
                    <span className="font-semibold text-gray-800 text-sm">
                      {username || t('topbar.user')}
                    </span>
                    <span className="text-xs text-blue-600 font-medium">
                      {t(`roleLabels.${displayRole}`)}
                    </span>
                  </div>
                  <ChevronDownIcon className="h-4 w-4 text-gray-500" />
                </div>
              </Menu.Button>
            </div>
            <Transition
              as={Fragment}
              enter="transition ease-out duration-100"
              enterFrom="transform scale-95 opacity-0"
              enterTo="transform scale-100 opacity-100"
              leave="transition ease-in duration-75"
              leaveFrom="transform scale-100 opacity-100"
              leaveTo="transform scale-95 opacity-0"
            >
              <Menu.Items className="absolute right-0 w-64 mt-2 origin-top-right bg-white rounded-xl shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50 border border-gray-100">
                <div className="p-4 border-b border-gray-100">
                  <div className="flex items-center">
                    <div className="flex-shrink-0">
                      <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-white overflow-hidden shadow-md">
                        {imageData ? (
                          <Image
                            src={imageData || '/placeholder.svg'}
                            width={48}
                            height={48}
                            alt=""
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <span className="text-lg font-semibold">
                            {username?.charAt(0).toUpperCase() || 'X'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-semibold text-gray-800">
                        {username || t('topbar.user')}
                      </p>
                      {currentUser?.email && (
                        <div className="flex items-center text-xs text-gray-500 mt-1">
                          <EnvelopeIcon className="w-3 h-3 mr-1" />
                          <span className="truncate max-w-[140px]">
                            {currentUser.email}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="py-2">
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/users/myprofile"
                        className={`${
                          active ? 'bg-blue-50 text-primary' : 'text-gray-700'
                        } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                      >
                        <UserIcon className="h-4 w-4 mr-3" />
                        {t('topbar.yourProfile')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/access-requests"
                        className={`${
                          active ? 'bg-blue-50 text-primary' : 'text-gray-700'
                        } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                      >
                        <ClipboardDocumentIcon className="h-4 w-4 mr-3" />
                        {t('topbar.accessRequests')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={handleLogout}
                        className={`${
                          active ? 'bg-red-50 text-red-700' : 'text-gray-700'
                        } flex items-center w-full px-4 py-3 text-sm transition-colors duration-150`}
                      >
                        <ArrowLeftOnRectangleIcon className="h-4 w-4 mr-3" />
                        {t('topbar.logOut')}
                      </button>
                    )}
                  </Menu.Item>
                </div>
              </Menu.Items>
            </Transition>
          </Menu>

          {renderNotificationPopup()}
        </div>
      </div>
    </div>
  );
}
