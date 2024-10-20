import { useListRequestsQuery } from '@/modules/admin/admin';
import {
  Table,
  Badge,
  TableHead,
  TableHeaderCell,
  Card,
  TableRow,
  TableCell,
  TableBody,
  Button,
} from '@tremor/react';
import Image from 'next/image';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa';

const data = [
  {
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Olivia Rhye',
      username: '@olivia',
    },
    team: 'Champions',
    resource: 'COVID-19 Deaths',
    country: 'Mozambique',
  },
  {
    profile: {
      image: '/dummy-prp/p2.png',
      name: 'Liam Smith',
      username: '@liam',
    },
    team: 'A-Team',
    resource: 'MPox',
    country: 'Canada',
  },
  {
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Ava Johnson',
      username: '@ava',
    },
    team: 'Crew',
    resource: 'DP-Rabies Cases in Malawi',
    country: 'Australia',
  },
  {
    profile: {
      image: '/dummy-prp/p2.png',
      name: 'Noah Brown',
      username: '@noah',
    },
    team: 'Edge',
    resource: 'Data Product 2',
    country: 'Brazil',
  },
];

export default function RequestList() {
  const { t } = useTranslation();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { data: testData } = useListRequestsQuery();
  return (
    <div>
      <div className="flex flex-row gap-x-2 justify-end my-3">
        <button className="text-primary font-medium underline">
          {t('requestList.addAdmin')}
        </button>
        <button className="text-primary font-medium underline">
          {t('requestList.exportCSVBtn')}
        </button>
      </div>
      <Card className="px-0 py-6">
        <div className="flex gap-x-2 px-4">
          <h1 className="font-semibold text-xl text-accent">
            {t('requestList.header')}
          </h1>
          <Badge className="font-normal bg-[#F9F5FF] border-[#E4E7EC] border-[1px] text-[#6941C6] ">
            100 {t('requestList.users')}
          </Badge>
        </div>
        <Table className="mt-5">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell className="pr-60">
                <div className="flex flex-row gap-x-2 items-center">
                  <input className="h-4 w-4" type="checkbox" />
                  <div className="text-accent">
                    {t('requestList.nameHeader')}
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.teamHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.resourceHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.countryHeader')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('requestList.teamsHeader')}
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((item) => (
              <>
                <TableRow>
                  <TableCell>
                    <div className="flex flex-row gap-x-2 items-center">
                      <input className="h-4 w-4" type="checkbox" />
                      <div className="flex flex-row gap-x-2 items-center">
                        <Image
                          src={item.profile.image}
                          alt="avatart"
                          width={45}
                          height={45}
                        />
                        <div>
                          <div className="text-accent font-medium">
                            {item.profile.name}
                          </div>
                          <div className="text-gray-500">
                            {item.profile.username}
                          </div>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-accent">{item.team}</TableCell>
                  <TableCell className="text-accent">{item.resource}</TableCell>
                  <TableCell className="text-accent">{item.country}</TableCell>
                  <TableCell className="space-x-1">
                    <Button className="px-2 py-1 bg-[#C1FFE2] border-[1px] border-secondary text-secondary hover:bg-[#C1FFE2] hover:text-secondary">
                      {t('requestList.approveBtn')}
                    </Button>
                    <Button className="px-2 py-1 bg-[#ffecee] border-[1px] border-[#E70013] hover:border-[#E70013] text-[#E70013] hover:bg-[#ffecee] hover:text-[#E70013]">
                      {t('requestList.denyBtn')}
                    </Button>
                  </TableCell>
                </TableRow>
              </>
            ))}
          </TableBody>
        </Table>
        <div className="min-w-5xl flex justify-between flex-row mt-2 px-4">
          <button className="flex flex-row gap-x-1 items-center px-2 py-1 border-[1px] border-[#D0D5DD] rounded-md">
            <FaArrowLeft className="text-accent" />
            <div className="font-medium text-accent">
              {t('paginationPrevBtn')}
            </div>
          </button>
          <div className="flex flex-row gap-x-5">
            <div className="cursor-pointer font-bold">1</div>
            <div className="cursor-pointer">2</div>
            <div className="cursor-pointer">3</div>
            <div>...</div>
            <div className="cursor-pointer">8</div>
            <div className="cursor-pointer">9</div>
            <div className="cursor-pointer">10</div>
          </div>
          <button className="flex flex-row gap-x-1 items-center px-2 py-1 border-[1px] border-[#D0D5DD] rounded-md">
            <div className="font-medium text-accent">
              {t('paginationNextBtn')}
            </div>
            <FaArrowRight className="text-accent" />
          </button>
        </div>
      </Card>
    </div>
  );
}
