import React from 'react';
import { useRouter } from 'next/router';
import { useGetDataContractQuery } from '../../modules/data-contract/data-contract';
import Layout from '@/common/components/Dashboard/Layout';
import { useTranslation } from 'react-i18next';

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();

  const {
    data: contract,
    error,
    isLoading,
  } = useGetDataContractQuery(String(id));

  if (isLoading) {
    return (
      <Layout>
        <div>{t('loading')}</div>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout>
        <div>{t('errorLoadingContractDetails')}</div>
      </Layout>
    );
  }

  if (!contract) {
    return (
      <Layout>
        <div>{t('contractNotFound')}</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mx-2">
        <h1 className="text-xl font-bold mb-2">{contract.name}</h1>
        <div>
          <p>
            <strong>{t('owner')}:</strong> {contract.owner_name}
          </p>
          <p>
            <strong>{t('description')}:</strong> {contract.description}
          </p>
          <p>
            <strong>{t('status')}:</strong> {contract.status}
          </p>
          <p>
            <strong>{t('version')}:</strong> {contract.version}
          </p>
          <p>
            <strong>{t('termsConditions')}:</strong> {contract.terms_conditions}
          </p>
        </div>
      </div>
    </Layout>
  );
}
