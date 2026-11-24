'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  ChevronDown,
  Compass,
  LogOut,
  Mail,
  Menu as MenuIcon,
  PanelLeftClose,
  PanelLeftOpen,
  User as UserIconLucide,
  X,
} from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import { Joyride, STATUS, type EventData } from 'react-joyride';
import {
  clearCredentials,
  selectCurrentUser,
  selectCurrentUserId,
  useLogoutFromHopMutation,
  useLogoutMutation,
} from '@/modules/auth/auth';
import {
  selectMobileNavOpen,
  selectSidebarExpanded,
  setSidebarExpanded,
  toggleMobileNav,
} from '@/common/redux/SidebarSlice';
import {
  selectEntryCalloutRequested,
  dismissEntryCallout,
} from '@/common/redux/TourSlice';
import TourGuideModal from '@/common/components/tour/TourGuideModal';
import {
  JOYRIDE_OPTIONS,
  JOYRIDE_STYLES,
} from '@/common/components/tour/GuidedTour';
import { TourTooltip } from '@/common/components/tour/TourTooltip';
import { useRoleTour } from '@/common/components/tour/useRoleTour';
import Breadcrumbs from '@/common/components/ui/Breadcrumbs';
import { reportGlobalError } from '@/common/utils/globalNotificationStore';
import NotificationPopup from './NotificationPopup';
import { runLogout } from '@/modules/auth/logout';
import {
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
} from '@/common/redux/notificationsApi';
import {
  useGetUserAvatarQuery,
  useGetUserRolesQuery,
} from '@/modules/user/user';
import { store } from '@/common/redux/store';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
import { Avatar } from '@/common/components/ui/Avatar';
import Button from '@/common/components/ui/Button';
import GlobalSearch from '@/modules/search/components/GlobalSearch';

interface LanguageOption {
  code: string;
  name: string;
  flag: string;
}

interface TopBarProps {
  /** Set to false on pages rendered without the SideBar (e.g. a standalone
   * landing page) to hide the sidebar-toggle/breadcrumb cluster and the
   * padding reserved for the sidebar's width. Defaults to true. */
  showSidebarToggle?: boolean;
}

