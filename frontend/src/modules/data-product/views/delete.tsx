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
import { Loader } from '@/common/components/Loader';
import { useGetChartsQuery } from '../../superset/superset';

interface ModalProps {
  handleCancel: () => void;
  hideModal: () => void;
  productId: string;
  dagId: string;
}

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

  useEffect(() => {
    if (isChartsSuccess) {
      const filtered =
        charts?.result.filter((element: any) => {
          const chartdagId = element.datasource_name_text?.split('druid.')[1];
          return chartdagId === dagId;
        }) || [];
      setAssociatedCharts(filtered);
    }
  }, [isChartsSuccess, charts, dagId]);

  const handleOk = (productId: string) => {
    deleteDataProduct(productId).then((res: any) => {
      if (res.error) {
        toast.error(`${t('deleteDataProduct.deletionErrorMessage')}`, {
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
              {t('deleteDataProduct.chartsWarningMessage')}
            </p>
          )}

          <div className="mt-5">
            {isChartsLoading && (
              <div className="flex h-32 items-center justify-center">
                <Loader />
              </div>
            )}
          </div>

          {isChartsSuccess && associatedCharts.length > 0 && (
            <Card className="bg-white mt-4">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>
                      {t('deleteDataProduct.chartName')}
                    </TableHeaderCell>
                    <TableHeaderCell>
                      {t('deleteDataProduct.chartStatus')}
                    </TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {associatedCharts.map((chart) => (
                    <TableRow key={chart.id}>
                      <TableCell className="font-sans">{chart.name}</TableCell>
                      <TableCell className="font-sans">
                        {chart.status ? t('active') : t('inactive')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          <div>
            <p className="mt-12 text-gray-500">
              {t('deleteDataProduct.confirmationMessage')}
            </p>
            <TextInput
              placeholder={t('deleteDataProduct.confirmationPlaceholder')}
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
              {t('deleteDataProduct.cancelButton')}
            </Button>
            <Button
              onClick={() => handleOk(productId)}
              className="bg-primary text-white border-0 mt-4"
              disabled={
                confirmationText !== t('deleteDataProduct.deleteCommand')
              }
            >
              {t('deleteDataProduct.deleteButton')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
