import type { DataProduct } from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import { useTranslation } from 'react-i18next';
import { Cable } from 'lucide-react';

interface InputPortProps {
  dataProduct: DataProduct;
}

function StatusBadge({
  label,
  color,
}: {
  active?: boolean;
  label: string;
  color: 'green' | 'amber' | 'red' | 'blue';
}) {
  const styles = {
    green: 'bg-green-50 text-green-700 border-green-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-600 border-red-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
  };
  const dotStyles = {
    green: 'bg-green-500',
    amber: 'bg-amber-500',
    red: 'bg-red-500',
    blue: 'bg-blue-500',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${styles[color]}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotStyles[color]}`} />
      {label}
    </span>
  );
}

function RunStatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-sm text-[#717171]">—</span>;
  const s = status.toLowerCase();
  if (s === 'success')
    return <StatusBadge active color="green" label="Success" />;
  if (s === 'running')
    return <StatusBadge active color="blue" label="Running" />;
  if (s === 'failed') return <StatusBadge active color="red" label="Failed" />;
  return (
    <span className="text-sm font-medium text-[#0b0b0b] capitalize">
      {status}
    </span>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-6 py-4 flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
        {label}
      </p>
      {children}
    </div>
  );
}

export default function InputPorts({ dataProduct }: InputPortProps) {
  const { t } = useTranslation();
  const { data: dagData } = useGetDagByIdQuery(dataProduct.data_pipeline, {
    skip: !dataProduct.data_pipeline,
  });

  const isConnected = dagData?.status === true;
  const isPaused = dagData?.status === false;

  const connectionStatus = !dagData
    ? { label: 'Not Connected', color: 'red' as const }
    : isConnected
      ? { label: 'Connected', color: 'green' as const }
      : isPaused
        ? { label: 'Paused', color: 'amber' as const }
        : { label: 'Unknown', color: 'red' as const };

  const scheduleValue = dagData?.schedule_interval?.value;

  const nextRun =
    dagData?.next_dagrun == null
      ? t('dataProductDetails.nextExecutionOnceText')
      : new Date(dagData.next_dagrun).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });

  const sources: string[] = Array.isArray(dataProduct.input_ports)
    ? dataProduct.input_ports
        .map((p: { source?: string }) => p?.source)
        .filter((s): s is string => Boolean(s))
    : [];

  if (!dataProduct.data_pipeline) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
        <div className="flex flex-col items-center text-center w-[437px] px-4">
          <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
            <Cable className="w-12 h-12 text-teal-600" />
          </div>
          <h3
            className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
            style={{ letterSpacing: '-0.6px' }}
          >
            {t('inputPorts.noPipelineTitle') || 'No Pipeline Connected'}
          </h3>
          <p className="text-[15px] text-[#6b7280] leading-6">
            {t('inputPorts.noPipelineDesc') ||
              'This data product has no input pipeline linked yet. Connect a data pipeline to start ingesting data.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-[#0b0b0b]">
          {t('inputPorts.info')}
        </h2>
        <StatusBadge
          active={isConnected}
          label={connectionStatus.label}
          color={connectionStatus.color}
        />
      </div>

      <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
        {/* Row 1: PORT NAME | PORT TYPE | STATUS — 3-col grid */}
        <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
          <Row label={t('inputPorts.name')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {dataProduct.data_pipeline || '—'}
            </p>
          </Row>
          <Row label={t('inputPorts.type')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              Data Pipeline
            </p>
          </Row>
          <Row label="Status">
            <StatusBadge
              active={isConnected}
              label={connectionStatus.label}
              color={connectionStatus.color}
            />
          </Row>
        </div>

        {/* Row 2: SCHEDULE | NEXT RUN */}
        <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
          <Row label="Schedule">
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {scheduleValue || '—'}
            </p>
          </Row>
          <Row label="Next Run">
            <p className="text-sm font-semibold text-[#0b0b0b]">{nextRun}</p>
          </Row>
        </div>

        {/* Row 3: LAST RUN STATUS */}
        <Row label="Last Run Status">
          <RunStatusBadge status={dagData?.latest_dag_run_status} />
        </Row>

        {/* Row 4: DATA SOURCE — only if available */}
        {sources.length > 0 && (
          <Row label="Data Source">
            <div className="flex flex-wrap gap-2">
              {sources.map((src, i) => (
                <span
                  key={i}
                  className="px-3 py-1 text-xs font-medium bg-[#f5f3f4] text-[#0b0b0b] border border-[#ebe6e8] rounded-full"
                >
                  {src}
                </span>
              ))}
            </div>
          </Row>
        )}

        {/* Row 5: DESCRIPTION — only if dag description available */}
        {dagData?.description?.purpose && (
          <Row label={t('inputPorts.desc')}>
            <p className="text-sm text-[#717171]">
              {dagData.description.purpose}
            </p>
          </Row>
        )}
      </div>

      <p className="text-xs text-[#717171]">
        This tab shows how data enters this product — the upstream pipeline that
        ingests and delivers raw data for processing.
      </p>
    </section>
  );
}
