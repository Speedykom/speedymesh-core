import { Card, ListItem, TextInput, List } from '@tremor/react';
import { RiSearchLine } from 'react-icons/ri';
import { IoCheckmarkCircleSharp } from 'react-icons/io5';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useListActiveDataContractsQuery } from '@/modules/data-contract/data-contract';
import { DataContract } from '@/modules/data-contract/interface';
import { useRouter } from 'next/router';

export default function SelectDataContract({
  selectedContractId,
  setSelectedContractId,
}: {
  selectedContractId: string | null;
  setSelectedContractId: React.Dispatch<React.SetStateAction<string | null>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [searchName, setSearchName] = useState<string>('');
  const { data, isLoading } = useListActiveDataContractsQuery({
    searchName,
    active: true,
  });

  return (
    <div>
      <div className="top-6 space-y-2">
        <h1 className="font-semibold text-base">
          {t('createProduct.searchTitle')}
        </h1>
        <p className="text-gray-500 text-sm">
          {t('createProduct.searchDesc1')}
          <span className="font-bold">
            {t('createProduct.searchDesc2')}
          </span>{' '}
          {t('createProduct.searchDesc3')}
        </p>
      </div>
      <div className="space-y-5 mt-20">
        <TextInput
          icon={RiSearchLine}
          placeholder={t('createProduct.searchTitle')}
          value={searchName}
          onChange={(e) => setSearchName(e.target?.value)}
        />
        <Card className="w-full space-y-2">
          <h1 className="text-lg font-semibold">
            {t('createProduct.searchSugg')}
            <span className="text-red-500">
              {' '}
              {t('addDataProduct.starIndicator')}{' '}
            </span>
          </h1>
          <List>
            {isLoading ? (
              <p>{t('dataContract.loading')}</p>
            ) : (
              data
                ?.slice(0, 5)
                ?.map((response: DataContract, index: number) => (
                  <ListItem key={index}>
                    <span
                      className={`text-sm cursor-pointer ${selectedContractId === response?.id ? 'font-semibold underline' : ''}`}
                      onClick={() => setSelectedContractId(response?.id)}
                    >
                      {response?.name}
                    </span>
                    <span>
                      {selectedContractId === response?.id && (
                        <IoCheckmarkCircleSharp size={20} />
                      )}
                    </span>
                  </ListItem>
                ))
            )}
          </List>
        </Card>
      </div>
      <div
        className={
          selectedContractId === '' ? 'flex flex-col items-end my-4' : 'hidden'
        }
      >
        <p className="text-xs font-medium text-gray-500">
          {t('createProduct.searchRedirMsg')}
        </p>
        <div
          className="text-base text-blue-600 font-medium underline cursor-pointer"
          onClick={() => router.push('/data-contracts')}
        >
          {t('createProduct.searchRedirBtn')}
        </div>
      </div>
    </div>
  );
}
