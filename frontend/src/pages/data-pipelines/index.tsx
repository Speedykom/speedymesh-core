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

export default function DataPipelinesPage() {
  return (
    <Layout>
      <div className="px-4 max-w-6xl">
        <div className="flex flex-row justify-between h-20 items-center">
          <h1 className="font-semibold text-lg">Data Pipelines</h1>
          <Button variant="primary" size="md" className="h-10">
            Add Data Pipeline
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
              placeholder="Filter by ..."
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
          <Card className="w-[360px] space-y-1">
            <div className="flex flex-row">
              <div className="basis-5/6">
                <p className="font-semibold text-xl">MPox Cases</p>
                <p className="text-gray-500 text-sm">Sudan</p>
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
                <span className="font-bold">10</span> Consumer(s)
              </p>
              <p className="text-gray-500 text-sm">
                Last Update : 07/11/2024 21:50
              </p>
            </div>
            <div className="flex flex-row gap-x-1 items-center">
              <HiUserGroup size={'20'} className="text-gray-500" />
              <span className="text-gray-500 text-sm">MoH Sudan</span>
            </div>
            <Callout
              title="Valid"
              color="green"
              icon={IoCheckmarkCircle}
              className="!p-[0.5rem] !my-2"
            />
            <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
              <Button variant="primary" className="basis-8/12">
                Save as Template
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <CiSaveDown2 className="text-3xl" />
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <RiDeleteBin6Line className="text-2xl" />
              </Button>
            </div>
          </Card>
          <Card className="w-[360px] space-y-1">
            <div className="flex flex-row">
              <div className="basis-5/6">
                <p className="font-semibold text-xl">Avian Influenza</p>
                <p className="text-gray-500 text-sm">South Africa</p>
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
                <span className="font-bold">1</span> Consumer(s)
              </p>
              <p className="text-gray-500 text-sm">
                Last Update : 07/11/2024 21:50
              </p>
            </div>
            <div className="flex flex-row gap-x-1 items-center">
              <HiUserGroup size={'20'} className="text-gray-500" />
              <span className="text-gray-500 text-sm">John Doe</span>
            </div>
            <Callout
              title="Valid"
              color="green"
              icon={IoCheckmarkCircle}
              className="!p-[0.5rem] !my-2"
            />
            <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
              <Button variant="primary" className="basis-8/12">
                Save as Template
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <CiSaveDown2 className="text-3xl" />
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <RiDeleteBin6Line className="text-2xl" />
              </Button>
            </div>
          </Card>
          <Card className="w-[360px] space-y-1">
            <div className="flex flex-row">
              <div className="basis-5/6">
                <p className="font-semibold text-xl">Monthly Rainfall</p>
                <p className="text-gray-500 text-sm">Cameroon</p>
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
                <span className="font-bold">2</span> Consumer(s)
              </p>
              <p className="text-gray-500 text-sm">
                Last Update : 07/11/2024 21:50
              </p>
            </div>
            <div className="flex flex-row gap-x-1 items-center">
              <HiUserGroup size={'20'} className="text-gray-500" />
              <span className="text-gray-500 text-sm">Environment Team X</span>
            </div>
            <Callout
              title="Invalid"
              color="red"
              icon={IoIosWarning}
              className="!p-[0.5rem] !my-2"
            />
            <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
              <Button variant="primary" className="basis-8/12">
                Save as Template
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <CiSaveDown2 className="text-3xl" />
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <RiDeleteBin6Line className="text-2xl" />
              </Button>
            </div>
          </Card>
          <Card className="w-[360px] space-y-1">
            <div className="flex flex-row">
              <div className="basis-5/6">
                <p className="font-semibold text-xl">Rabies Cases in Malawi</p>
                <p className="text-gray-500 text-sm">Malawi</p>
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
                <span className="font-bold">10</span> Consumer(s)
              </p>
              <p className="text-gray-500 text-sm">
                Last Update : 07/11/2024 21:50
              </p>
            </div>
            <div className="flex flex-row gap-x-1 items-center">
              <HiUserGroup size={'20'} className="text-gray-500" />
              <span className="text-gray-500 text-sm">MoH Malawi</span>
            </div>
            <Callout
              title="Valid"
              color="green"
              icon={IoCheckmarkCircle}
              className="!p-[0.5rem] !my-2"
            />
            <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
              <Button variant="primary" className="basis-8/12">
                Save as Template
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <CiSaveDown2 className="text-3xl" />
              </Button>
              <Button variant="light" className="basis-2/12 border rounded-md">
                <RiDeleteBin6Line className="text-2xl" />
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
