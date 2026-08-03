import { useTranslation } from 'react-i18next';
import {
  Button,
  TextInput,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useState, useEffect } from 'react';
import { useDeleteDataProductMutation } from '../data-product';
import { toast } from 'react-toastify';
import router from 'next/router';
import { Loader } from '@/common/components/ui/Loader';
import { useGetChartsQuery } from '../../superset/superset';
import MediaQuery from 'react-responsive';
import Link from 'next/link';
import getConfig from 'next/config';
import { isModuleEnabled } from '@/common/config/modules';

interface ModalProps {
  handleCancel: () => void;
  hideModal: () => void;
  productId: string;
  dagId: string;
}

const translateTimeDelta = (timeDelta: string, t: any): string => {
  const parts = timeDelta.split(' ');
  if (parts.length === 3) {
    const [value, unit] = parts;
    const singularUnit = unit.endsWith('s') ? unit.slice(0, -1) : unit;
    const key = `supersetcharts.${singularUnit}ago`;
    return t(key, { value });
  }
  return timeDelta;
};

export const Delete = ({
  handleCancel,
  hideModal,
  productId,
  dagId,
}: ModalProps) => {
  const { t } = useTranslation();
  const [confirmationText, setConfirmationText] = useState('');
  const [deleteDataProduct] = useDeleteDataProductMutation();
  const {
    data: charts,
    isLoading: isChartsLoading,
    isSuccess: isChartsSuccess,
  } = useGetChartsQuery('');
  const [associatedCharts, setAssociatedCharts] = useState<any[]>([]);
  const { publicRuntimeConfig } = getConfig();
  const moduleIsEnabled = isModuleEnabled('superset');

  useEffect(() => {
    if (isChartsSuccess) {
      const filtered =
        charts?.result.filter((element: any) => {
          const chartdagId = element.datasource_name_text?.split('.').pop();
          return chartdagId === dagId;
        }) || [];
      setAssociatedCharts(filtered);
    }
  }, [isChartsSuccess, charts, dagId]);

  const handleOk = (productId: string) => {
    deleteDataProduct(productId).then((res: any) => {
      if (res.error) {
        toast.error(`${t('dataProduct.delete.deletionErrorMessage')}`, {
          position: 'top-right',
        });
      } else {
        router.push('/data-products');
      }
    });
    hideModal();
  };

  return (
    <div data-testid="delete-chart-modal">
      <div className="mb-6">
        <div className="border-t h-90 w-full">
          {associatedCharts.length > 0 && (
            <p className="bg-yellow-200 px-3 py-2 rounded-md mt-3 text-gray-500">
              {t('dataProduct.delete.chartsWarningMessage')}
            </p>
          )}

          <div className="mt-5">
            {isChartsLoading && (
              <div className="flex h-32 items-center justify-center">
                <Loader />
              </div>
            )}
          </div>

          {moduleIsEnabled &&
            isChartsSuccess &&
            associatedCharts.length > 0 && (
              <Card className="bg-white mt-4">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>
                        {t('charts.chartTitle')}
                      </TableHeaderCell>
                      <MediaQuery minWidth={768}>
                        <TableHeaderCell>
                          {t('charts.visualizationType')}
                        </TableHeaderCell>
                      </MediaQuery>
                      <MediaQuery minWidth={1090}>
                        <TableHeaderCell>{t('charts.dataset')}</TableHeaderCell>
                      </MediaQuery>
                      <MediaQuery minWidth={1220}>
                        <TableHeaderCell>
                          {t('charts.createdBy')}
                        </TableHeaderCell>
                      </MediaQuery>
                      <MediaQuery minWidth={1350}>
                        <TableHeaderCell>
                          {t('charts.createdOn')}
                        </TableHeaderCell>
                        <TableHeaderCell>
                          {t('charts.modifiedBy')}
                        </TableHeaderCell>
                      </MediaQuery>
                      <TableHeaderCell className="text-right">
                        {t('charts.lastModified')}
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {associatedCharts.map((chart) => (
                      <TableRow key={chart.id}>
                        <TableCell>
                          <Link
                            style={{ textDecoration: 'underline' }}
                            href={`${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}${chart.slice_url || '#'}`}
                            target="_blank"
                          >
                            {chart.slice_name}
                          </Link>
                        </TableCell>
                        <MediaQuery minWidth={768}>
                          <TableCell>{chart.viz_type}</TableCell>
                        </MediaQuery>
                        <MediaQuery minWidth={1090}>
                          <TableCell>{chart.datasource_name_text}</TableCell>
                        </MediaQuery>
                        <MediaQuery minWidth={1220}>
                          <TableCell>
                            {chart.created_by?.first_name}{' '}
                            {chart.created_by?.last_name}
                          </TableCell>
                        </MediaQuery>
                        <MediaQuery minWidth={1350}>
                          <TableCell>
                            {translateTimeDelta(
                              chart.created_on_delta_humanized,
                              t
                            )}
                          </TableCell>
                          <TableCell>
                            {chart.changed_by?.first_name}{' '}
                            {chart.changed_by?.last_name}
                          </TableCell>
                        </MediaQuery>
                        <TableCell className="justify-end">
                          {translateTimeDelta(
                            chart.changed_on_delta_humanized,
                            t
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

          <div>
            <p className="mt-12 text-gray-500">
              {t('dataProduct.delete.confirmationMessage')}
            </p>
            <TextInput
              placeholder={t('dataProduct.delete.confirmationPlaceholder')}
              value={confirmationText}
              onChange={(e) => setConfirmationText(e.target.value)}
              className="mt-4"
            />
          </div>
          <div className="mt-8 flex justify-end space-x-2">
            <Button
              type="button"
              className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
              onClick={handleCancel}
            >
              {t('dataProduct.delete.cancelButton')}
            </Button>
            <Button
              onClick={() => handleOk(productId)}
              className="bg-primary text-white border-0 mt-4"
              disabled={
                confirmationText !== t('dataProduct.delete.deleteCommand')
              }
            >
              {t('dataProduct.delete.deleteButton')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
