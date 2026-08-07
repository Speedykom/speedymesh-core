import React from 'react';
import { ChartList } from '@/modules/superset/views/ListChart';
import CreateChartButton from './ChartsElements/CreateChartButton';

interface ChartsProps {
  dagId: string;
  createChartUrl: string | null;
}

export default function Charts({ createChartUrl, dagId }: ChartsProps) {
  return (
    <ChartList
      filterByDagId={dagId}
      headerAction={
        <CreateChartButton dagId={dagId} createChartUrl={createChartUrl} />
      }
    />
  );
}
