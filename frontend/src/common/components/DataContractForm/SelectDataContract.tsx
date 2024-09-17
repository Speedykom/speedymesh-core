import { Card, ListItem, TextInput, List } from '@tremor/react';
import { RiSearchLine } from 'react-icons/ri';
import { IoCheckmarkCircleSharp } from 'react-icons/io5';
import React from 'react';

interface dataContract {
  dataContract: string;
}

const suggestionsDummyData: Array<dataContract> = [
  {
    dataContract: 'COVID-19-deaths',
  },
  {
    dataContract: 'MPox-sudan-cases',
  },
  {
    dataContract: 'Malaria-XYZ-21',
  },
];

export default function SelectDataContract({
  selectedIndex,
  setSelectedIndex,
  setCurrentPage,
}: {
  selectedIndex: number | null;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}) {
  return (
    <div>
      <div className="absolute top-6 space-y-2">
        <h1 className="font-semibold text-base">
          Search for an existing data contract
        </h1>
        <p className="text-gray-500 text-sm">
          You can either select an existing data contract or create a new one by
          pressing the <span className="font-bold">"Create Data Contract"</span>{' '}
          underlined button.
        </p>
      </div>
      <div className="space-y-5 mt-20">
        <TextInput
          icon={RiSearchLine}
          placeholder="Search for a data contract ..."
        />
        <Card className="w-full space-y-2">
          <h1 className="text-lg font-semibold">Suggestions</h1>
          <List>
            {suggestionsDummyData.map((e: dataContract, index: number) => (
              <ListItem key={index}>
                <span
                  className={`text-sm cursor-pointer ${
                    selectedIndex === index ? 'font-semibold underline' : ''
                  }`}
                  onClick={() => setSelectedIndex(index)}
                >
                  {e.dataContract}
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
          Data Contract not found ?
        </p>
        <div
          className="text-base text-blue-600 font-medium underline cursor-pointer"
          onClick={() => setCurrentPage(51)}
        >
          Create Data Contract
        </div>
      </div>
    </div>
  );
}
