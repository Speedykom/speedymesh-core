import React, { useState } from 'react';
import ContractCard from '../components/ContractCard';
import { Button, Select, SelectItem } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { useListDataContractsQuery } from '../data-contract';
import PaginatedDataContracts from '../components/paginatedDC';

export default function DataContractsList() {
  const [team, setTeam] = useState<string>('');
  const [searchName, setSearchName] = useState('');
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  const [addComponent, setAddComponent] = useState(false);
  const { t } = useTranslation();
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
    team,
    page: currentPageIndex.toString(),
  });

  // @ts-ignore
  const totalPages = data?.n;

  // @ts-ignore
  const filteredContracts = data?.data;

  const renderContracts = () => {
    if (!filteredContracts || !Array.isArray(filteredContracts)) {
      return <p>{t('dataContract.noContractsAvailableMessage')}</p>;
    }

    if (filteredContracts.length === 0) {
      return <p>{t('dataContract.noContractsFoundMessage')}</p>;
    }

    return filteredContracts.map((contract, index) => {
      return (
        <li key={index} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
          <ContractCard
            id={contract.id}
            title={contract.name}
            owner={contract.team}
            description={contract.description}
            version={contract.version}
            last_update={contract.last_update}
            noConsumer={contract.noConsumer}
            status={contract.status}
            validation={contract.validation}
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
      <div className="flex flex-row gap-x-3 items-center my-2">
        <input
          type="text"
          placeholder={t('dataContract.searchPlaceholderDC')}
          className="w-60 border border-gray-300 rounded-md p-2 outline-none"
          value={searchName}
          onChange={(e) => setSearchName(e.target.value)}
        />
        <div>
          <Select defaultValue="" placeholder={t('dataContract.team')}>
            <SelectItem value="Health" onClick={() => setTeam('Health')}>
              Health
            </SelectItem>
            <SelectItem value="Media" onClick={() => setTeam('Media')}>
              Media
            </SelectItem>
          </Select>
        </div>
        <div>
          <Select defaultValue="">
            {/* I need to modify or add new method to get all data products in data product view (django part) */}
            <SelectItem value="1">Option One</SelectItem>
            <SelectItem value="2">Option Two</SelectItem>
            <SelectItem value="3">Option Three</SelectItem>
          </Select>
        </div>
      </div>
      <ul role="list" className="flex list-none flex-wrap -mx-2">
        {isLoading ? (
          renderSkeletons()
        ) : filteredContracts ? (
          filteredContracts.length > 0 ? (
            renderContracts()
          ) : (
            <p>{t('dataContract.noContractsFoundMessage')}</p>
          )
        ) : (
          <p>{t('dataContract.noContractsAvailableMessage')}</p>
        )}
      </ul>
      <div className="flex justify-center">
        <PaginatedDataContracts
          page={currentPageIndex}
          totalPages={totalPages}
          setCurrentPageIndex={setCurrentPageIndex}
        />
      </div>
      {addComponent && (
        <AddDataContract panelState={addComponent} closePanel={closePanel} />
      )}
    </div>
  );
}
