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
import { toast } from 'react-toastify';
import NotificationPopup from '../NotificationPopup';
import {
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
} from '@/common/redux/notificationsApi';
import { useGetUserAvatarQuery } from '@/modules/user/user';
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
      title: 'DataHub',
      hasSearch: false,
      searchPlaceholder: '',
    },
    pipelines: {
      title: 'Data Pipelines',
      hasSearch: true,
      searchPlaceholder: 'Search for data pipelines...',
    },
    users: {
      title: 'App Accounts',
      hasSearch: false,
      searchPlaceholder: '',
    },
    'data-products': {
      title: 'Data Products',
      hasSearch: true,
      searchPlaceholder: 'Search for data products by name',
    },
    'data-contracts': {
      title: 'Data Contracts',
      hasSearch: true,
      searchPlaceholder: 'Search for data contracts by name',
    },
    dashboards: {
      title: 'Superset Dashboards',
      hasSearch: true,
      searchPlaceholder: 'Search for Dashboards by name...',
    },
    charts: {
      title: 'Charts',
      hasSearch: true,
      searchPlaceholder: 'Search for superset charts by name',
    },
  };

  const currentConfig = routeConfig[route as keyof typeof routeConfig];
  const isMinimalView = !currentConfig;

  const handleLogout = async () => {
    logout()
      .then(() => {
        return logoutFromHop().catch((err) => {
          /* eslint-disable no-console */
          console.warn(err);
        });
      })
      .then(() => {
        dispatch(clearCredentials());
        router.push('/');
      })
      .catch((err) => {
        /* eslint-disable no-console */
        console.log(err);
        toast.error(t('somethingWentWrong'), { position: 'top-right' });
      });
  };

  const changeLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  if (isMinimalView) {
    return (
      <div className="fixed top-0 left-0 right-0 bg-white z-[500] h-16 shadow-sm">
        <div className="flex justify-end items-center h-full pl-0 lg:pl-64 pr-4 md:pr-8">
          <div className="flex items-center space-x-2 lg:space-x-4">
            <Menu as="div" className="relative inline-block text-left">
              <div>
                <Menu.Button className="inline-flex items-center justify-center px-2 lg:px-3 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 focus:outline-none">
                  <span className="fi fi-us mr-1 lg:mr-2 text-sm"></span>
                  <span className="hidden sm:inline">Eng (US)</span>
                  <ChevronDownIcon className="ml-1 h-4 w-4" />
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
                <Menu.Items className="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50">
                  <div className="py-1">
                    {languages.map((language) => (
                      <Menu.Item key={language.code}>
                        {({ active }) => (
                          <button
                            onClick={() => changeLanguage(language.code)}
                            className={`${active ? 'bg-gray-100' : ''} ${
                              currentLanguage.code === language.code
                                ? 'bg-gray-50'
                                : ''
                            } flex items-center w-full px-4 py-2 text-sm text-gray-700`}
                          >
                            <div className="mr-3 w-5 h-5 flex items-center justify-center rounded bg-gray-100 text-xs font-bold">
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

            <Menu as="div" className="relative inline-block text-left">
              <div>
                <Menu.Button className="inline-flex items-center justify-center focus:outline-none">
                  <div className="flex items-center space-x-2">
                    <div className="flex items-center justify-center w-7 h-7 lg:w-8 lg:h-8 rounded-full bg-primary text-white overflow-hidden">
                      {imageData ? (
                        <Image
                          src={imageData || '/placeholder.svg'}
                          width={32}
                          height={32}
                          alt=""
                          className="w-full h-full rounded object-cover"
                        />
                      ) : (
                        <span className="text-xs lg:text-sm font-semibold">
                          {username?.charAt(0).toUpperCase() || 'X'}
                        </span>
                      )}
                    </div>
                    <div className="hidden md:flex flex-col items-start">
                      <span className="font-medium text-gray-700 text-sm">
                        {username || t('user')}
                      </span>
                      <span className="text-xs text-gray-500">Admin</span>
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
                <Menu.Items className="absolute right-0 w-56 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50">
                  <div className="p-2 ">
                    <div className="flex items-center px-3 py-2">
                      <div className="flex-shrink-0">
                        <div className="w-10 h-10 rounded bg-primary flex items-center justify-center text-white overflow-hidden">
                          {imageData ? (
                            <Image
                              src={imageData || '/placeholder.svg'}
                              width={40}
                              height={40}
                              alt=""
                              className="w-full h-full rounded object-cover"
                            />
                          ) : (
                            <span className="text-sm font-semibold">
                              {username?.charAt(0).toUpperCase() || 'X'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="ml-3">
                        <p className="text-sm font-medium text-gray-700">
                          {username || t('user')}
                        </p>
                        {currentUser?.email && (
                          <div className="flex items-center text-xs text-gray-500">
                            <EnvelopeIcon className="w-3 h-3 mr-1" />
                            <span className="truncate max-w-[130px] whitespace-nowrap">
                              {currentUser.email}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="py-1">
                    <Menu.Item>
                      {({ active }) => (
                        <Link
                          href="/users/myprofile"
                          className={`${
                            active ? 'bg-primary text-white' : 'text-gray-700'
                          } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                        >
                          <UserIcon className="h-4 w-4 mr-2" />
                          {t('yourProfile')}
                        </Link>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <Link
                          href="/access-requests"
                          className={`${
                            active ? 'bg-primary text-white' : 'text-gray-700'
                          } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                        >
                          <ClipboardDocumentIcon className="h-4 w-4 mr-2" />
                          {t('accessRequests')}
                        </Link>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={handleLogout}
                          className={`${
                            active ? 'bg-primary text-white' : 'text-gray-700'
                          } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                        >
                          <ArrowLeftOnRectangleIcon className="h-4 w-4 mr-2" />
                          {t('logOut')}
                        </button>
                      )}
                    </Menu.Item>
                  </div>
                </Menu.Items>
              </Transition>
            </Menu>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-0 left-0 right-0 bg-white z-0 h-20 shadow-sm">
      <div className="flex justify-between items-center h-full pl-0 lg:pl-64 pr-4 md:pr-8">
        <div className="flex items-center justify-center px-4 flex-1 md:justify-start">
          <h1 className="ml-6 text-xl lg:text-3xl font-semibold text-gray-800">
            {currentConfig.title}
          </h1>
        </div>
        {currentConfig.hasSearch && (
          <div className="flex-1 max-w-md mx-4 lg:mx-8">
            <form onSubmit={handleSearchSubmit} className="relative">
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder={currentConfig.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                />
              </div>
            </form>
          </div>
        )}

        <div className="flex items-center space-x-2 lg:space-x-4">
          <Menu as="div" className="relative inline-block text-left">
            <div>
              <Menu.Button className="inline-flex items-center justify-center px-2 lg:px-3 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 focus:outline-none">
                <span className="fi fi-us mr-1 lg:mr-2 text-sm"></span>
                <span className="hidden sm:inline">Eng (US)</span>
                <ChevronDownIcon className="ml-1 h-4 w-4" />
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
              <Menu.Items className="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50">
                <div className="py-1">
                  {languages.map((language) => (
                    <Menu.Item key={language.code}>
                      {({ active }) => (
                        <button
                          onClick={() => changeLanguage(language.code)}
                          className={`${active ? 'bg-gray-100' : ''} ${
                            currentLanguage.code === language.code
                              ? 'bg-gray-50'
                              : ''
                          } flex items-center w-full px-4 py-2 text-sm text-gray-700`}
                        >
                          <div className="mr-3 w-5 h-5 flex items-center justify-center rounded bg-gray-100 text-xs font-bold">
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

          <div className="relative">
            <button
              ref={notificationButtonRef}
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-1.5 lg:p-2 hover:bg-gray-100 rounded-full relative"
            >
              <Image
                src="/speedymesh/notification.png"
                width={30}
                height={30}
                alt="Notifications"
                className="h-6 w-6 lg:h-9 lg:w-9"
              />
              {unreadCountData?.count > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full text-xs w-4 h-4 lg:w-5 lg:h-5 flex items-center justify-center">
                  {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
                </span>
              )}
            </button>
          </div>

          <Menu as="div" className="relative inline-block text-left">
            <div>
              <Menu.Button className="inline-flex items-center justify-center focus:outline-none">
                <div className="flex items-center space-x-2">
                  <div className="flex items-center justify-center w-7 h-7 lg:w-8 lg:h-8 rounded bg-primary text-white overflow-hidden">
                    {imageData ? (
                      <Image
                        src={imageData || '/placeholder.svg'}
                        width={32}
                        height={32}
                        alt=""
                        className="w-full h-full rounded object-cover"
                      />
                    ) : (
                      <span className="text-xs lg:text-sm font-semibold">
                        {username?.charAt(0).toUpperCase() || 'X'}
                      </span>
                    )}
                  </div>
                  <div className="hidden md:flex flex-col items-start">
                    <span className="font-medium text-gray-700 text-sm">
                      {username || t('user')}
                    </span>
                    <span className="text-xs text-gray-500">Admin</span>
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
              <Menu.Items className="absolute right-0 w-56 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50">
                <div className="p-2">
                  <div className="flex items-center px-3 py-2">
                    <div className="flex-shrink-0">
                      <div className="w-10 h-10 rounded bg-primary flex items-center justify-center text-white overflow-hidden">
                        {' '}
                        {imageData ? (
                          <Image
                            src={imageData || '/placeholder.svg'}
                            width={40}
                            height={40}
                            alt=""
                            className="w-full h-full rounded object-cover"
                          />
                        ) : (
                          <span className="text-sm font-semibold">
                            {username?.charAt(0).toUpperCase() || 'X'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-medium text-gray-700">
                        {username || t('user')}
                      </p>
                      {currentUser?.email && (
                        <div className="flex items-center text-xs text-gray-500">
                          <EnvelopeIcon className="w-3 h-3 mr-1" />
                          <span className="truncate max-w-[130px] whitespace-nowrap">
                            {currentUser.email}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="py-1">
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/users/myprofile"
                        className={`${
                          active ? 'bg-primary text-white' : 'text-gray-700'
                        } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                      >
                        <UserIcon className="h-4 w-4 mr-2" />
                        {t('yourProfile')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/access-requests"
                        className={`${
                          active ? 'bg-primary text-white' : 'text-gray-700'
                        } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                      >
                        <ClipboardDocumentIcon className="h-4 w-4 mr-2" />
                        {t('accessRequests')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={handleLogout}
                        className={`${
                          active ? 'bg-primary text-white' : 'text-gray-700'
                        } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                      >
                        <ArrowLeftOnRectangleIcon className="h-4 w-4 mr-2" />
                        {t('logOut')}
                      </button>
                    )}
                  </Menu.Item>
                </div>
              </Menu.Items>
            </Transition>
          </Menu>

          <div className="relative" ref={notificationRef}>
            <NotificationPopup
              isOpen={showNotifications}
              notifications={notifData?.notifications || []}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
