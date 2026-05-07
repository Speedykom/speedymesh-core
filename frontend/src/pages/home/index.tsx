import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import GrowthChart from './GrowthChart';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { Unauthorized } from '@/common/components/common/unauth';

function useCountUp(target: number, duration = 900, delay = 0) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        setValue(Math.round(eased * target));
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, delay);
    return () => clearTimeout(id);
  }, [target, duration, delay]);
  return value;
}

const cardContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } },
};

const cardItem = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

const activityContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.85 } },
};

const activityItem = {
  hidden: { opacity: 0, x: -16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.38, ease: 'easeOut' },
  },
};

export default function Home() {
  const { t } = useTranslation();
  const { data: rolesData, isLoading: rolesLoading } = useGetUserRolesQuery();

  const orgCount = useCountUp(8, 900, 220);
  const userCount = useCountUp(24, 900, 310);
  const pendingCount = useCountUp(5, 900, 400);
  const adminCount = useCountUp(8, 900, 490);

  if (rolesLoading) {
    return (
      <Layout>
        <TopBar route="home" />
        <div className="flex items-center justify-center h-full py-24">
          <p className="text-gray-500">{t('common.loading')}</p>
        </div>
      </Layout>
    );
  }

  if (!rolesData?.roles?.includes('super_admin')) {
    return (
      <Layout>
        <TopBar route="home" />
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar route="home" />
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased">
        <div className="max-w-[1120px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('homeDashboard.title')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('homeDashboard.welcomeBack')}
            </p>
          </motion.header>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6"
            variants={cardContainer}
            initial="hidden"
            animate="visible"
          >
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#5ca69e] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                  <path d="M9 22v-4h6v4" />
                  <path d="M8 6h.01" />
                  <path d="M16 6h.01" />
                  <path d="M12 6h.01" />
                  <path d="M12 10h.01" />
                  <path d="M12 14h.01" />
                  <path d="M16 10h.01" />
                  <path d="M16 14h.01" />
                  <path d="M8 10h.01" />
                  <path d="M8 14h.01" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {orgCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.totalOrganisations')}
                </div>
              </div>
            </motion.div>

            {/* Card 2 — Active Users */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#00426b] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {userCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.activeUsers')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#f5a200] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 6v6l4 2" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {pendingCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.pendingInvitations')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#655dfc] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {adminCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.organisationAdmins')}
                </div>
              </div>
            </motion.div>
          </motion.div>

          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.5 }}
          >
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="text-[17px] font-medium text-gray-900">
                {t('homeDashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                {t('homeDashboard.chartSubtitle')}
              </p>
            </div>
            <div className="p-6 pb-8">
              <GrowthChart />
            </div>
          </motion.div>

          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.62 }}
          >
            <div className="p-6">
              <h2 className="text-[17px] font-medium text-gray-900 mb-6">
                {t('homeDashboard.recentActivity')}
              </h2>

              <motion.div
                className="flex flex-col"
                variants={activityContainer}
                initial="hidden"
                animate="visible"
              >
                <motion.div
                  variants={activityItem}
                  className="flex items-start gap-4 py-5 border-b border-gray-100 first:pt-0"
                >
                  <div className="flex-shrink-0 mt-0.5 text-[#3b82f6]">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <line x1="19" x2="19" y1="8" y2="14" />
                      <line x1="22" x2="16" y1="11" y2="11" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-[14px] font-medium text-gray-900">
                      {t('homeDashboard.userInvited')}
                    </h3>
                    <p className="text-[13px] text-gray-500 mt-1">
                      {t('homeDashboard.event1Desc')}
                    </p>
                    <p className="text-[12px] text-gray-400 mt-1.5">
                      {t('homeDashboard.twoHoursAgo')}
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  variants={activityItem}
                  className="flex items-start gap-4 py-5 border-b border-gray-100"
                >
                  <div className="flex-shrink-0 mt-0.5 text-[#10b981]">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      <path d="m9 11 3 3L22 4" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-[14px] font-medium text-gray-900">
                      {t('homeDashboard.userActivated')}
                    </h3>
                    <p className="text-[13px] text-gray-500 mt-1">
                      {t('homeDashboard.event2Desc')}
                    </p>
                    <p className="text-[12px] text-gray-400 mt-1.5">
                      {t('homeDashboard.fourHoursAgo')}
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  variants={activityItem}
                  className="flex items-start gap-4 py-5 border-b border-gray-100"
                >
                  <div className="flex-shrink-0 mt-0.5 text-[#5ca69e]">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                      <path d="M9 22v-4h6v4" />
                      <path d="M8 6h.01" />
                      <path d="M16 6h.01" />
                      <path d="M12 6h.01" />
                      <path d="M12 10h.01" />
                      <path d="M12 14h.01" />
                      <path d="M16 10h.01" />
                      <path d="M16 14h.01" />
                      <path d="M8 10h.01" />
                      <path d="M8 14h.01" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-[14px] font-medium text-gray-900">
                      {t('homeDashboard.organisationCreated')}
                    </h3>
                    <p className="text-[13px] text-gray-500 mt-1">
                      {t('homeDashboard.event3Desc')}
                    </p>
                    <p className="text-[12px] text-gray-400 mt-1.5">
                      {t('homeDashboard.oneDayAgo')}
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  variants={activityItem}
                  className="flex items-start gap-4 py-5 last:border-0 last:pb-0"
                >
                  <div className="flex-shrink-0 mt-0.5 text-[#3b82f6]">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <line x1="19" x2="19" y1="8" y2="14" />
                      <line x1="22" x2="16" y1="11" y2="11" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-[14px] font-medium text-gray-900">
                      {t('homeDashboard.userInvited')}
                    </h3>
                    <p className="text-[13px] text-gray-500 mt-1">
                      {t('homeDashboard.event4Desc')}
                    </p>
                    <p className="text-[12px] text-gray-400 mt-1.5">
                      {t('homeDashboard.twoDaysAgo')}
                    </p>
                  </div>
                </motion.div>
              </motion.div>

              <motion.div
                className="mt-8 text-center pb-2"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.15, duration: 0.4 }}
              >
                <a
                  href="#"
                  className="text-[13.5px] font-medium text-[#5ca69e] hover:underline flex items-center justify-center gap-1"
                >
                  {t('homeDashboard.viewAllActivity')}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </a>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}
