import type { DataProduct } from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import { useTranslation } from 'react-i18next';
import { Cable, Info } from 'lucide-react';

interface InputPortProps {
  dataProduct: DataProduct;
}

function StatusBadge({ label, color }: { label: string; color: 'green' | 'amber' | 'red' | 'blue' }) {
  const styles = {
    green: 'bg-green-50 text-green-700 border-green-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red:   'bg-red-50 text-red-600 border-red-200',
    blue:  'bg-blue-50 text-blue-700 border-blue-200',
  };
  const dotStyles = {
    green: 'bg-green-500',
    amber: 'bg-amber-500',
    red:   'bg-red-500',
    blue:  'bg-blue-500',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${styles[color]}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotStyles[color]}`} />
      {label}
    </span>
  );
}

function RunStatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-sm text-[#717171]">—</span>;
  const s = status.toLowerCase();
  if (s === 'success') return <StatusBadge color="green" label="Success" />;
  if (s === 'running')  return <StatusBadge color="blue"  label="Running" />;
  if (s === 'failed')   return <StatusBadge color="red"   label="Failed"  />;
  return <span className="text-sm font-medium text-[#0b0b0b] capitalize">{status}</span>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-6 py-4 flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">{label}</p>
      {children}
    </div>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <h3 className="text-xs font-semibold text-[#717171] uppercase tracking-widest mb-3 px-1">
      {label}
    </h3>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
        <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="px-6 py-4 flex flex-col gap-2">
              <div className="h-3 bg-[#f5f3f4] rounded w-20" />
              <div className="h-4 bg-[#f5f3f4] rounded w-32" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
          {[0, 1].map((i) => (
            <div key={i} className="px-6 py-4 flex flex-col gap-2">
              <div className="h-3 bg-[#f5f3f4] rounded w-20" />
              <div className="h-4 bg-[#f5f3f4] rounded w-28" />
            </div>
          ))}
        </div>
        <div className="px-6 py-4 flex flex-col gap-2">
          <div className="h-3 bg-[#f5f3f4] rounded w-24" />
          <div className="h-5 bg-[#f5f3f4] rounded-full w-24" />
        </div>
      </div>
    </div>
  );
}

export default function InputPorts({ dataProduct }: InputPortProps) {
  const { t } = useTranslation();
  const { data: dagData, isLoading } = useGetDagByIdQuery(dataProduct.data_pipeline, {
    skip: !dataProduct.data_pipeline,
  });

  const isConnected = dagData?.status === true;
  const isPaused    = dagData?.status === false;

  const connectionStatus = !dagData
    ? { label: t('inputPorts.notConnected'), color: 'red'   as const }
    : isConnected
    ? { label: t('inputPorts.connected'),    color: 'green' as const }
    : isPaused
    ? { label: t('inputPorts.paused'),       color: 'amber' as const }
    : { label: t('inputPorts.unknown'),      color: 'red'   as const };

  const scheduleValue = dagData?.schedule_interval?.value;

  const nextRun = dagData?.next_dagrun == null
    ? t('dataProductDetails.nextExecutionOnceText')
    : new Date(dagData.next_dagrun).toLocaleDateString(undefined, {
        year: 'numeric', month: 'long', day: 'numeric',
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
          <h3 className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4" style={{ letterSpacing: '-0.6px' }}>
            {t('inputPorts.noPipelineTitle')}
          </h3>
          <p className="text-[15px] text-[#6b7280] leading-6">
            {t('inputPorts.noPipelineDesc')}
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) return <Skeleton />;

  return (
    <section className="flex flex-col gap-6">
      {/* Context callout */}
      <div className="flex items-start gap-3 px-4 py-3 bg-teal-50 border border-teal-100 rounded-lg">
        <Info className="w-4 h-4 text-teal-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-teal-800 leading-relaxed">{t('inputPorts.helpText')}</p>
      </div>

      {/* Pipeline section */}
      <div>
        <SectionLabel label={t('inputPorts.pipelineSection')} />
        <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
          <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
            <Row label={t('inputPorts.name')}>
              <p className="text-sm font-semibold text-[#0b0b0b]">{dataProduct.data_pipeline}</p>
            </Row>
            <Row label={t('inputPorts.sourceSystem')}>
              <p className="text-sm font-semibold text-[#0b0b0b]">{(dagData as any)?.data_source_name || '—'}</p>
            </Row>
            <Row label={t('inputPorts.status')}>
              <StatusBadge label={connectionStatus.label} color={connectionStatus.color} />
            </Row>
          </div>

          {dagData?.description?.purpose && (
            <Row label={t('inputPorts.desc')}>
              <p className="text-sm text-[#717171] leading-relaxed">{dagData.description.purpose}</p>
            </Row>
          )}
          {dagData?.description?.usage && (
            <Row label={t('inputPorts.usage')}>
              <p className="text-sm text-[#717171] leading-relaxed">{dagData.description.usage}</p>
            </Row>
          )}
          {dagData?.description?.limitations && (
            <Row label={t('inputPorts.limitations')}>
              <p className="text-sm text-[#717171] leading-relaxed">{dagData.description.limitations}</p>
            </Row>
          )}
        </div>
      </div>

      {/* Execution section */}
      <div>
        <SectionLabel label={t('inputPorts.executionSection')} />
        <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
          <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
            <Row label={t('inputPorts.schedule')}>
              <p className="text-sm font-semibold text-[#0b0b0b] font-mono">{scheduleValue || '—'}</p>
            </Row>
            <Row label={t('inputPorts.nextRun')}>
              <p className="text-sm font-semibold text-[#0b0b0b]">{nextRun}</p>
            </Row>
          </div>
          <Row label={t('inputPorts.lastRunStatus')}>
            <RunStatusBadge status={dagData?.latest_dag_run_status} />
          </Row>
        </div>
      </div>

      {/* Data sources section */}
      {sources.length > 0 && (
        <div>
          <SectionLabel label={t('inputPorts.dataSources')} />
          <div className="bg-white border border-[#ebe6e8] rounded-lg px-6 py-4">
            <div className="flex flex-wrap gap-2">
              {sources.map((src, i) => (
                <span key={i} className="px-3 py-1.5 text-xs font-medium bg-[#f5f3f4] text-[#0b0b0b] border border-[#ebe6e8] rounded-full">
                  {src}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
