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
import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { AiOutlineQuestionCircle } from 'react-icons/ai';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa';
import { HiOutlinePencil } from 'react-icons/hi';
import { IoArrowDown } from 'react-icons/io5';
import { RiDeleteBin6Line } from 'react-icons/ri';
import { TbPointFilled } from 'react-icons/tb';

const data = [
  {
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Liam Johnson',
      username: '@liam',
    },
    status: 'active',
    email: 'hello@speedykom.de',
    role: 'Member',
    timestamp: '07-16-2020 14:22:18',
  },
  {
    profile: {
      image: '/dummy-prp/p2.png',
      name: 'Emma Brown',
      username: '@emma',
    },
    status: 'Inactive',
    email: 'hello@speedykom.de',
    role: 'Team Admin',
    timestamp: '07-17-2020 11:45:35',
  },
  {
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Noah Davis',
      username: '@noah',
    },
    status: 'inactive',
    email: 'hello@speedykom.de',
    role: 'Member',
    timestamp: '07-18-2020 09:10:23',
  },
  {
    profile: {
      image: '/dummy-prp/p1.png',
      name: 'Sophia Wilson',
      username: '@sophia',
    },
    status: 'active',
    email: 'hello@speedykom.de',
    role: 'Team Admin',
    timestamp: '07-19-2020 16:37:42',
  },
];

export default function TeamMemberManagement({
  setSidebar,
}: {
  setSidebar: Dispatch<
    SetStateAction<{
      editTeam: boolean;
      addMember: boolean;
      deleteMember: boolean;
      editTeamMember: boolean;
    }>
  >;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <Card className="px-0 py-6">
        <div className="flex gap-x-2 px-4">
          <h1 className="font-semibold text-xl text-accent">Request List</h1>
          <Badge className="font-normal bg-[#F9F5FF] border-[#E4E7EC] border-[1px] text-[#6941C6] ">
            100 {t('organizationDetails.usersHeader')}
          </Badge>
        </div>
        <Table className="mt-5">
          <TableHead className="">
            <TableRow className="bg-gray-100">
              <TableHeaderCell>
                <div className="flex flex-row gap-x-2 items-center">
                  <input className="h-4 w-4" type="checkbox" />
                  <div className="text-accent">
                    {t('teamDetails.nameLabel')}
                  </div>
                </div>
              </TableHeaderCell>
              <TableHeaderCell>
                <div className="text-accent flex items-center gap-x-1">
                  {t('teamDetails.statusLabel')} <IoArrowDown size={17} />
                </div>
              </TableHeaderCell>
              <TableHeaderCell>
                <div className="text-accent flex items-center gap-x-1">
                  {t('teamDetails.roleLabel')}{' '}
                  <AiOutlineQuestionCircle size={17} />
                </div>
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('teamDetails.emailLabel')}
              </TableHeaderCell>
              <TableHeaderCell className="text-accent">
                {t('teamDetails.teamsLabel')}
              </TableHeaderCell>
              <TableHeaderCell></TableHeaderCell>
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
                  <TableCell className="text-accent">{item.role}</TableCell>
                  <TableCell className="text-accent">{item.email}</TableCell>
                  <TableCell className="text-accent">
                    {item.timestamp}
                  </TableCell>
                  <TableCell className="space-x-2 flex flex-row">
                    <RiDeleteBin6Line
                      size={27}
                      className="text-gray-500 cursor-pointer"
                    />
                    <HiOutlinePencil
                      size={27}
                      className="text-gray-500 cursor-pointer"
                      onClick={() => {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        setSidebar((e) => ({ ...e, editTeamMember: true }));
                      }}
                    />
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
