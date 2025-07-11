import { useEffect, useState } from 'react';
import {
  Accordion,
  AccordionBody,
  AccordionHeader,
  AccordionList,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';
import { useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useGetDataProductUsersQuery } from '@/modules/data-product/data-product';
import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';

interface AccordionState {
  accessManagementOpen: boolean;
  auditsOpen: boolean;
  rulesOpen: boolean;
}

const defaultAccordionState: AccordionState = {
  accessManagementOpen: true,
  auditsOpen: false,
  rulesOpen: false,
};

export default function GovernanceDataProductsTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const currentUser = useSelector(selectCurrentUser);
  const [accordionState, setAccordionState] = useState<AccordionState>(
    defaultAccordionState
  );
  const [canViewAccessRequests, setCanViewAccessRequests] =
    useState<boolean>(false);

  const {
    data: usersData,
    isLoading: isUsersLoading,
    error: usersError,
  } = useGetDataProductUsersQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id }
  );

  const toggleAccordion = (key: keyof AccordionState) => {
    setAccordionState((prevState) => ({
      ...prevState,
      [key]: !prevState[key],
    }));
  };

  useEffect(() => {
    if (usersData && currentUser) {
      const currentUserData = usersData.find(
        (user: { user_id: string; permissions: string[] }) =>
          user.user_id === currentUser.id
      );
      const hasOwnerPermission =
        currentUserData?.permissions?.includes('owner');
      setCanViewAccessRequests(!!hasOwnerPermission);
    } else if (usersError || !usersData) {
      setCanViewAccessRequests(false); // Hide AccessRequestsTable on error or no data
    }
  }, [usersData, usersError, currentUser]);

  return (
    <section className="my-6">
      <AccordionList className="space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Accordion
            className={`rounded-lg shadow-sm border border-gray-200 ${
              accordionState.accessManagementOpen ? 'bg-white' : 'bg-gray-50'
            } transition-colors duration-200`}
            defaultOpen={accordionState.accessManagementOpen}
          >
            <AccordionHeader
              className="text-base font-semibold text-gray-800 dark:text-dark-tremor-content-strong p-4 flex justify-between items-center hover:bg-gray-100 transition-colors duration-200 rounded-t-lg"
              onClick={() => toggleAccordion('accessManagementOpen')}
            >
              {t('dataProductsGovernance.accessManagement')}
              <motion.div
                animate={{
                  rotate: accordionState.accessManagementOpen ? 180 : 0,
                }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown className="h-5 w-5 text-gray-600" />
              </motion.div>
            </AccordionHeader>
            <AccordionBody className="space-y-6 p-4 border-t border-gray-200">
              <div>
                <p className="font-semibold text-gray-700 text-lg mb-2">
                  {t('dataProductsGovernance.accessManagementUsersLabel')}
                </p>
                <UsersTable data={usersData} isLoading={isUsersLoading} />
              </div>
              {!isUsersLoading && canViewAccessRequests && (
                <div>
                  <p className="font-semibold text-gray-700 text-lg mb-2">
                    {t(
                      'dataProductsGovernance.accessManagementAccessRequestsLabel'
                    )}
                  </p>
                  <AccessRequestsTable />
                </div>
              )}
            </AccordionBody>
          </Accordion>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
        >
          <Accordion
            className={`rounded-lg shadow-sm border border-gray-200 ${
              accordionState.auditsOpen ? 'bg-white' : 'bg-gray-50'
            } transition-colors duration-200`}
            defaultOpen={accordionState.auditsOpen}
          >
            <AccordionHeader
              className="text-base font-semibold text-gray-800 dark:text-dark-tremor-content-strong p-4 flex justify-between items-center hover:bg-gray-100 transition-colors duration-200 rounded-t-lg"
              onClick={() => toggleAccordion('auditsOpen')}
            >
              {t('dataProductsGovernance.audits')}{' '}
              <motion.div
                animate={{
                  rotate: accordionState.auditsOpen ? 180 : 0,
                }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown className="h-5 w-5 text-gray-600" />
              </motion.div>
            </AccordionHeader>
            <AccordionBody className="space-y-6 p-4 border-t border-gray-200">
              <p className="text-gray-600">Audit content goes here.</p>
            </AccordionBody>
          </Accordion>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2 }}
        >
          <Accordion
            className={`rounded-lg shadow-sm border border-gray-200 ${
              accordionState.rulesOpen ? 'bg-white' : 'bg-gray-50'
            } transition-colors duration-200`}
            defaultOpen={accordionState.rulesOpen}
          >
            <AccordionHeader
              className="text-base font-semibold text-gray-800 dark:text-dark-tremor-content-strong p-4 flex justify-between items-center hover:bg-gray-100 transition-colors duration-200 rounded-t-lg"
              onClick={() => toggleAccordion('rulesOpen')}
            >
              {t('dataProductsGovernance.rules')}{' '}
              <motion.div
                animate={{
                  rotate: accordionState.rulesOpen ? 180 : 0,
                }}
                transition={{ duration: 0.2 }}
              >
                <ChevronDown className="h-5 w-5 text-gray-600" />
              </motion.div>
            </AccordionHeader>
            <AccordionBody className="space-y-6 p-4 border-t border-gray-200">
              <p className="text-gray-600">Rules content goes here.</p>
            </AccordionBody>
          </Accordion>
        </motion.div>
      </AccordionList>
    </section>
  );
}
