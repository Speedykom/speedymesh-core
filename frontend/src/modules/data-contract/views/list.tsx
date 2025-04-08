import React, { useState } from 'react';
import ContractCard from '../components/ContractCard';
import { Button, TextInput } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { useListDataContractsQuery } from '../data-contract';
import { DataContract } from '../interface';
import { RiSearchLine } from 'react-icons/ri';
import { MdAddBox } from 'react-icons/md';

export default function DataContractsList() {
  const [searchName, setSearchName] = useState('');

  const [addComponent, setAddComponent] = useState(false);
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const defaultPageSize = 6;

  const closePanel = () => {
    setAddComponent(false);
  };

  const renderSkeletons = () => (
    <>
      {[...Array(3)].map((_, i) => (
        <div
          key={i}
          role="status"
          className="max-w-[600px] animate-pulse space-y-5 m-5 mt-7"
        >
          <div className="h-2.5 bg-gray-300 rounded-full w-[90px] mb-4"></div>
          <div className="h-5 bg-gray-300 rounded-full w-[200px] mb-4"></div>
          <div className="h-3 bg-gray-300 rounded-full w-[130px] mb-4"></div>
          <div className="h-7 bg-gray-300 rounded-full w-[300px] mb-4"></div>
          <div className="h-12 bg-gray-300 rounded-full w-[350px] mb-4"></div>
        </div>
      ))}
    </>
  );

  // @ts-ignore
  const { data, isLoading } = useListDataContractsQuery({
    searchName,
  });

  const renderPagination = () => {
    if (!defaultPageSize || !data || data?.length == 0) return null;

    const totalPages = Math.ceil(data.length / defaultPageSize);
    const startItem = (currentPage - 1) * defaultPageSize + 1;
    const endItem = Math.min(currentPage * defaultPageSize, data.length);

    return (
      <div className="flex justify-end items-center mt-4">
        <div className="mr-4">
          {t('showing')} {startItem} – {endItem} {t('of')} {data?.length}
        </div>
        <div className="flex space-x-2 p-2">
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(currentPage - 1)}
          >
            &larr; {t('prev')}
          </Button>
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(currentPage + 1)}
          >
            {t('next')} &rarr;
          </Button>
        </div>
      </div>
    );
  };

  const renderContracts = () => {
    if (!data || !Array.isArray(data)) {
      return <p>{t('dataContract.noContractsAvailableMessage')}</p>;
    }

    const startIndex = (currentPage - 1) * defaultPageSize;
    const endIndex = startIndex + defaultPageSize;
    const filteredContracts = data.slice(startIndex, endIndex);

    if (filteredContracts.length === 0) {
      return <p>{t('dataContract.noContractsFoundMessage')}</p>;
    }

    return filteredContracts.map((response: DataContract, index: number) => {
      return (
        <li
          key={index}
          className="w-full sm:w-full md:w-1/2 lg:w-1/3 px-2 mb-4"
        >
          <ContractCard
            id={response?.id}
            title={response?.name}
            version={response?.version}
            description={response?.description}
            status={response?.status}
            team={response?.team}
          />
        </li>
      );
    });
  };
  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('dataContract.title')}</h2>
        </div>
        <div>
          <div
            onClick={(event) => {
              event.preventDefault();
              setAddComponent(true);
            }}
            className="flex flex-row cursor-pointer items-center justify-center"
          >
            <MdAddBox
              size={40}
              color="00764B"
              className="rounded-md flex-shrink-0"
            />
            <Button
              variant="light"
              className=" border-0 w-32 w-auto whitespace-nowrap"
            >
              {t('dataContract.createDataContract.addButton')}
            </Button>
          </div>
        </div>
      </nav>
      <div className="flex flex-row gap-x-3 items-center my-2">
        <TextInput
          value={searchName}
          onChange={(e) => setSearchName(e.target.value)}
          icon={RiSearchLine}
          className="py-1 max-w-md z-50"
          placeholder={t('dataProduct.searchPlaceholder')}
        />
        {/* Removed as the teams endpoint is not available */}
        {/* <div>
          <Select defaultValue="" placeholder={t('dataContract.team')}>
            <SelectItem value="Health" onClick={() => setTeam('Health')}>
              Health
            </SelectItem>
            <SelectItem value="Media" onClick={() => setTeam('Media')}>
              Media
            </SelectItem>
          </Select>
        </div> */}
      </div>
      <ul role="list" className="flex list-none flex-wrap -mx-2 mt-2">
        {isLoading ? (
          renderSkeletons()
        ) : data ? (
          data.length > 0 ? (
            renderContracts()
          ) : (
            <p>{t('dataContract.noContractsFoundMessage')}</p>
          )
        ) : (
          <p>{t('dataContract.noContractsAvailableMessage')}</p>
        )}
      </ul>
      {renderPagination()}
      {addComponent && (
        <AddDataContract panelState={addComponent} closePanel={closePanel} />
      )}
    </div>
  );
}
