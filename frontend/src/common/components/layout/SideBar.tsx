import { Fragment, useEffect, useState } from 'react';
import { motion, useAnimation, AnimatePresence } from 'framer-motion';
import { SideNavLinks } from './Menu';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { ChevronDown, Globe, LayoutGrid, X } from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import {
  closeMobileNav,
  selectMenuVisibility,
  selectMobileNavOpen,
  selectSidebarExpanded,
  setSidebarExpanded,
} from '@/common/redux/SidebarSlice';
import { branding } from '@/common/config/branding';
import Button from '@/common/components/ui/Button';
import { isModuleEnabled } from '@/common/utils/modules';
import { useMeQuery } from '@modules/auth/auth';
import { useDataspaceRoles } from '@/modules/dataspace/hooks';
import { dataspaceAccess, dataspaceOffered } from '@/modules/dataspace/roles';

const SIDEBAR_IS_OPEN_KEY = 'sidebar_isOpen';

type Workspace = 'main' | 'dataspace';
const WORKSPACE_HOME: Record<Workspace, string> = {
  main: '/home/dashboard',
  dataspace: '/dataspace',
};
const WORKSPACE_LAST_PATH_KEY: Record<Workspace, string> = {
  main: 'workspace_lastPath_main',
  dataspace: 'workspace_lastPath_dataspace',
};

// Remembers the last page visited in each workspace (per browser tab), so
// switching back returns the user where they left off instead of always to
// the workspace's home page. Best-effort: when sessionStorage is unavailable
// (private mode, blocked site data) it falls back to the home page.
function useWorkspaceNavigation() {
  const router = useRouter();
  const current: Workspace =
    router.pathname === '/dataspace' ||
    router.pathname.startsWith('/dataspace/')
      ? 'dataspace'
      : 'main';

  useEffect(() => {
    try {
      sessionStorage.setItem(WORKSPACE_LAST_PATH_KEY[current], router.asPath);
    } catch {
      // Storage unavailable — switching just falls back to the home page.
    }
  }, [current, router.asPath]);

  const goTo = (workspace: Workspace) => {
    if (workspace === current) return;
    let target = WORKSPACE_HOME[workspace];
    try {
      target =
        sessionStorage.getItem(WORKSPACE_LAST_PATH_KEY[workspace]) ?? target;
    } catch {
      // Storage unavailable — use the workspace's home page.
    }
    router.push(target);
  };

  return { current, goTo };
}

// Lets the user move between the main app and the Dataspace section, each
// with its own sidebar nav (see Menu.tsx's SideNavLinks). "Current workspace"
// is derived from the route rather than stored in Redux, so a reload or
// direct link into /dataspace always lands on the right sidebar with no
// separate state to keep in sync.
//
// Dataspace is only offered to users who pass the same gate the old
// "Dataspace" menu entry had (module flag + team/org membership), plus a
// dataspace role — someone with none is treated like a deployment with no
// dataspace, so the switcher is not offered at all. Someone already on a
// /dataspace route still gets the switcher, so there is always a way back out.
function useCanAccessDataspace() {
  const { data: userData } = useMeQuery('');
  const access = dataspaceAccess(useDataspaceRoles());
  return (
    isModuleEnabled('dataspace') &&
    !!userData?.team_org_membership &&
    dataspaceOffered(access)
  );
}

