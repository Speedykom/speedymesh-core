import React, { useState } from 'react';
import {
  Accordion,
  AccordionBody,
  AccordionHeader,
  AccordionList,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import SchemaTable from './SchemaTable';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';
import { DataProduct } from '@/modules/data-product/interface';

interface AccordionState {
  accessManagementOpen: boolean;
  schemaOpen: boolean;
  auditsOpen: boolean;
  rulesOpen: boolean;
}

const defaultAccordionState: AccordionState = {
  accessManagementOpen: true,
  schemaOpen: false,
  auditsOpen: false,
  rulesOpen: false,
};

export default function GovernanceDataProductsTab({
  schema,
}: {
  schema: DataProduct['discovery_port']['metadata']['schema'];
}) {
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
        <Accordion
          className={`${accordionState.schemaOpen ? '' : 'bg-[#F5F5F5]'}`}
          defaultOpen={accordionState.schemaOpen}
        >
          <AccordionHeader
            className="text-sm font-medium text-tremor-content-strong dark:text-dark-tremor-content-strong"
            onClick={() => toggleAccordion('schemaOpen')}
          >
            {t('dataProductsGovernance.schema')}
          </AccordionHeader>
          <AccordionBody>
            <SchemaTable fields={schema.fields} />
          </AccordionBody>
        </Accordion>
      </AccordionList>
    </section>
  );
}