export default function TopBar({ showSidebarToggle = true }: TopBarProps) {
  const myId = selectCurrentUserId(store.getState());
  const isSidebarExpanded = useSelector(selectSidebarExpanded);
  const isMobileNavOpen = useSelector(selectMobileNavOpen);
  // The +16px on top of the sidebar width gives the toggle button visible
  // breathing room from the sidebar edge instead of butting right up against it.
  const sidebarPadding = !showSidebarToggle
    ? ''
    : isSidebarExpanded
      ? 'md:pl-[276px]'
      : 'md:pl-[86px]';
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
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  // Defaults to true (badge hidden) so there's no flash of a badge before
  // the real localStorage value is checked.
  const [tourEntrySeen, setTourEntrySeen] = useState(true);
  const showEntryCallout = useSelector(selectEntryCalloutRequested);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // The guided tour of the person's role, or null for a role that has none:
  // "Take a tour" is only offered to a role with a tour.
  const roleTour = useRoleTour();

  // "Take a tour" only auto-runs once — after that it's just a menu item, and
  // someone who skipped the auto-run has no cue it's still there. A dot
  // badge on it until they've opened it themselves (however they found out
  // about it — the auto-tour or otherwise) fixes that discoverability gap.
  const markTourEntrySeen = () => {
    setTourEntrySeen(true);
    if (!roleTour) return;
    try {
      window.localStorage.setItem(roleTour.storageKeys.entry, '1');
    } catch {
      // ignore — worst case the badge shows again next time
    }
  };

  // Skipping the tour dispatches requestEntryCallout — react to it by
  // opening our own profile menu (Headless UI's Menu has no controlled
  // `open` prop, so a click on its own button is the standard way to
  // toggle it programmatically) so the one-step callout below has a real,
  // mounted "Take a tour" item to spotlight.
  useEffect(() => {
    if (!showEntryCallout) return;
    menuButtonRef.current?.click();
    // Being shown the callout is at least as good as clicking the item
    // yourself — clear the badge too, not just the callout, so it doesn't
    // keep advertising an item the admin was just pointed at directly.
    markTourEntrySeen();

    // Safety net: react-joyride's own "target not found" retry path can
    // leave a single-step tour like this one stuck (its index goes out of
    // bounds without ever reaching FINISHED/SKIPPED), and if the admin
    // closes the menu some other way (clicking elsewhere, Escape) without
    // hitting "Got it", the target unmounts and the callout never gets a
    // dismiss event either — either way, without this it stays "on"
    // forever and re-opens the menu on every subsequent page load. Bound
    // it instead of relying on a dismiss event that might never come.
    const timeout = setTimeout(() => dispatch(dismissEntryCallout()), 10000);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showEntryCallout]);

  const handleEntryCalloutEvent = (data: EventData) => {
    if (data.status === STATUS.FINISHED || data.status === STATUS.SKIPPED) {
      dispatch(dismissEntryCallout());
    }
  };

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
    const outcome = await runLogout({ logout, logoutFromHop });
    if (outcome === 'logout-failed') {
      // Stay signed in so the user can try again; clearing the credentials
      // here would hide that the session was never ended on the server.
      reportGlobalError('logout-failed', t('user.profile.somethingWentWrong'));
      return;
    }
    dispatch(clearCredentials());
    router.push('/');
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

  const isNotificationsFetchingRef = useRef(isNotificationsFetching);
  const isUnreadCountFetchingRef = useRef(isUnreadCountFetching);

  useEffect(() => {
    isNotificationsFetchingRef.current = isNotificationsFetching;
    isUnreadCountFetchingRef.current = isUnreadCountFetching;
  }, [isNotificationsFetching, isUnreadCountFetching]);

  useEffect(() => {
    if (isConnected) {
      if (!isNotificationsFetchingRef.current) {
        refetchNotifications();
      }
      if (!isUnreadCountFetchingRef.current) {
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

  const { data: roles } = useGetUserRolesQuery();
  const validRoles = [
    'super_admin',
    'organization_admin',
    'team_admin',
    'standard_user',
  ];

  // validRoles is ordered most-privileged first — pick the highest-privilege role the
  // user actually has, not whichever one the API happened to list first.
  const displayRole =
    validRoles.find((vr) => roles?.roles.includes(vr)) ?? 'unknown';

  useEffect(() => {
    if (!roleTour) return;
    try {
      setTourEntrySeen(
        window.localStorage.getItem(roleTour.storageKeys.entry) === '1'
      );
    } catch {
      setTourEntrySeen(true);
    }
  }, [roleTour]);

  const toggleSidebar = () => {
    dispatch(setSidebarExpanded(!isSidebarExpanded));
  };

  return (
    <div className="fixed top-0 left-0 right-0 bg-white z-30 h-16 shadow-sm border-b border-gray-100">
      <div
        className={`flex justify-between items-center h-full pl-4 ${sidebarPadding} pr-4 md:pr-8`}
      >
        <div className="flex items-center min-w-0 gap-3">
          {showSidebarToggle && (
            <>
              <button
                onClick={() => dispatch(toggleMobileNav())}
                className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
                aria-label={
                  isMobileNavOpen
                    ? t('shared.closeNavigation')
                    : t('shared.openNavigation')
                }
                aria-expanded={isMobileNavOpen}
              >
                {isMobileNavOpen ? (
                  <X className="w-5 h-5" />
                ) : (
                  <MenuIcon className="w-5 h-5" />
                )}
              </button>

              <button
                onClick={toggleSidebar}
                className="hidden md:inline-flex items-center justify-center p-2 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
                aria-label={
                  isSidebarExpanded
                    ? t('shared.collapseSidebar')
                    : t('shared.expandSidebar')
                }
              >
                {isSidebarExpanded ? (
                  <PanelLeftClose className="w-5 h-5" />
                ) : (
                  <PanelLeftOpen className="w-5 h-5" />
                )}
              </button>
              <div
                className="hidden md:block h-6 w-px bg-gray-200"
                aria-hidden
              />
              <div className="hidden md:block min-w-0">
                <Breadcrumbs />
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 lg:gap-4">
          <Menu as="div" className="relative inline-block text-left">
            {({ open }) => (
              <>
                <Menu.Button
                  className={`inline-flex items-center h-10 gap-2 pl-1.5 pr-2.5 text-sm font-medium text-gray-600 hover:text-gray-900 rounded-lg transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 ${
                    open ? 'bg-gray-100 text-gray-900' : 'hover:bg-gray-100'
                  }`}
                >
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-primary/10 text-primary text-[11px] font-bold tracking-wide">
                    {currentLanguage.flag}
                  </span>
                  <span className="hidden sm:inline">
                    {currentLanguage.name}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-gray-400 transition-transform duration-150 ${
                      open ? 'rotate-180' : ''
                    }`}
                  />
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
                  <Menu.Items className="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-xl shadow-lg ring-1 ring-black/5 focus:outline-none z-50 border border-gray-100 py-1.5">
                    {languages.map((language) => {
                      const isCurrent = currentLanguage.code === language.code;
                      return (
                        <Menu.Item key={language.code}>
                          {({ active }) => (
                            <button
                              onClick={() => changeLanguage(language.code)}
                              className={`flex items-center gap-3 w-full px-3 py-2 text-sm transition-colors duration-100 ${
                                isCurrent
                                  ? 'text-primary font-medium'
                                  : active
                                    ? 'bg-gray-50 text-gray-900'
                                    : 'text-gray-700'
                              }`}
                            >
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-md text-[11px] font-bold ${
                                  isCurrent
                                    ? 'bg-primary/10 text-primary'
                                    : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                {language.flag}
                              </span>
                              {language.name}
                            </button>
                          )}
                        </Menu.Item>
                      );
                    })}
                  </Menu.Items>
                </Transition>
              </>
            )}
          </Menu>

          <GlobalSearch />

          <div className="relative" ref={notificationRef}>
            <Button
              ref={notificationButtonRef}
              variant="ghost"
              size="lg"
              icon={Bell}
              onClick={() => setShowNotifications(!showNotifications)}
              className={
                showNotifications ? 'bg-primary/10 text-primary' : undefined
              }
              aria-label={t('notifications.title')}
              aria-expanded={showNotifications}
              badge={
                unreadCountData?.count > 0 ? (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-semibold leading-none flex items-center justify-center ring-2 ring-white ${
                      unreadCountData.count > 9 ? 'text-[9px]' : ''
                    }`}
                  >
                    {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
                  </span>
                ) : undefined
              }
            />
            <NotificationPopup
              isOpen={showNotifications}
              notifications={notifData?.notifications || []}
            />
          </div>

          <Menu as="div" className="relative inline-block text-left">
            {({ open }) => (
              <>
                <Menu.Button
                  ref={menuButtonRef}
                  data-testid="user-menu"
                  className={`inline-flex items-center gap-2.5 pl-1 pr-2.5 py-1 rounded-lg transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 ${
                    open ? 'bg-gray-100' : 'hover:bg-gray-50'
                  }`}
                >
                  <Avatar
                    imageSrc={imageData}
                    firstName={currentUser?.given_name}
                    lastName={currentUser?.family_name}
                    name={username}
                    size="sm"
                  />
                  <div className="hidden md:flex flex-col items-start leading-tight">
                    <span className="text-sm font-semibold text-gray-800">
                      {username || t('topbar.user')}
                    </span>
                    <span className="text-[11px] font-medium text-primary">
                      {t(`roleLabels.${displayRole}`)}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-gray-400 transition-transform duration-150 ${
                      open ? 'rotate-180' : ''
                    }`}
                  />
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
                  <Menu.Items className="absolute right-0 w-64 mt-2 origin-top-right bg-white rounded-xl shadow-lg ring-1 ring-black/5 focus:outline-none z-50 border border-gray-100 overflow-hidden">
                    <div className="p-4 border-b border-gray-100 bg-gray-50/50">
                      <div className="flex items-center gap-3">
                        <Avatar
                          imageSrc={imageData}
                          firstName={currentUser?.given_name}
                          lastName={currentUser?.family_name}
                          name={username}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">
                            {username || t('topbar.user')}
                          </p>
                          <p className="text-[11px] font-medium text-primary mb-0.5">
                            {t(`roleLabels.${displayRole}`)}
                          </p>
                          {currentUser?.email && (
                            <div className="flex items-center text-[11px] text-gray-500 gap-1 min-w-0">
                              <Mail className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">
                                {currentUser.email}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="py-1.5">
                      <Menu.Item>
                        {({ active }) => (
                          <Link
                            href="/my-profile"
                            className={`flex items-center gap-3 w-full px-3 py-2 text-sm transition-colors duration-100 ${
                              active
                                ? 'bg-gray-50 text-gray-900'
                                : 'text-gray-700'
                            }`}
                          >
                            <UserIconLucide className="h-4 w-4 text-gray-500" />
                            {t('topbar.yourProfile')}
                          </Link>
                        )}
                      </Menu.Item>
                      {roleTour && (
                        <Menu.Item>
                          {({ active }) => (
                            <button
                              data-testid="open-guide"
                              onClick={() => {
                                setGuideModalOpen(true);
                                if (!tourEntrySeen) markTourEntrySeen();
                              }}
                              className={`flex items-center gap-3 w-full px-3 py-2 text-sm transition-colors duration-100 ${
                                active
                                  ? 'bg-gray-50 text-gray-900'
                                  : 'text-gray-700'
                              }`}
                            >
                              <span className="relative shrink-0">
                                <Compass className="h-4 w-4 text-gray-500" />
                                {!tourEntrySeen && (
                                  <span
                                    className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-danger rounded-full ring-2 ring-white"
                                    data-testid="open-guide-badge"
                                  />
                                )}
                              </span>
                              {t('topbar.guide')}
                            </button>
                          )}
                        </Menu.Item>
                      )}
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            data-testid="user-logout"
                            onClick={handleLogout}
                            className={`flex items-center gap-3 w-full px-3 py-2 text-sm transition-colors duration-100 ${
                              active
                                ? 'bg-red-50 text-red-700'
                                : 'text-gray-700'
                            }`}
                          >
                            <LogOut
                              className={`h-4 w-4 ${active ? 'text-red-600' : 'text-gray-500'}`}
                            />
                            {t('topbar.logOut')}
                          </button>
                        )}
                      </Menu.Item>
                    </div>
                  </Menu.Items>
                </Transition>
              </>
            )}
          </Menu>
        </div>
      </div>
      <TourGuideModal
        isOpen={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
      />
      {showEntryCallout && (
        <Joyride
          run
          steps={[
            {
              target: '[data-testid="open-guide"]',
              title: t('superAdminTour.entryCallout.title'),
              // Only a role that can ask the guide something is told about it.
              content: t(
                roleTour?.hasAssistant
                  ? 'superAdminTour.entryCallout.content'
                  : 'superAdminTour.entryCallout.contentTourOnly'
              ),
              placement: 'left',
              skipBeacon: true,
            },
          ]}
          onEvent={handleEntryCalloutEvent}
          tooltipComponent={TourTooltip}
          options={JOYRIDE_OPTIONS}
          styles={JOYRIDE_STYLES}
          locale={{ last: t('superAdminTour.entryCallout.gotIt') }}
        />
      )}
    </div>
  );
}
