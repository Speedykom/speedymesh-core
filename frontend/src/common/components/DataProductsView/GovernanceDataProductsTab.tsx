import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Accordion,
  AccordionBody,
  AccordionHeader,
  AccordionList,
  Button,
  Card,
  TextInput,
} from '@tremor/react';
import parse from 'html-react-parser';
import { useTranslation } from 'react-i18next';
import SchemaTable from './SchemaTable';
import UsersTable from './UsersTable';
import AccessRequestsTable from './AccessRequestsTable';

const QuillEditor = dynamic(() => import('react-quill'), {
  ssr: false,
  loading: () => <p>...</p>,
});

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

export default function GovernanceDataProductsTab() {
  const { t } = useTranslation();
  const [content, setContent] = useState<string>('');
  const [accordionState, setAccordionState] = useState<AccordionState>(
    defaultAccordionState
  );

  const toggleAccordion = (key: keyof AccordionState) => {
    setAccordionState((prevState) => ({
      ...prevState,
      [key]: !prevState[key],
    }));
  };

  const [rulesEditable, setRulesEditable] = useState<boolean>(true);
  const [rulesTitle, setRulesTitle] = useState<string>('');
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
            <SchemaTable />
          </AccordionBody>
        </Accordion>
        <Accordion
          className={`${accordionState.auditsOpen ? '' : 'bg-[#F5F5F5]'}`}
          defaultOpen={accordionState.auditsOpen}
        >
          <AccordionHeader
            className="text-sm font-medium text-tremor-content-strong dark:text-dark-tremor-content-strong"
            onClick={() => toggleAccordion('auditsOpen')}
          >
            {t('dataProductsGovernance.audits')}
          </AccordionHeader>
          <AccordionBody>
            <UsersTable />
          </AccordionBody>
        </Accordion>
        <Accordion
          className={`${accordionState.rulesOpen ? '' : 'bg-[#F5F5F5]'}`}
          defaultOpen={accordionState.rulesOpen}
        >
          <AccordionHeader
            className="text-sm font-medium text-tremor-content-strong dark:text-dark-tremor-content-strong"
            onClick={() => toggleAccordion('rulesOpen')}
          >
            {t('dataProductsGovernance.rules')}
          </AccordionHeader>
          <AccordionBody>
            <Card className="space-y-4">
              <div className="space-y-2">
                {rulesEditable ? (
                  <>
                    <div className="space-y-2">
                      <p className="text-black font-medium">
                        {t('dataProductsGovernance.rulesTitle')}
                      </p>
                      <TextInput
                        type="text"
                        placeholder={t(
                          'dataProductsGovernance.rulesTitlePlaceholder'
                        )}
                        value={rulesTitle}
                        onChange={(e) => setRulesTitle(e.target.value)}
                      />
                    </div>
                    <p className="text-black font-medium">
                      {t('dataProductsGovernance.rulesDescription')}
                    </p>
                    <QuillEditor
                      value={content}
                      onChange={setContent}
                      theme="snow"
                      placeholder={t('dataProductsGovernance.QuillPlaceholder')}
                    />
                  </>
                ) : (
                  <>
                    <p className="text-black font-semibold text-xl">
                      {rulesTitle}
                    </p>
                    {parse(content)}
                  </>
                )}
              </div>
              <div className="flex justify-end gap-x-2">
                {rulesEditable ? (
                  <>
                    <Button
                      variant="primary"
                      className="w-28 h-9 tracking-wide bg-[#3B82F6]"
                    >
                      {t('dataProductsGovernance.cancelButton')}
                    </Button>
                    <Button
                      variant="primary"
                      className="w-28 h-9 tracking-wide bg-[#3B82F6]"
                      onClick={() => setRulesEditable(!rulesEditable)}
                    >
                      {t('dataProductsGovernance.modifyButton')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      className="w-30 h-9 tracking-wide bg-[#3B82F6]"
                      onClick={() => setRulesEditable(!rulesEditable)}
                    >
                      {t('dataProductsGovernance.rulesEditBtn')}
                    </Button>
                    <Button
                      color="red"
                      variant="primary"
                      className="w-30 h-9 tracking-wide"
                      onClick={() => setRulesEditable(!rulesEditable)}
                    >
                      {t('dataProductsGovernance.rulesDeleteBtn')}
                    </Button>
                  </>
                )}
              </div>
            </Card>
          </AccordionBody>
        </Accordion>
      </AccordionList>
    </section>
  );
}
