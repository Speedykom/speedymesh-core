import React, { useState } from 'react';
import {
  Accordion,
  AccordionBody,
  AccordionHeader,
  AccordionList,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';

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
  const [accordionState, setAccordionState] = useState<AccordionState>(
    defaultAccordionState
  );

  const toggleAccordion = (key: keyof AccordionState) => {
    setAccordionState((prevState) => ({
      ...prevState,
      [key]: !prevState[key],
    }));
  };

  const [userForbidden, setUserForbidden] = useState<boolean>(false);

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
              <UsersTable />
            </div>
            {!userForbidden && (
              <div>
                <p className="font-semibold">
                  {t(
                    'dataProductsGovernance.accessManagementAccessRequestsLabel'
                  )}
                </p>
                <AccessRequestsTable setUserForbidden={setUserForbidden} />
              </div>
            )}
          </AccordionBody>
        </Accordion>
      </AccordionList>
    </section>
  );
}
