import { useState } from 'react';
import ContractCard from '../components/ContractCard';
import { Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { useListDataContractsQuery } from '../data-contract';
import type { DataContract } from '../interface';
import { Plus } from 'lucide-react';
import { useSearch } from '@/common/context/SearchContext';

export default function DataContractsList() {
  const { searchQuery } = useSearch();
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
    searchName: searchQuery,
  });

  const renderPagination = () => {
    if (!defaultPageSize || !data || data?.length === 0) return null;
    const totalPages = Math.ceil(data.length / defaultPageSize);
    const startItem = (currentPage - 1) * defaultPageSize + 1;
    const endItem = Math.min(currentPage * defaultPageSize, data.length);

    return (
      <div className="flex flex-col sm:flex-row justify-end items-center mt-4 space-y-2 sm:space-y-0">
        <div className="mr-0 sm:mr-4">
          {t('pagination.showing')} {startItem} – {endItem} {t('pagination.of')}{' '}
          {data?.length}
        </div>
        <div className="flex space-x-2 p-2">
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(currentPage - 1)}
          >
            &larr; {t('pagination.prev')}
          </Button>
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(currentPage + 1)}
          >
            {t('pagination.next')} &rarr;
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
          className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4"
          data-testid="dc-card-item"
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
    <div className="p-4">
      <nav className="mb-5 flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0">
        <div className="ml-auto">
          <div
            onClick={(event) => {
              event.preventDefault();
              setAddComponent(true);
            }}
            className="flex flex-row cursor-pointer items-center justify-center"
          >
            <button
              data-testid="dc-add-button"
              className="flex items-center gap-4 p-2 bg-transparent border-none cursor-pointer hover:bg-gray-50 rounded-sm transition-colors duration-200"
            >
              <div className="w-8 h-8 bg-primary-200 rounded-md flex items-center justify-center">
                <Plus size={50} className="text-primary" strokeWidth={2.5} />
              </div>
              <span className="text-base font-medium text-primary-600">
                {t('dataContract.addDataContract.addButton')}
              </span>
            </button>
          </div>
        </div>
      </nav>
      <ul
        role="list"
        className="flex list-none flex-wrap -mx-2 mt-2"
        data-testid="dc-list"
      >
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
