import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  UserIcon,
  ChevronDownIcon,
  ArrowLeftOnRectangleIcon,
  GlobeAltIcon,
  EnvelopeIcon,
} from '@heroicons/react/24/solid';
import {
  BellIcon,
  ClipboardDocumentIcon,
  LinkIcon,
} from '@heroicons/react/24/outline';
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
interface LanguageOption {
  code: string;
  name: string;
  flag: string;
}

export default function TopBar() {
  const myId = selectCurrentUserId(store.getState());

  const {
    data: avatarData,
    isLoading,
    isError,
  } = useGetUserAvatarQuery(myId ?? '', { skip: !myId });

  const [imageData, setImageData] = useState(avatarData || '');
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
  return (
    <div className="absolute top-0 left-0 right-0 bg-transparent z-[500] h-16">
      <div className="flex justify-between items-center h-full md:px-8">
        <div className="flex items-center space-x-5"></div>
        <div className="flex items-center space-x-4">
          <button
            ref={notificationButtonRef}
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 hover:bg-gray-100 rounded-full relative"
          >
            <BellIcon className="h-6 w-6 text-gray-700" />
            {unreadCountData?.count > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full text-xs w-5 h-5 flex items-center justify-center">
                {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
              </span>
            )}
          </button>
          <Menu as="div" className="relative inline-block text-left">
            <div>
              <Menu.Button className="inline-flex items-center justify-center md:px-3 py-2 rounded-md bg-gray-100 hover:bg-gray-200 transition-colors">
                <div className="flex items-center">
                  <GlobeAltIcon className="h-5 w-5 text-gray-700" />
                  <span className="hidden md:block ml-2 text-sm font-medium text-gray-700">
                    {currentLanguage.name}
                  </span>
                  <span className="md:hidden ml-1 text-xs font-medium text-gray-700">
                    {currentLanguage.flag}
                  </span>
                  <ChevronDownIcon className="ml-2 h-4 w-4 text-gray-600" />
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
              <Menu.Items className="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-0">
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
              <Menu.Button className="inline-flex items-center justify-center">
                <div className="flex items-center space-x-1 md:space-x-2">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-[#00764B] text-white">
                    {imageData != '' ? (
                      <Image
                        src={imageData}
                        width={50}
                        height={50}
                        alt=""
                        className="w-full h-full rounded-full"
                      />
                    ) : (
                      <span className="text-sm font-semibold">
                        {username?.charAt(0).toUpperCase() || 'X'}
                      </span>
                    )}
                  </div>
                  <div className="hidden md:flex flex-col items-start">
                    <span className="font-medium text-gray-700 text-sm">
                      {username || t('user')}
                    </span>
                  </div>
                  <ChevronDownIcon className="h-4 w-4 text-gray-700" />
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
              <Menu.Items className="absolute right-0 w-56 mt-2 origin-top-right bg-white rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-0">
                <div className="p-2 border-b border-gray-100">
                  <div className="flex items-center px-3 py-2">
                    <div className="flex-shrink-0">
                      <div className="w-10 h-10 rounded-full bg-[#00764B] flex items-center justify-center text-white">
                        {imageData != '' ? (
                          <Image
                            src={imageData}
                            width={50}
                            height={50}
                            alt=""
                            className="w-full h-full rounded-full"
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
                          active ? 'bg-[#00764B] text-white' : 'text-gray-700'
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
                          active ? 'bg-[#00764B] text-white' : 'text-gray-700'
                        } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                      >
                        <ClipboardDocumentIcon className="h-4 w-4 mr-2" />
                        {t('accessRequests')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/cohis-integration"
                        className={`${
                          active ? 'bg-[#00764B] text-white' : 'text-gray-700'
                        } flex items-center w-full px-4 py-2 text-sm group transition-colors`}
                      >
                        <LinkIcon className="h-4 w-4 mr-2" />
                        {t('cohisIntegration.title')}
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={handleLogout}
                        className={`${
                          active ? 'bg-[#00764B] text-white' : 'text-gray-700'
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
