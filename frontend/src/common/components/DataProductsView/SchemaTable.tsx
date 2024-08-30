import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';

export default function SchemaTable() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold ">
              {t('dataProductsGovernance.schemaNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.schemaTypeFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.schemaMandatoryFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.schemaActionFeature')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          <TableRow>
            <TableCell className="text-xs">Data</TableCell>
            <TableCell className="text-xs">String</TableCell>
            <TableCell className="text-xs relative left-4">
              <input type="checkbox" />
            </TableCell>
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
            <TableCell className="text-xs">Data</TableCell>
            <TableCell className="text-xs">Integer</TableCell>
            <TableCell className="text-xs relative left-4">
              <input type="checkbox" />
            </TableCell>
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
            <TableCell className="text-xs">Data</TableCell>
            <TableCell className="text-xs">Data</TableCell>
            <TableCell className="text-xs relative left-4">
              <input type="checkbox" />
            </TableCell>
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
            <TableCell className="text-xs">Data</TableCell>
            <TableCell className="text-xs">Media</TableCell>
            <TableCell className="text-xs relative left-4">
              <input type="checkbox" />
            </TableCell>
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
      <div className="flex justify-end max-w-[52.5rem]">
        <Button size="xs" className="w-13 h-8 bg-[#3B82F6]">
          <span className="text-xs">Add a new Input</span>
        </Button>
      </div>
    </div>
  );
}
