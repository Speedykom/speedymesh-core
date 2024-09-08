import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';

export default function UsersTable() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-full">
      <div className="overflow-auto max-h-[250px]">
        <Table className="h-full">
          <TableHead>
            <TableRow className="p-0">
              <TableHeaderCell className="text-xs text-black font-semibold">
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

          <TableBody className="overflow-y-scroll">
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
              <TableCell className="text-xs">2024-08-20 09:15:32</TableCell>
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
              <TableCell className="text-xs">2024-08-20 10:30:45</TableCell>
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
              <TableCell className="text-xs">2024-08-20 11:45:18</TableCell>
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
                eTheressa Webb
              </TableCell>
              <TableCell className="text-xs">Full</TableCell>
              <TableCell className="text-xs">Nigeria</TableCell>
              <TableCell className="text-xs">HR</TableCell>
              <TableCell className="text-xs">2024-08-20 13:00:59</TableCell>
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
                eTheressa Webb
              </TableCell>
              <TableCell className="text-xs">Full</TableCell>
              <TableCell className="text-xs">Tunisia</TableCell>
              <TableCell className="text-xs">Sales</TableCell>
              <TableCell className="text-xs">2024-08-20 09:15:32</TableCell>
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
              <TableCell className="text-xs">2024-08-20 10:30:45</TableCell>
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
              <TableCell className="text-xs">2024-08-20 11:45:18</TableCell>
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
                eTheressa Webb
              </TableCell>
              <TableCell className="text-xs">Full</TableCell>
              <TableCell className="text-xs">Nigeria</TableCell>
              <TableCell className="text-xs">HR</TableCell>
              <TableCell className="text-xs">2024-08-20 13:00:59</TableCell>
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
                eTheressa Webb
              </TableCell>
              <TableCell className="text-xs">Full</TableCell>
              <TableCell className="text-xs">Tunisia</TableCell>
              <TableCell className="text-xs">Sales</TableCell>
              <TableCell className="text-xs">2024-08-20 09:15:32</TableCell>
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
              <TableCell className="text-xs">2024-08-20 10:30:45</TableCell>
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
              <TableCell className="text-xs">2024-08-20 11:45:18</TableCell>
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
                eTheressa Webb
              </TableCell>
              <TableCell className="text-xs">Full</TableCell>
              <TableCell className="text-xs">Nigeria</TableCell>
              <TableCell className="text-xs">HR</TableCell>
              <TableCell className="text-xs">2024-08-20 13:00:59</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
