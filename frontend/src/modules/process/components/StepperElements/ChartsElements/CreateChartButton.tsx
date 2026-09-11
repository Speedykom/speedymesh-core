import { BarChart2 } from 'lucide-react';
import { useGetDatasetInfoQuery } from '@/modules/process/process';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

interface createChartButtonProps {
  createChartUrl: string | null;
  dagId: string;
}

export default function CreateChartButton({
  createChartUrl,
  dagId,
}: createChartButtonProps) {
  return (
    <ModuleGate module="charts">
      <EnabledCreateChartButton createChartUrl={createChartUrl} dagId={dagId} />
    </ModuleGate>
  );
}

function EnabledCreateChartButton({
  createChartUrl,
  dagId,
}: createChartButtonProps) {
  const { t } = useTranslation();
  const [state, setState] = useState({
    createChartUrl,
    hasDatasetUrl: !!createChartUrl,
  });

  const { data, isSuccess, isLoading } = useGetDatasetInfoQuery(dagId, {
    skip: state.hasDatasetUrl,
    pollingInterval: 5_000,
  });
  if (isSuccess && !isLoading && data.dataset?.url) {
    setState({
      ...state,
      createChartUrl: data.dataset.url,
      hasDatasetUrl: true,
    });
  }

  return (
    <Button
      variant="primary"
      size="lg"
      icon={BarChart2}
      disabled={!state.hasDatasetUrl}
      onClick={() =>
        state.createChartUrl && window.open(state.createChartUrl, '_blank')
      }
    >
      {t('charts.addChart')}
    </Button>
  );
}
