import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';
import AccessHistoryTable from './AccessRequestHistoryTab';
import { useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useGetDataProductUsersQuery } from '@/modules/data-product/data-product';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ShieldCheck, History } from 'lucide-react';
import Button from '@/common/components/ui/Button';

interface GovernanceDataProductsTabProps {
  dpId?: string;
}

export default function GovernanceDataProductsTab({
  dpId,
}: GovernanceDataProductsTabProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const currentUser = useSelector(selectCurrentUser);
  const [accordionOpen, setAccordionOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [canViewAccessRequests, setCanViewAccessRequests] = useState(false);

  const {
    data: usersData,
    isLoading: isUsersLoading,
    error: usersError,
  } = useGetDataProductUsersQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id }
  );

  useEffect(() => {
    if (usersData && currentUser) {
      const currentUserData = usersData.find(
        (user: { user_id: string; permissions: string[] }) =>
          user.user_id === currentUser.id
      );
      setCanViewAccessRequests(!!currentUserData?.permissions?.includes('own'));
    } else {
      setCanViewAccessRequests(false);
    }
  }, [usersData, usersError, currentUser]);

  return (
    <section className="flex flex-col gap-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden"
      >
        {/* Accordion header */}
        <Button
          variant="ghost"
          onClick={() => setAccordionOpen((v) => !v)}
          className="w-full justify-between px-5 py-4 rounded-none whitespace-normal"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-primary" />
            </div>
            <span className="text-sm font-semibold text-[#0b0b0b]">
              {t('dataProductsGovernance.accessManagement')}
            </span>
          </div>
          <motion.div
            animate={{ rotate: accordionOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <ChevronDown className="h-4 w-4 text-[#717171]" />
          </motion.div>
        </Button>

        {/* Accordion body */}
        <AnimatePresence initial={false}>
          {accordionOpen && (
            <motion.div
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="border-t border-[#ebe6e8] px-5 py-5 flex flex-col gap-6">
                {/* Users with access */}
                <div className="flex flex-col gap-3">
                  <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                    {t('dataProductsGovernance.accessManagementUsersLabel')}
                  </p>
                  <UsersTable data={usersData} isLoading={isUsersLoading} />
                </div>

                {/* Pending access requests — owner only */}
                {!isUsersLoading && canViewAccessRequests && (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                      {t(
                        'dataProductsGovernance.accessManagementAccessRequestsLabel'
                      )}
                    </p>
                    <AccessRequestsTable />
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Access Request History — owner only */}
      {canViewAccessRequests && dpId && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden"
        >
          <Button
            variant="ghost"
            onClick={() => setHistoryOpen((v) => !v)}
            className="w-full justify-between px-5 py-4 rounded-none whitespace-normal"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-blue-50 rounded-lg flex items-center justify-center shrink-0">
                <History className="w-4 h-4 text-blue-600" />
              </div>
              <span className="text-sm font-semibold text-[#0b0b0b]">
                {t('dataProductDetails.firstTabAccessRequestHistory')}
              </span>
            </div>
            <motion.div
              animate={{ rotate: historyOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronDown className="h-4 w-4 text-[#717171]" />
            </motion.div>
          </Button>

          <AnimatePresence initial={false}>
            {historyOpen && (
              <motion.div
                key="history-body"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="border-t border-[#ebe6e8] px-5 py-5">
                  <AccessHistoryTable dpId={dpId} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </section>
  );
}
