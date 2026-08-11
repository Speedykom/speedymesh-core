import { useEffect, useState } from 'react';
import { motion, useAnimation, AnimatePresence } from 'framer-motion';
import { SideNavLinks } from './Menu';
import Image from 'next/image';
import { Menu } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import {
  selectMenuVisibility,
  selectSidebarExpanded,
  setSidebarExpanded,
} from '@/common/redux/SidebarSlice';
import { branding } from '@/common/config/branding';

const SIDEBAR_IS_OPEN_KEY = 'sidebar_isOpen';

export default function SideBar() {
  const dispatch = useDispatch();
  const isOpen = useSelector(selectSidebarExpanded);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const toggleMobileMenu = () => setMobileMenuOpen((prev) => !prev);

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
        <div className="fixed top-4 left-4 z-[9999]">
          <button
            onClick={toggleMobileMenu}
            className="bg-white rounded-full p-2 border border-gray-200 shadow-md text-gray-600 hover:text-primary transition-colors duration-300"
            aria-label="Open navigation"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="blur-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[9998]"
              onClick={toggleMobileMenu}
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
          <div className="h-16 flex items-center px-6 border-b border-gray-100 flex-shrink-0">
            <Image
              src={branding.logos.main}
              width={130}
              height={36}
              alt={branding.appName}
              className="h-9 w-auto max-w-full object-contain"
              priority
            />
          </div>
          <div className="flex-1 overflow-y-auto">
            <SideNavLinks isOpen={true} />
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
              className="h-9 w-auto max-w-full object-contain"
              priority
            />
          </motion.div>
        ) : (
          <Image
            src={branding.logos.favicon}
            width={22}
            height={22}
            alt={branding.appName}
            className="h-[22px] w-auto object-contain"
            priority
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        <SideNavLinks isOpen={isOpen} />
      </div>
    </motion.div>
  );
}
