import { useState, useEffect, ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import SideBar from './SideBar';
import { selectSidebarExpanded } from '@/common/redux/SidebarSlice';
import { PageLoader } from '../ui/PageLoader';
import { SuperAdminTour } from '../tour/SuperAdminTour';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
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
      <SuperAdminTour />
      <main className="flex min-h-screen">
        <SideBar />
        <div
          className={`w-full pt-16 ml-0 flex flex-col transition-[margin-left,width] duration-300 ease-in-out ${
            isSidebarExpanded
              ? 'md:ml-[260px] md:w-[calc(100%-260px)]'
              : 'md:ml-[70px] md:w-[calc(100%-70px)]'
          }`}
        >
          <div className="bg-[#f9fafb] flex-1">
            <div className="p-4 sm:p-6 lg:p-12">{children}</div>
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
