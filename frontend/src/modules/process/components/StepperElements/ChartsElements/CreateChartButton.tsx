import { Button } from '@tremor/react';
import { FiPieChart } from 'react-icons/fi';
import { useGetDatasetInfoQuery } from '@/modules/process/process';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isModuleEnabled } from '@/common/config/modules';

interface createChartButtonProps {
  createChartUrl: string | null;
  dagId: string;
}

function openSupersetWithNewChart(datasetUrl: string) {
  window.open(datasetUrl, '_blank');
}

export default function CreateChartButton({
  createChartUrl,
  dagId,
}: createChartButtonProps) {
  const [state, setState] = useState({
    createChartUrl,
    hasDatasetUrl: !!createChartUrl,
  });

  const moduleEnabled = isModuleEnabled('superset');
  const { data, isSuccess, isLoading } = useGetDatasetInfoQuery(dagId, {
    skip: !moduleEnabled || state.hasDatasetUrl,
    pollingInterval: 5_000,
  });
  if (isSuccess && !isLoading && data.dataset?.url) {
    setState({
      ...state,
      createChartUrl: data.dataset.url,
      hasDatasetUrl: true,
    });
  }
  const { t } = useTranslation();

  return (
    <Button
      variant="primary"
      icon={FiPieChart}
      disabled={!moduleEnabled || !state.hasDatasetUrl}
      onClick={() => openSupersetWithNewChart(state.createChartUrl as string)}
    >
      {t('charts.addChart')}
    </Button>
  );
}
