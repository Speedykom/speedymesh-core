import React from 'react';
import { useGetDatasetInfoQuery } from '../../process';
import { useTranslation } from 'react-i18next';
import { InlineLoader } from '@/common/components/ui/PageLoader';

interface DatasourceInfoProps {
  dataSourceName: string;
}

/**
 * SPEED-611 retired the Druid-backed segment metadata (segment count,
 * dimensions, size) this used to show — that data doesn't exist anywhere in
 * the ClickHouse/Parquet pipeline. Shows the Airflow dataset identity
 * (id + URL) the backend actually provides instead of blank/undefined rows.
 */
const DatasourceInfo: React.FC<DatasourceInfoProps> = ({ dataSourceName }) => {
  const { data, error, isLoading } = useGetDatasetInfoQuery(dataSourceName);
  const { t } = useTranslation();

  if (isLoading) return <InlineLoader />;
  if (error) return <div>{t('shared.genericError')}</div>;
  if (!data) return <div>{t('shared.noData')}</div>;

  return (
    <div className="flex flex-col space-y-4 p-4 max-w-4xl mx-auto bg-white rounded-lg shadow">
      <div className="text-l font-bold text-gray-800 text-center">
        {t('analyticsDataModel.dataSourceInfo')}
      </div>
      <div className="overflow-auto" style={{ maxHeight: '300px' }}>
        <table className="w-full border-collapse">
          <tbody>
            <tr>
              <td className="p-3 font-bold bg-primary text-white w-1/4 border border-gray-200">
                {t('analyticsDataModel.name')}
              </td>
              <td className="p-3 bg-gray-100 w-3/4 border border-gray-200">
                {dataSourceName}
              </td>
            </tr>
            <tr>
              <td className="p-3 font-bold bg-primary text-white w-1/4 border border-gray-200">
                {t('analyticsDataModel.datasetId')}
              </td>
              <td className="p-3 bg-gray-100 w-3/4 border border-gray-200">
                {data.dataset?.id ?? '—'}
              </td>
            </tr>
            <tr>
              <td className="p-3 font-bold bg-primary text-white w-1/4 border border-gray-200">
                {t('analyticsDataModel.datasetUrl')}
              </td>
              <td className="p-3 bg-gray-100 w-3/4 border border-gray-200 break-all">
                {data.dataset?.url ? (
                  <a
                    href={data.dataset.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    {data.dataset.url}
                  </a>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DatasourceInfo;
