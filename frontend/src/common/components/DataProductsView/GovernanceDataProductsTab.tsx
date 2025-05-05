import React, { useEffect, useState } from 'react';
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
    <section className="my-2">
      <AccordionList>
        <Accordion
          className={`${
            accordionState.accessManagementOpen ? '' : 'bg-[#F5F5F5]'
          }`}
          defaultOpen={accordionState.accessManagementOpen}
        >
          <AccordionHeader
            className="text-sm font-medium text-tremor-content-strong dark:text-dark-tremor-content-strong"
            onClick={() => toggleAccordion('accessManagementOpen')}
          >
            {t('dataProductsGovernance.accessManagement')}
          </AccordionHeader>
          <AccordionBody className="space-y-1">
            <div>
              <p className="font-semibold">
                {t('dataProductsGovernance.accessManagementUsersLabel')}
              </p>
              <UsersTable data={usersData} isLoading={isUsersLoading} />
            </div>
            {!isUsersLoading && canViewAccessRequests && (
              <div>
                <p className="font-semibold">
                  {t(
                    'dataProductsGovernance.accessManagementAccessRequestsLabel'
                  )}
                </p>
                <AccessRequestsTable />
              </div>
            )}
          </AccordionBody>
        </Accordion>
      </AccordionList>
    </section>
  );
}
