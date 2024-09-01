import Layout from '@/common/components/Dashboard/Layout';
import {
  Button,
  Callout,
  Card,
  Select,
  SelectItem,
  TextInput,
} from '@tremor/react';
import { IoIosSearch } from 'react-icons/io';
import { HiUserGroup } from 'react-icons/hi2';
import { IoCheckmarkCircle } from 'react-icons/io5';
import { CiSaveDown2 } from 'react-icons/ci';
import { RiDeleteBin6Line } from 'react-icons/ri';
import Image from 'next/image';
import { IoIosWarning } from 'react-icons/io';
import { useTranslation } from 'react-i18next';

const validColors = [
  'green',
  'red',
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'orange',
  'amber',
  'yellow',
  'lime',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
] as const;

type ColorType = (typeof validColors)[number];

const dummyCardData = [
  {
    title: 'MPox Cases',
    location: 'Sudan',
    consumers: 10,
    lastUpdate: '07/11/2024 21:50',
    userGroup: 'MoH Sudan',
    status: 'Valid',
    statusColor: 'green' as ColorType,
    statusIcon: IoCheckmarkCircle,
  },
  {
    title: 'Avian Influenza',
    location: 'South Africa',
    consumers: 1,
    lastUpdate: '07/11/2024 21:50',
    userGroup: 'John Doe',
    status: 'Valid',
    statusColor: 'green' as ColorType,
    statusIcon: IoCheckmarkCircle,
  },
  {
    title: 'Monthly Rainfall',
    location: 'Cameroon',
    consumers: 2,
    lastUpdate: '07/11/2024 21:50',
    userGroup: 'Environment Team X',
    status: 'Invalid',
    statusColor: 'red' as ColorType,
    statusIcon: IoIosWarning,
  },
  {
    title: 'Rabies Cases in Malawi',
    location: 'Malawi',
    consumers: 10,
    lastUpdate: '07/11/2024 21:50',
    userGroup: 'MoH Malawi',
    status: 'Valid',
    statusColor: 'green' as ColorType,
    statusIcon: IoCheckmarkCircle,
  },
];

export default function DataPipelinesPage() {
  const { t } = useTranslation();
  return (
    <Layout>
      <div className="px-4 max-w-6xl">
        <div className="flex flex-row justify-between h-20 items-center">
          <h1 className="font-semibold text-lg">Data Pipelines</h1>
          <Button variant="primary" size="md" className="h-10">
            {t('dataPipelines.title')}
          </Button>
        </div>
        <div className="flex justify-between">
          <TextInput
            icon={IoIosSearch}
            placeholder="Search..."
            className="w-[350px]"
          />
          <div>
            <Select
              defaultValue=""
              placeholder={t('dataPipelines.filterPlaceholder')}
              className="w-32"
            >
              <SelectItem value="1">Consumers(s)</SelectItem>
              <SelectItem value="2">Last Update</SelectItem>
              <SelectItem value="3">Valid</SelectItem>
              <SelectItem value="3">Invalid</SelectItem>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 my-6 mx-w-4xl">
          {dummyCardData.map((card, index) => (
            <Card key={index} className="w-[360px] space-y-1">
              <div className="flex flex-row">
                <div className="basis-5/6">
                  <p className="font-semibold text-xl">{card.title}</p>
                  <p className="text-gray-500 text-sm">{card.location}</p>
                </div>
                <div className="basis-1/6">
                  <Image
                    src={'/data-pipeline-icon.png'}
                    width="30"
                    height="30"
                    alt="data pipeline icon"
                  />
                </div>
              </div>
              <div>
                <p className="text-sm text-gray-500">
                  <span className="font-bold">{card.consumers}</span>{' '}
                  {t('dataPipelines.consumers')}
                </p>
                <p className="text-gray-500 text-sm">
                  {t('dataPipelines.lastUpdate')} {card.lastUpdate}
                </p>
              </div>
              <div className="flex flex-row gap-x-1 items-center">
                <HiUserGroup size={'20'} className="text-gray-500" />
                <span className="text-gray-500 text-sm">{card.userGroup}</span>
              </div>
              <Callout
                title={
                  card.status === 'Valid'
                    ? t('dataPipelines.validB')
                    : t('dataPipelines.invalidB')
                }
                color={card.statusColor}
                icon={card.statusIcon}
                className="!p-[0.5rem] !my-2"
              />
              <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
                <Button variant="primary" className="basis-8/12">
                  {t('dataPipelines.saveBtn')}
                </Button>
                <Button
                  variant="light"
                  className="basis-2/12 border rounded-md"
                >
                  <CiSaveDown2 className="text-3xl" />
                </Button>
                <Button
                  variant="light"
                  className="basis-2/12 border rounded-md"
                >
                  <RiDeleteBin6Line className="text-2xl" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </Layout>
  );
}
