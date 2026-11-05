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
import { useEffect, useMemo, useState } from 'react';
import { useDeleteDataProductMutation } from '../data-product';
import router from 'next/router';
import { useGetChartsQuery } from '../../superset/superset';
import MediaQuery from 'react-responsive';
import Link from 'next/link';
import { getPublicEnv } from '@/common/config/public-env';
import DeleteConfirmationModal from '@/common/components/ui/DeleteConfirmationModal';
import { isModuleEnabled } from '@/common/utils/modules';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

interface ModalProps {
  handleCancel: () => void;
  hideModal: () => void;
  productId: string;
  dagId: string;
  /**
   * ConfirmationModal closes itself right after onConfirm settles, so an
   * inline alert rendered inside it would vanish before it could be read.
   * The error is surfaced through this callback instead, so the caller can
   * show it somewhere that outlives the modal — e.g. a banner above the
   * grid on the list page, or the global notification banner on a page
   * with no natural spot for one. Required rather than optional so a new
   * caller can't forget it and silently swallow a failed delete.
   */
  onDeleteError: (message: string) => void;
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
  onDeleteError,
}: ModalProps) => {
  const { t } = useTranslation();
  const [deleteDataProduct] = useDeleteDataProductMutation();
  const [associatedCharts, setAssociatedCharts] = useState<any[]>([]);
  // While the charts that use this product are looked up, Delete stays disabled,
  // so nobody confirms before the warning about them is known.
  const [checkingCharts, setCheckingCharts] = useState(
    isModuleEnabled('charts')
  );

  const handleOk = async () => {
    const res: any = await deleteDataProduct(productId);
    if (res.error) {
      onDeleteError(t('dataProduct.delete.deletionErrorMessage'));
    } else {
      router.push('/data-products?deleted=1');
    }
  };

  return (
    <DeleteConfirmationModal
      dataTestId="delete-chart-modal"
      title={t('dataProduct.delete.title')}
      itemName={dagId}
      warning={
        associatedCharts.length > 0
          ? t('dataProduct.delete.chartsWarningMessage')
          : t('dataProduct.delete.warningMessage')
      }
      checking={checkingCharts}
      checkingLabel={t('dataProduct.delete.checking')}
      onConfirm={handleOk}
      onClose={() => {
        handleCancel();
        hideModal();
      }}
    >
      <ModuleGate module="charts">
        <AssociatedCharts
          dagId={dagId}
          onAssociatedChartsChange={setAssociatedCharts}
          onCheckingChange={setCheckingCharts}
        />
      </ModuleGate>
    </DeleteConfirmationModal>
  );
};

function AssociatedCharts({
  dagId,
  onAssociatedChartsChange,
  onCheckingChange,
}: {
  dagId: string;
  onAssociatedChartsChange: (charts: any[]) => void;
  onCheckingChange: (checking: boolean) => void;
}) {
  const { t } = useTranslation();
  const { data: charts, isLoading, isSuccess } = useGetChartsQuery('');
  const associatedCharts = useMemo(
    () =>
      charts?.result.filter((element: any) => {
        const chartdagId = element.datasource_name_text?.split('.').pop();
        return chartdagId === dagId;
      }) || [],
    [charts, dagId]
  );

  useEffect(() => {
    onAssociatedChartsChange(associatedCharts);
  }, [associatedCharts, onAssociatedChartsChange]);

  useEffect(() => {
    onCheckingChange(isLoading);
  }, [isLoading, onCheckingChange]);

  if (isLoading || !isSuccess || associatedCharts.length === 0) return null;

  return (
    <Card className="max-h-[40vh] overflow-auto bg-white">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{t('charts.chartTitle')}</TableHeaderCell>
            <MediaQuery minWidth={768}>
              <TableHeaderCell>{t('charts.visualizationType')}</TableHeaderCell>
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
          {associatedCharts.map((chart: any) => (
            <TableRow key={chart.id}>
              <TableCell>
                <Link
                  style={{ textDecoration: 'underline' }}
                  href={`${getPublicEnv('NEXT_PUBLIC_SUPERSET_URL')}${chart.slice_url || '#'}`}
                  target="_blank"
                  rel="noopener"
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
                  {chart.created_by?.first_name} {chart.created_by?.last_name}
                </TableCell>
              </MediaQuery>
              <MediaQuery minWidth={1350}>
                <TableCell>
                  {translateTimeDelta(chart.created_on_delta_humanized, t)}
                </TableCell>
                <TableCell>
                  {chart.changed_by?.first_name} {chart.changed_by?.last_name}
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
  );
}
