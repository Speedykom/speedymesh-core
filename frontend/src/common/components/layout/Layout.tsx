import { ReactNode } from 'react';
import { useSelector } from 'react-redux';
import SideBar from './SideBar';
import { selectSidebarExpanded } from '@/common/redux/SidebarSlice';
import { branding } from '@/common/config/branding';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const isSidebarExpanded = useSelector(selectSidebarExpanded);

  return (
    <>
      <main className="flex min-h-screen">
        <SideBar />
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
