import {
  Table,
  TableBody,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';

export default function AccessRequestsTable() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-full">
      <Table>
        <TableHead>
          <TableRow className="!py-0">
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.teamName')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs text-black font-semibold">
              {t('dataProductsGovernance.type')}
            </TableHeaderCell>
            <TableHeaderCell></TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody></TableBody>
      </Table>
    </div>
  );
}
