import { useState, ReactNode } from 'react';
import { useSelector } from 'react-redux';
import SideBar from './SideBar';
import Drawer from '../ui/Drawer';
import { SideNavLinks } from './Menu';
import Image from 'next/image';
import { selectSidebarExpanded } from '@/common/redux/SidebarSlice';
import { branding } from '@/common/config/branding';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [showMobileNav, setShowMobileNav] = useState(false);
  const isSidebarExpanded = useSelector(selectSidebarExpanded);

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
            <div className="p-4 sm:p-6 lg:p-12">{children}</div>
          </div>
        </div>
      </main>
      {/* <Footer /> */}
    </>
  );
}
