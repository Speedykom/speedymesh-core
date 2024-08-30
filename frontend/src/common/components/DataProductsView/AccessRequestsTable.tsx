import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';

export default function AccessRequestsTable() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold ">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersAccessTypeFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersAccessTypeFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersDepartmentFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersTimestampFeature')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          <TableRow>
            <TableCell className="flex gap-x-2 text-xs items-center">
              <Image
                src="/dummy-prp/p1.png"
                alt="idk"
                width={17}
                height={17}
                priority
                className="rounded-full"
              />{' '}
              eTheressa Webb
            </TableCell>
            <TableCell className="text-xs">Full</TableCell>
            <TableCell className="text-xs">Tunisia</TableCell>
            <TableCell className="text-xs">Sales</TableCell>
            <TableCell className="text-xs space-x-1">
              <Button className="w-11 h-7 bg-[#3B82F6]" size="xs">
                <span className="!text-[9px]">Approve</span>
              </Button>
              <Button
                className="w-11 h-7 "
                size="xs"
                variant="primary"
                color="red"
              >
                <span className="!text-[9px]">Deny</span>
              </Button>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="flex gap-x-2 text-xs items-center">
              <Image
                src="/dummy-prp/p2.png"
                alt="idk"
                width={17}
                height={17}
                priority
                className="rounded-full"
              />{' '}
              Dhia Kassab
            </TableCell>
            <TableCell className="text-xs">Read-only</TableCell>
            <TableCell className="text-xs">Cameroon</TableCell>
            <TableCell className="text-xs">Marketing</TableCell>
            <TableCell className="text-xs space-x-1">
              <Button className="w-11 h-7 bg-[#3B82F6]" size="xs">
                <span className="!text-[9px]">Approve</span>
              </Button>
              <Button
                className="w-11 h-7 "
                size="xs"
                variant="primary"
                color="red"
              >
                <span className="!text-[9px]">Deny</span>
              </Button>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="flex gap-x-2 text-xs items-center">
              <Image
                src="/dummy-prp/p1.png"
                alt="idk"
                width={17}
                height={17}
                priority
                className="rounded-full"
              />{' '}
              Ena Test
            </TableCell>
            <TableCell className="text-xs">Limited</TableCell>
            <TableCell className="text-xs">Germany</TableCell>
            <TableCell className="text-xs">IT</TableCell>
            <TableCell className="text-xs space-x-1">
              <Button className="w-11 h-7 bg-[#3B82F6]" size="xs">
                <span className="!text-[9px]">Approve</span>
              </Button>
              <Button
                className="w-11 h-7 "
                size="xs"
                variant="primary"
                color="red"
              >
                <span className="!text-[9px]">Deny</span>
              </Button>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="flex gap-x-2 text-xs items-center">
              <Image
                src="/dummy-prp/p2.png"
                alt="idk"
                width={17}
                height={17}
                priority
                className="rounded-full"
              />{' '}
              eTheressa Webb
            </TableCell>
            <TableCell className="text-xs">Full</TableCell>
            <TableCell className="text-xs">Nigeria</TableCell>
            <TableCell className="text-xs">HR</TableCell>
            <TableCell className="text-xs space-x-1">
              <Button className="w-11 h-7 bg-[#3B82F6]" size="xs">
                <span className="!text-[9px]">Approve</span>
              </Button>
              <Button
                className="w-11 h-7 "
                size="xs"
                variant="primary"
                color="red"
              >
                <span className="!text-[9px]">Deny</span>
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
