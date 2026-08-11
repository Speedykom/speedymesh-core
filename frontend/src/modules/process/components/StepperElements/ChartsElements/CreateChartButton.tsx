import { BarChart2 } from 'lucide-react';
import { useGetDatasetInfoQuery } from '@/modules/process/process';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isModuleEnabled } from '@/common/config/modules';

interface createChartButtonProps {
  createChartUrl: string | null;
  dagId: string;
}

export default function CreateChartButton({
  createChartUrl,
  dagId,
}: createChartButtonProps) {
  const { t } = useTranslation();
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

  return (
<button
      disabled={!moduleEnabled || !state.hasDatasetUrl}
      onClick={() =>
        state.createChartUrl && window.open(state.createChartUrl, '_blank')
      }
      className="flex items-center gap-2 h-10 px-5 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <BarChart2 className="w-4 h-4" />
      {t('charts.addChart')}
    </button>
      <BarChart2 className="w-4 h-4" />
      {t('charts.addChart')}
    </button>
  );
}
