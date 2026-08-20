import { useTranslation } from 'react-i18next';
import {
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
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useGetChartsQuery } from '../../superset/superset';
import MediaQuery from 'react-responsive';
import Link from 'next/link';
import getConfig from 'next/config';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { isModuleEnabled } from '@/common/utils/modules';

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
  const [deleteDataProduct] = useDeleteDataProductMutation();
  const moduleIsEnabled = isModuleEnabled('superset');
  const {
    data: charts,
    isLoading: isChartsLoading,
    isSuccess: isChartsSuccess,
  } = useGetChartsQuery('', { skip: !moduleIsEnabled });
  const [associatedCharts, setAssociatedCharts] = useState<any[]>([]);
  const { publicRuntimeConfig } = getConfig();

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

  const handleOk = async () => {
    const res: any = await deleteDataProduct(productId);
    if (res.error) {
      toast.error(`${t('dataProduct.delete.deletionErrorMessage')}`, {
        position: 'top-right',
      });
    } else {
      router.push('/data-products?deleted=1');
    }
  };

  return (
    <ConfirmationModal
      variant="danger"
      maxWidthClassName="max-w-[820px]"
      dataTestId="delete-chart-modal"
      title={t('dataProduct.delete.title')}
      warning={
        moduleIsEnabled && associatedCharts.length > 0
          ? t('dataProduct.delete.chartsWarningMessage')
          : undefined
      }
      requireConfirmationText={t('dataProduct.delete.deleteCommand')}
      confirmationPrompt={t('dataProduct.delete.confirmationMessage')}
      confirmationPlaceholder={t('dataProduct.delete.confirmationPlaceholder')}
      confirmLabel={t('dataProduct.delete.deleteButton')}
      cancelLabel={t('dataProduct.delete.cancelButton')}
      onConfirm={handleOk}
      onClose={() => {
        handleCancel();
        hideModal();
      }}
    >
      {moduleIsEnabled && isChartsLoading && (
        <div className="flex h-32 items-center justify-center">
          <PageLoader />
        </div>
      )}

      {moduleIsEnabled && isChartsSuccess && associatedCharts.length > 0 && (
        <Card className="bg-white">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>{t('charts.chartTitle')}</TableHeaderCell>
                <MediaQuery minWidth={768}>
                  <TableHeaderCell>
                    {t('charts.visualizationType')}
                  </TableHeaderCell>
                </MediaQuery>
                <MediaQuery minWidth={1090}>
                  <TableHeaderCell>{t('charts.dataset')}</TableHeaderCell>
                </MediaQuery>
                <MediaQuery minWidth={1220}>
                  <TableHeaderCell>{t('charts.createdBy')}</TableHeaderCell>
                </MediaQuery>
                <MediaQuery minWidth={1350}>
                  <TableHeaderCell>{t('charts.createdOn')}</TableHeaderCell>
                  <TableHeaderCell>{t('charts.modifiedBy')}</TableHeaderCell>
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
                      {translateTimeDelta(chart.created_on_delta_humanized, t)}
                    </TableCell>
                    <TableCell>
                      {chart.changed_by?.first_name}{' '}
                      {chart.changed_by?.last_name}
                    </TableCell>
                  </MediaQuery>
                  <TableCell className="justify-end">
                    {translateTimeDelta(chart.changed_on_delta_humanized, t)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </ConfirmationModal>
  );
};