function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation();
  const { current, goTo } = useWorkspaceNavigation();
  const canAccessDataspace = useCanAccessDataspace();
  const inDataspace = current === 'dataspace';

  if (!inDataspace && !canAccessDataspace) return null;

  const mainLabel = branding.appName;
  const dataspaceLabel = t('menu.dataspaceWorkspace', {
    appName: branding.appName,
  });
  const options: {
    workspace: Workspace;
    label: string;
    description: string;
    Icon: typeof Globe;
  }[] = [
    {
      workspace: 'main',
      label: mainLabel,
      description: t('menu.mainWorkspaceDescription'),
      Icon: LayoutGrid,
    },
    {
      workspace: 'dataspace',
      label: t('menu.dataspace'),
      description: t('menu.dataspaceWorkspaceDescription'),
      Icon: Globe,
    },
  ];

  // Someone on a /dataspace page who has no access is only offered the way
  // back: the dataspace itself is not listed, as if it were not there.
  if (!collapsed && inDataspace && !canAccessDataspace) {
    const backLabel = t('menu.switchTo', { name: mainLabel });
    return (
      <div className="px-3 py-2 border-b border-gray-100">
        <button
          type="button"
          onClick={() => goTo('main')}
          className="inline-flex items-center w-full h-9 gap-2 px-2 text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-primary/10 text-primary flex-shrink-0">
            <LayoutGrid className="w-3.5 h-3.5" />
          </span>
          <span className="truncate flex-1 text-left">{backLabel}</span>
        </button>
      </div>
    );
  }

  // The collapsed sidebar is too narrow for the dropdown, and there are only
  // two workspaces, so a single button that jumps to the other one is enough.
  if (collapsed) {
    const switchLabel = t('menu.switchTo', {
      name: inDataspace ? mainLabel : dataspaceLabel,
    });
    return (
      <div className="flex justify-center px-3 py-2 border-b border-gray-100">
        <button
          type="button"
          onClick={() => goTo(inDataspace ? 'main' : 'dataspace')}
          title={switchLabel}
          aria-label={switchLabel}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10 text-primary hover:bg-primary/15 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
        >
          {inDataspace ? (
            <Globe className="w-4 h-4" />
          ) : (
            <LayoutGrid className="w-4 h-4" />
          )}
        </button>
      </div>
    );
  }

  return (
    <Menu as="div" className="relative px-3 py-2 border-b border-gray-100">
      {({ open }) => (
        <>
          <Menu.Button
            className={`inline-flex items-center w-full h-9 gap-2 px-2 text-sm font-medium text-gray-600 hover:text-gray-900 rounded-lg transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 ${
              open ? 'bg-gray-100 text-gray-900' : 'hover:bg-gray-100'
            }`}
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-primary/10 text-primary flex-shrink-0">
              {inDataspace ? (
                <Globe className="w-3.5 h-3.5" />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5" />
              )}
            </span>
            <span className="truncate flex-1 text-left">
              {inDataspace ? t('menu.dataspace') : mainLabel}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-gray-400 flex-shrink-0 transition-transform duration-150 ${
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
            <Menu.Items className="absolute left-3 right-3 mt-2 origin-top bg-white rounded-xl shadow-xl ring-1 ring-black/5 border border-gray-100 p-1.5 z-50 focus:outline-none">
              <div className="space-y-1">
                {options.map(({ workspace, label, description, Icon }) => {
                  const selected = workspace === current;
                  return (
                    <Menu.Item key={workspace}>
                      {({ active }) => (
                        // The current workspace reads as a tinted card with a
                        // filled icon tile rather than a trailing checkmark,
                        // matching the sidebar's own active-item treatment.
                        <button
                          type="button"
                          onClick={() => goTo(workspace)}
                          aria-current={selected ? 'true' : undefined}
                          className={`group flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-left transition-colors duration-150 ${
                            selected
                              ? 'bg-primary/5 ring-1 ring-inset ring-primary/20'
                              : active
                                ? 'bg-gray-50'
                                : ''
                          }`}
                        >
                          <span
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg flex-shrink-0 transition-colors duration-150 ${
                              selected
                                ? 'bg-primary text-white shadow-sm'
                                : `bg-gray-100 ${active ? 'text-gray-700' : 'text-gray-500'}`
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block truncate text-[13px] font-semibold ${
                                selected ? 'text-primary' : 'text-gray-800'
                              }`}
                            >
                              {label}
                            </span>
                            <span className="block truncate text-[11.5px] text-gray-500">
                              {description}
                            </span>
                          </span>
                        </button>
                      )}
                    </Menu.Item>
                  );
                })}
              </div>
            </Menu.Items>
          </Transition>
        </>
      )}
    </Menu>
  );
}

export default function SideBar() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const isOpen = useSelector(selectSidebarExpanded);
  const mobileMenuOpen = useSelector(selectMobileNavOpen);
  const [isMobile, setIsMobile] = useState(false);

  const controls = useAnimation();

  // Restore the last expanded/collapsed state on mount. The toggle button
  // (now in TopBar) writes to Redux; we mirror Redux to localStorage so the
  // choice survives reloads.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem(SIDEBAR_IS_OPEN_KEY);
    if (saved !== null) {
      dispatch(setSidebarExpanded(saved === 'true'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(SIDEBAR_IS_OPEN_KEY, String(isOpen));
    }
  }, [isOpen]);

  const closeMobileMenu = () => dispatch(closeMobileNav());

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    if (typeof window !== 'undefined') {
      checkMobile();
      window.addEventListener('resize', checkMobile);
      return () => window.removeEventListener('resize', checkMobile);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && !isMobile) {
      controls.start({
        width: isOpen ? '260px' : '70px',
        transition: { duration: 0.3, ease: 'easeInOut' },
      });
    }
  }, [isOpen, isMobile, controls]);

  const isMenuVisible = useSelector(selectMenuVisibility);
  if (!isMenuVisible) return null;

  if (isMobile) {
    return (
      <>
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="blur-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[9998]"
              onClick={closeMobileMenu}
            />
          )}
        </AnimatePresence>

        <motion.div
          initial={{ x: '-100%', opacity: 0 }}
          animate={
            mobileMenuOpen ? { x: 0, opacity: 1 } : { x: '-100%', opacity: 0 }
          }
          transition={{ duration: 0.3, ease: 'easeInOut' }}
          className="fixed left-0 top-0 bottom-0 w-64 bg-white border-r border-gray-100 z-[9999] flex flex-col"
        >
          <div className="h-16 flex items-center justify-between px-6 border-b border-gray-100 flex-shrink-0">
            <Image
              src={branding.logos.main}
              width={130}
              height={36}
              alt={branding.appName}
              className="h-8 w-auto max-w-full object-contain"
              priority
            />
            <Button
              variant="ghost"
              icon={X}
              onClick={closeMobileMenu}
              aria-label={t('shared.closeNavigation')}
            />
          </div>
          <WorkspaceSwitcher />
          <div className="flex-1 overflow-y-auto">
            <SideNavLinks isOpen={true} onNavigate={closeMobileMenu} />
          </div>
        </motion.div>
      </>
    );
  }

  return (
    <motion.div
      animate={controls}
      initial={{ width: isOpen ? '260px' : '70px' }}
      className="bg-white h-screen flex flex-col fixed left-0 top-0 z-[501] border-r border-gray-100 overflow-hidden"
    >
      <div className="h-16 flex items-center justify-center flex-shrink-0 border-b border-gray-100 px-2">
        {isOpen ? (
          <motion.div
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, delay: 0.1 }}
          >
            <Image
              src={branding.logos.main}
              width={120}
              height={32}
              alt={branding.appName}
              className="h-8 w-auto max-w-full object-contain"
              priority
            />
          </motion.div>
        ) : (
          <Image
            src={branding.logos.loader}
            width={22}
            height={22}
            alt={branding.appName}
            className="h-[22px] w-auto object-contain"
            priority
          />
        )}
      </div>

      <WorkspaceSwitcher collapsed={!isOpen} />

      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        <SideNavLinks isOpen={isOpen} />
      </div>
    </motion.div>
  );
}
