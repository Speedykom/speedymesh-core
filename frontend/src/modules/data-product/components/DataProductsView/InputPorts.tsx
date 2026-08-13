import type { DataProduct } from '@/modules/data-product/interface';
import { useGetPipelineQuery } from '@/modules/pipeline/pipeline';
import { useTranslation } from 'react-i18next';
import { Cable, Info } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';

interface InputPortProps {
  dataProduct: DataProduct;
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
        {[0, 1].map((i) => (
          <div key={i} className="px-6 py-4 flex flex-col gap-2">
            <div className="h-3 bg-[#f5f3f4] rounded w-20" />
            <div className="h-4 bg-[#f5f3f4] rounded w-48" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function InputPorts({ dataProduct }: InputPortProps) {
  const { t } = useTranslation();
  const { data: pipelineData, isLoading } = useGetPipelineQuery(
    dataProduct.data_pipeline,
    { skip: !dataProduct.data_pipeline }
  );

  if (!dataProduct.data_pipeline) {
    return (
      <EmptyState
        icon={Cable}
        title={t('inputPorts.noPipelineTitle')}
        description={t('inputPorts.noPipelineDesc')}
      />
    );
  }

  if (isLoading) return <Skeleton />;

  return (
    <section className="flex flex-col gap-6">
      {/* Context callout */}
      <div className="flex items-start gap-3 px-4 py-3 bg-primary-50 border border-primary-100 rounded-lg">
        <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
        <p className="text-sm text-primary-800 leading-relaxed">
          {t('inputPorts.helpText')}
        </p>
      </div>

      {/* Pipeline section — this is the Hop pipeline itself (a step run on
          the Apache Hop server), not the Airflow DAG. Execution/run status
          belongs to the Data Product's own Execution tab, not here — showing
          DAG-level state alongside the pipeline's identity was conflating
          two different things. */}
      <div>
        <SectionLabel label={t('inputPorts.pipelineSection')} />
        <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
          <Row label={t('inputPorts.name')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {dataProduct.data_pipeline}
            </p>
          </Row>
          <Row label={t('inputPorts.desc')}>
            <p className="text-sm text-[#717171] leading-relaxed">
              {pipelineData?.description || '—'}
            </p>
          </Row>
        </div>
      </div>
    </section>
  );
}
