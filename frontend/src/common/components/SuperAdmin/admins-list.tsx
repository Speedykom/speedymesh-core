import {
  Table,
  Badge,
  TableHead,
  TableHeaderCell,
  Card,
  TableRow,
  TableCell,
  TableBody,
} from '@tremor/react';
import Image from 'next/image';
import Link from 'next/link';
import React from 'react';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa';
import { IoArrowDown } from 'react-icons/io5';
import { TbPointFilled } from 'react-icons/tb';

const data = [
  {
    invoice: '#3066',
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Olivia Rhye',
      email: 'hello@speedykom.de',
    },
    status: 'active',
    numberOfTeams: '5',
    org: 'Mozambique',
  },
  {
    invoice: '#3066',
    profile: {
      image: '/dummy-prp/p2.png',
      name: 'Phoenix Baker',
      email: 'hello@speedykom.de',
    },
    status: 'active',
    numberOfTeams: '8',
    org: 'Algeria',
  },
  {
    invoice: '#3066',
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Lana Steiner',
      email: 'hello@speedykom.de',
    },
    status: 'inactive',
    numberOfTeams: '7',
    org: 'Nigeria',
  },
  {
    invoice: '#3066',
    profile: {
      image: '/dummy-prp/p2.png',
      name: 'Demi Wilkinson',
      email: 'hello@speedykom.de',
    },
    status: 'active',
    numberOfTeams: '10',
    org: 'Ghana',
  },
];

export default function AdminsList() {
  return (
    <div>
      <div className="flex flex-row gap-x-2 justify-end py-3">
        <button className="text-primary font-medium underline text-sm">
          Create Organization
        </button>
        <button className="text-primary font-medium underline text-sm">
          Export to CSV
        </button>
      </div>
      <Card className="px-0 pb-6 pt-0">
        <Table className="mt-0">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell className="pr-60">
                <div className="flex flex-row gap-x-2 items-center">
                  <input className="h-4 w-4" type="checkbox" />
                  <div className="text-accent flex items-center gap-x-1">
                    Invoice <IoArrowDown size={17} />
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                Organization
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">Status</TableHeaderCell>
              <TableHeaderCell className="text-accent">Admin</TableHeaderCell>
              <TableHeaderCell className="text-accent">
                Number of teams
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody className="border-[1px]">
            {data.map((item) => (
              <>
                <TableRow>
                  <TableCell>
                    <div className="flex items-center gap-x-2 font-semibold text-lg text-accent">
                      <input className="h-4 w-4" type="checkbox" />
                      {item.invoice}
                    </div>
                  </TableCell>
                  <TableCell className="text-accent">{item.org}</TableCell>
                  <TableCell className="text-accent">
                    {item.status === 'active' ? (
                      <Badge className="bg-transparent border-accent border-[1px]">
                        <div className="flex flex-row items-center gap-x-1">
                          <TbPointFilled size={15} className="text-secondary" />
                          <span className="font-normal text-accent">
                            Active
                          </span>
                        </div>
                      </Badge>
                    ) : (
                      <Badge className="bg-transparent border-accent border-[1px]">
                        <div className="flex flex-row items-center gap-x-1">
                          <TbPointFilled size={15} className="text-red-500" />
                          <span className="font-normal text-accent">
                            Inactive
                          </span>
                        </div>
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-accent">
                    <div className="flex flex-row gap-x-2 items-center">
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
                            {item.profile.email}
                          </div>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="space-x-1">
                    {item.numberOfTeams}
                  </TableCell>
                  <TableCell>
                    <button className="px-2 py-1 font-semibold text-accent">
                      Delete
                    </button>
                    <button className="px-2 py-1 font-semibold text-primary">
                      <Link href={'/admins/organizations/7'}>View</Link>
                    </button>
                  </TableCell>
                </TableRow>
              </>
            ))}
          </TableBody>
        </Table>
        <div className="min-w-5xl flex justify-between flex-row mt-2 px-4">
          <button className="flex flex-row gap-x-1 items-center px-2 py-1 border-[1px] border-[#D0D5DD] rounded-md">
            <FaArrowLeft className="text-accent" />
            <div className="font-medium text-accent">Previous</div>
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
            <div className="font-medium text-accent">Next</div>
            <FaArrowRight className="text-accent" />
          </button>
        </div>
      </Card>
    </div>
  );
}
