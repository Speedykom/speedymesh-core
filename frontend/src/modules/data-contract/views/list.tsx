import React, { useState } from 'react';
import ContractCard from '../components/ContractCard';
import { Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';

const contracts = [
  {
    title: 'Covid Data',
    owner: 'MoH Sudan',
    status: 'Passed',
    noConsumer: 2,
    description: 'All covid 19 data, updated every day',
    validation: 'Valid',
  },
  {
    title: 'Avian Influenza Data',
    owner: 'South Africa',
    status: 'Passed',
    noConsumer: 2,
    description: 'All influenza data, updated every week',
    validation: 'Invalid',
  },
  {
    title: 'Rainfall Data',
    owner: 'Cameroon',
    status: 'Passed',
    noConsumer: 2,
    description: 'All rainfall data, updated every week',
    validation: 'Valid',
  },
];

export default function DataContractsList() {
  const [searchInput, setSearchInput] = useState('');
  const [addComponent, setAddComponent] = useState(false);
  const { t } = useTranslation();
  const closePanel = () => {
    setAddComponent(false);
  };

  const filteredContracts = contracts.filter((contract) =>
    contract.title.toLowerCase().includes(searchInput.toLowerCase())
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
        {filteredContracts.map((contract, index) => (
          <li key={index} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
            <ContractCard
              title={contract.title}
              owner={contract.owner}
              status={contract.status}
              noConsumer={contract.noConsumer}
              description={contract.description}
              validation={contract.validation}
            />
          </li>
        ))}
      </ul>
      {addComponent && (
        <AddDataContract panelState={addComponent} closePanel={closePanel} />
      )}
    </div>
  );
}
