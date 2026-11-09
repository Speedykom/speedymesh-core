import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';
import AccessHistoryTable from './AccessRequestHistoryTab';
import { useRouter } from 'next/router';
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
  const [accordionOpen, setAccordionOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);

  const {
    data: usersData,
    isLoading: isUsersLoading,
    error: usersError,
    refetch: refetchUsers,
  } = useGetDataProductUsersQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id }
  );

  const usersErrorStatus =
    usersError && 'status' in usersError ? usersError.status : undefined;
  // Only a 403 says the caller does not own the product. Any other failure of the
  // users list must not hide the pending requests, which the server authorizes on
  // their own.
  const canViewAccessRequests =
    !isUsersLoading &&
    usersErrorStatus !== 403 &&
    (!!usersData || !!usersError);
  const usersErrorKey =
    usersErrorStatus === 403
      ? 'dataProductsGovernance.usersAccessOwnersOnly'
      : usersErrorStatus === 409
        ? 'dataProductsGovernance.usersAccessNotReady'
        : 'dataProductsGovernance.usersAccessLoadFailed';

  return (
    <section className="flex flex-col gap-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white border border-hairline rounded-lg overflow-hidden"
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
            <span className="text-sm font-semibold text-ink">
              {t('dataProductsGovernance.accessManagement')}
            </span>
          </div>
          <motion.div
            animate={{ rotate: accordionOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <ChevronDown className="h-4 w-4 text-muted" />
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
              <div className="border-t border-hairline px-5 py-5 flex flex-col gap-6">
                {/* Users with access */}
                <div className="flex flex-col gap-3">
                  <p className="text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductsGovernance.accessManagementUsersLabel')}
                  </p>
                  {usersError ? (
                    <div className="flex items-center gap-3">
                      <p className="text-sm text-muted">{t(usersErrorKey)}</p>
                      {usersErrorStatus !== 403 && (
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => refetchUsers()}
                        >
                          {t('buttons.retry')}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <UsersTable data={usersData} isLoading={isUsersLoading} />
                  )}
                </div>

                {/* Pending access requests — owner only */}
                {canViewAccessRequests && (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs font-semibold text-muted uppercase tracking-wide">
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
          className="bg-white border border-hairline rounded-lg overflow-hidden"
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
              <span className="text-sm font-semibold text-ink">
                {t('dataProductDetails.firstTabAccessRequestHistory')}
              </span>
            </div>
            <motion.div
              animate={{ rotate: historyOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronDown className="h-4 w-4 text-muted" />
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
                <div className="border-t border-hairline px-5 py-5">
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
