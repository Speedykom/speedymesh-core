import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { DataProduct } from '@/modules/data-product/interface';

export default function SchemaTable({
  fields,
}: {
  fields: DataProduct['discovery_port']['metadata']['schema']['fields'];
}) {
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
          </TableRow>
        </TableHead>

        <TableBody>
          {fields.map((field: any) => (
            <TableRow key={field.name}>
              <TableCell className="text-xs">{field.name}</TableCell>
              <TableCell className="text-xs">{field.type}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
