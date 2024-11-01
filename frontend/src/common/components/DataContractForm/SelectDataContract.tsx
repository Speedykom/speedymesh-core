import { Card, ListItem, TextInput, List } from '@tremor/react';
import { RiSearchLine } from 'react-icons/ri';
import { IoCheckmarkCircleSharp } from 'react-icons/io5';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useListDataContractsQuery } from '../../../modules/data-contract/data-contract';
import { DataContract } from '@/modules/data-contract/interface';

export default function SelectDataContract({
  selectedIndex,
  setSelectedIndex,
  setCurrentPage,
}: {
  selectedIndex: number | null;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}) {
  const { t } = useTranslation();
  const { data: dataContracts } = useListDataContractsQuery({});

  return (
    <div>
      <div className="absolute top-6 space-y-2">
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
          placeholder="Search for a data contract ..."
        />
        <Card className="w-full space-y-2">
          <h1 className="text-lg font-semibold">
            {t('createProduct.searchSugg')}
          </h1>
          <List>
            {dataContracts?.data?.map((el: DataContract, index: number) => (
              <ListItem key={index}>
                <span
                  className={`text-sm cursor-pointer ${
                    selectedIndex === index ? 'font-semibold underline' : ''
                  }`}
                  onClick={() => setSelectedIndex(index)}
                >
                  {el.data_product && el.data_product.name}
                </span>
                <span>
                  {selectedIndex === index && (
                    <IoCheckmarkCircleSharp size={20} />
                  )}
                </span>
              </ListItem>
            ))}
          </List>
        </Card>
      </div>
      <div
        className={
          selectedIndex === null ? 'flex flex-col items-end my-4' : 'hidden'
        }
      >
        <p className="text-xs font-medium text-gray-500">
          {t('createProduct.searchRedirMsg')}
        </p>
        <div
          className="text-base text-blue-600 font-medium underline cursor-pointer"
          onClick={() => setCurrentPage(51)}
        >
          {t('createProduct.searchRedirBtn')}
        </div>
      </div>
    </div>
  );
}
