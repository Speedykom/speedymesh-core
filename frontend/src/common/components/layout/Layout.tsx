import { useState, useEffect, ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import SideBar from './SideBar';
import Drawer from '../ui/Drawer';
import { SideNavLinks } from './Menu';
import Image from 'next/image';
import { selectSidebarExpanded } from '@/common/redux/SidebarSlice';
import { PageLoader } from '../ui/PageLoader';
import { branding } from '@/common/config/branding';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const isSidebarExpanded = useSelector(selectSidebarExpanded);
  const router = useRouter();

  useEffect(() => {
    const start = () => setRouteLoading(true);
    const done = () => setRouteLoading(false);
    router.events.on('routeChangeStart', start);
    router.events.on('routeChangeComplete', done);
    router.events.on('routeChangeError', done);
    return () => {
      router.events.off('routeChangeStart', start);
      router.events.off('routeChangeComplete', done);
      router.events.off('routeChangeError', done);
    };
  }, [router]);

  return (
    <>
      <main className="flex min-h-screen">
        <SideBar />
        <Drawer
          title={branding.appName}
          placement="left"
          isOpen={showMobileNav}
          onClose={() => setShowMobileNav(false)}
        >
          <div className="px-4 py-4">
            <div className={`text-gray-500`}>
              <div className="px-4 flex items-center justify-center flex-col mx-4 my-auto">
                <Image
                  width={32}
                  height={32}
                  className={`h-auto`}
                  src={branding.logos.drawer}
                  alt="company-logo"
                />
              </div>
              <SideNavLinks isOpen={true} />
            </div>
          </div>
        </Drawer>
        <div
          className={`w-full pt-16 ml-0 transition-[margin-left] duration-300 ease-in-out ${
            isSidebarExpanded ? 'md:ml-[260px]' : 'md:ml-[70px]'
          }`}
        >
          <div className="bg-[#f9fafb]">
            <div className="p-12">{children}</div>
          </div>
        </div>
      </main>

      {/* Route-change overlay: sits below TopBar (z-30) and sidebar (z-[501]) */}
      {routeLoading && (
        <div
          className={`fixed top-16 right-0 bottom-0 z-20 flex items-center justify-center bg-gray-100 left-0 ${
            isSidebarExpanded ? 'md:left-[260px]' : 'md:left-[70px]'
          }`}
        >
          <PageLoader />
        </div>
      )}
      {/* <Footer /> */}
    </>
  );
}
