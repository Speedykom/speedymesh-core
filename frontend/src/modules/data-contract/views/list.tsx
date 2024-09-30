import React, { useState } from 'react';
import ContractCard from '../components/ContractCard';
import { Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { DataContractQueries } from '@/lib/Queries';
import { useQuery } from 'react-query';

export default function DataContractsList() {
  const [searchInput, setSearchInput] = useState('');
  const [addComponent, setAddComponent] = useState(false);
  const { t } = useTranslation();
  const closePanel = () => {
    setAddComponent(false);
  };

  const { isLoading, data: filteredContracts } = useQuery({
    queryKey: ['data-contracts'],
    queryFn: DataContractQueries.fetchDataContracts,
  });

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

  const renderContracts = () =>
    filteredContracts &&
    Array.isArray(filteredContracts.data) &&
    filteredContracts.data.map(
      (
        contract: {
          name: string;
          team: string;
          description: string;
          version: string;
          last_update: string;
        },
        index: React.Key | null | undefined
      ) => (
        <li key={index} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
          <ContractCard
            title={contract.name}
            owner={contract.team}
            description={contract.description}
            version={contract.version}
            last_update={contract.last_update}
          />
        </li>
      )
    );

  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('dataContract.title')}</h2>
          <p className="mt-2 text-gray-600">
            {t('dataContract.titleDescription')}
          </p>
        </div>
        <div>
          <Button
            className="bg-prim hover:bg-prim-hover border-0"
            onClick={(event) => {
              event.preventDefault();
              setAddComponent(true);
            }}
          >
            {t('dataContract.createDataContract.addButton')}
          </Button>
        </div>
      </nav>
      <input
        type="text"
        placeholder="Search"
        className="w-full border border-gray-300 rounded-md p-2 mb-3"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <ul role="list" className="flex list-none flex-wrap -mx-2">
        {isLoading ? renderSkeletons() : renderContracts()}
      </ul>
      {addComponent && (
        <AddDataContract panelState={addComponent} closePanel={closePanel} />
      )}
    </div>
  );
}
