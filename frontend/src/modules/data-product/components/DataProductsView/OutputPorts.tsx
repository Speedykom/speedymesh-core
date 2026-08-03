import type { DataProduct } from '@/modules/data-product/interface';
import { useGetDataContractQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import { useTranslation } from 'react-i18next';
import { Share2, Info } from 'lucide-react';

interface OutputPortsProps {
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
    <p className="px-6 py-2.5 text-[11px] font-semibold text-[#717171] uppercase tracking-widest bg-[#f9fafb] border-b border-[#ebe6e8]">
      {label}
    </p>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  const active = s === 'active';
  const draft = s === 'draft';
  const className = active
    ? 'bg-green-50 text-green-700 border-green-200'
    : draft
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-[#f5f3f4] text-[#717171] border-[#ebe6e8]';
  const dotClass = active
    ? 'bg-green-500'
    : draft
      ? 'bg-amber-500'
      : 'bg-[#717171]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
      <span className="capitalize">{status}</span>
    </span>
  );
}

function FieldTable({
  properties,
}: {
  properties: DataContract['schema']['properties'];
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-[#ebe6e8] overflow-hidden">
      <div className="grid grid-cols-2 bg-[#f9fafb] border-b border-[#ebe6e8]">
        <div className="px-4 py-2 text-[11px] font-semibold text-[#717171] uppercase tracking-wide">
          {t('outputPorts.fieldName')}
        </div>
        <div className="px-4 py-2 text-[11px] font-semibold text-[#717171] uppercase tracking-wide">
          {t('outputPorts.fieldType')}
        </div>
      </div>
      {properties.map((prop, i) => (
        <div
          key={prop.name}
          className={`grid grid-cols-2 border-t border-[#ebe6e8] ${i % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'}`}
        >
          <div className="px-4 py-2.5 text-xs font-medium text-[#0b0b0b]">
            {prop.name}
          </div>
          <div className="px-4 py-2.5 text-xs font-mono text-[#717171]">
            {prop.logicalType || '—'}
          </div>
        </div>
      ))}
    </div>
  );
}

function ContractPortCard({ contractId }: { contractId: string }) {
  const { t } = useTranslation();
  const {
    data: contract,
    isLoading,
    isError,
  } = useGetDataContractQuery(contractId, { skip: !contractId });

  if (!contractId) {
    return (
      <div className="bg-white border border-[#ebe6e8] rounded-lg px-6 py-4 text-sm text-[#717171]">
        {t('outputPorts.portLabel')} — {t('outputPorts.noContractLinked')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="bg-white border border-[#ebe6e8] rounded-lg animate-pulse">
        <div className="px-6 py-3 bg-[#f9fafb] border-b border-[#ebe6e8]">
          <div className="h-3 bg-[#ebe6e8] rounded w-24" />
        </div>
        <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="px-6 py-4 flex flex-col gap-2">
              <div className="h-3 bg-[#f5f3f4] rounded w-20" />
              <div className="h-4 bg-[#f5f3f4] rounded w-28" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError || !contract) {
    return (
      <div className="bg-white border border-red-100 rounded-lg overflow-hidden">
        <div className="px-6 py-3 bg-red-50 border-b border-red-100">
          <span className="text-xs font-semibold text-red-700 uppercase tracking-wide">
            {t('outputPorts.portLabel')}
          </span>
        </div>
        <div className="px-6 py-4 text-sm text-red-600">
          {t('outputPorts.contractError')}{' '}
          <span className="font-mono text-xs">{contractId}</span>
        </div>
      </div>
    );
  }

  const {
    name,
    version,
    status,
    description,
    schema: rawSchema,
    contractCreatedTs,
  } = contract as DataContract;

  // ODCS-style contracts occasionally store `schema` as an array of schema
  // objects (one per object/table). Older/imported contracts land in the
  // DB in that shape and the backend rollback endpoint already reduces to
  // `schema[0]` when it sees a list — mirror that here so the detail page
  // reads consistently regardless of which shape the contract was created in.
  const schema = Array.isArray(rawSchema)
    ? (rawSchema[0] as DataContract['schema'] | undefined)
    : rawSchema;

  const createdDate = contractCreatedTs
    ? new Date(contractCreatedTs).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  const hasDescription =
    description?.purpose || description?.usage || description?.limitations;
  const hasSchema = !!schema;

  return (
    <div className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden">
      {/* Port header
          Architecturally each Data Product currently exposes a single Data
          Contract, so we render just "Output Port" without an "of N" counter.
          If we ever support multiple contracts, thread the index+total back
          in as "Port {index+1} of {total}". */}
      <div className="px-6 py-3 bg-[#f9fafb] border-b border-[#ebe6e8] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
          {t('outputPorts.portLabel')}
        </span>
        {status && <StatusBadge status={status} />}
      </div>

      {/* Contract metadata */}
      <div className="divide-y divide-[#ebe6e8]">
        <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
          <Row label={t('outputPorts.contractName')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {name || '—'}
            </p>
          </Row>
          <Row label={t('outputPorts.version')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {version || '—'}
            </p>
          </Row>
          <Row label={t('outputPorts.created')}>
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {createdDate}
            </p>
          </Row>
        </div>

        {/* Description */}
        {hasDescription && (
          <>
            <SectionLabel label={t('outputPorts.aboutSection')} />
            {description?.purpose && (
              <Row label={t('outputPorts.purpose')}>
                <p className="text-sm text-[#717171] leading-relaxed">
                  {description.purpose}
                </p>
              </Row>
            )}
            {description?.usage && (
              <Row label={t('outputPorts.usage')}>
                <p className="text-sm text-[#717171] leading-relaxed">
                  {description.usage}
                </p>
              </Row>
            )}
            {description?.limitations && (
              <Row label={t('outputPorts.limitations')}>
                <p className="text-sm text-[#717171] leading-relaxed">
                  {description.limitations}
                </p>
              </Row>
            )}
          </>
        )}

        {/* Schema */}
        {hasSchema && (
          <>
            <SectionLabel label={t('outputPorts.schemaSection')} />
            <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
              <Row label={t('outputPorts.schema')}>
                <p className="text-sm font-semibold text-[#0b0b0b]">
                  {schema.name || '—'}
                </p>
              </Row>
              <Row label={t('outputPorts.physicalType')}>
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 w-fit capitalize">
                  {schema.physicalType || '—'}
                </span>
              </Row>
            </div>
            {schema?.properties && schema.properties.length > 0 && (
              <Row
                label={`${t('outputPorts.fields')} (${schema.properties.length})`}
              >
                <FieldTable properties={schema.properties} />
              </Row>
            )}
          </>
        )}

        {/* Access endpoints — intentionally hidden.
            The `servers` field is not yet populated from real contract
            metadata end-to-end, so exposing it in the UI would misrepresent
            what the platform actually supports. Re-enable this block once
            the backend surfaces real endpoint info. */}
      </div>
    </div>
  );
}

export default function OutputPorts({ dataProduct }: OutputPortsProps) {
  const { t } = useTranslation();

  const ports: Array<{ dataContractId?: string }> = Array.isArray(
    dataProduct.output_ports
  )
    ? dataProduct.output_ports
    : dataProduct.output_ports
      ? [dataProduct.output_ports]
      : [];

  return (
    <section className="flex flex-col gap-6">
      {ports.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 bg-teal-50 border border-teal-100 rounded-lg">
          <Info className="w-4 h-4 text-teal-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-teal-800 leading-relaxed">
            {t('outputPorts.helpText')}
          </p>
        </div>
      )}

      {ports.length === 0 ? (
        <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
          <div className="flex flex-col items-center text-center w-[437px] px-4">
            <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
              <Share2 className="w-12 h-12 text-teal-600" />
            </div>
            <h3
              className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
              style={{ letterSpacing: '-0.6px' }}
            >
              {t('outputPorts.noPortsTitle')}
            </h3>
            <p className="text-[15px] text-[#6b7280] leading-6">
              {t('outputPorts.noPortsDesc')}
            </p>
          </div>
        </div>
      ) : (
        ports.map((port, index) => (
          <ContractPortCard
            key={port.dataContractId || index}
            contractId={port.dataContractId || ''}
          />
        ))
      )}
    </section>
  );
}
