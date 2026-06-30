import type { DataProduct } from '@/modules/data-product/interface';
import { useGetDataContractQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import { useTranslation } from 'react-i18next';
import { Share2 } from 'lucide-react';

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

function ContractPortCard({
  contractId,
  index,
}: {
  contractId: string;
  index: number;
}) {
  const { t } = useTranslation();
  const {
    data: contract,
    isLoading,
    isError,
  } = useGetDataContractQuery(contractId, { skip: !contractId });

  if (!contractId) {
    return (
      <div className="bg-white border border-[#ebe6e8] rounded-lg px-6 py-4 text-sm text-[#717171]">
        Port {index + 1} — No data contract linked.
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="bg-white border border-[#ebe6e8] rounded-lg px-6 py-4 animate-pulse">
        <div className="h-4 bg-[#f5f3f4] rounded w-1/3 mb-2" />
        <div className="h-3 bg-[#f5f3f4] rounded w-1/2" />
      </div>
    );
  }

  if (isError || !contract) {
    return (
      <div className="bg-white border border-[#ebe6e8] rounded-lg px-6 py-4 text-sm text-red-600">
        Port {index + 1} — Could not load contract{' '}
        <span className="font-mono text-xs">{contractId}</span>.
      </div>
    );
  }

  const {
    name,
    version,
    status,
    description,
    schema,
    servers,
    contractCreatedTs,
  } = contract as DataContract;

  const createdDate = contractCreatedTs
    ? new Date(contractCreatedTs).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  return (
    <div className="bg-white border border-[#ebe6e8] rounded-lg divide-y divide-[#ebe6e8]">
      {/* Row 1: CONTRACT NAME | PORT TYPE | STATUS */}
      <div className="grid grid-cols-3 divide-x divide-[#ebe6e8]">
        <Row label="Contract Name">
          <p className="text-sm font-semibold text-[#0b0b0b]">{name}</p>
        </Row>
        <Row label="Port Type">
          <p className="text-sm font-semibold text-[#0b0b0b]">Data Contract</p>
        </Row>
        <Row label="Status">
          {status ? (
            <StatusBadge status={status} />
          ) : (
            <span className="text-sm text-[#717171]">—</span>
          )}
        </Row>
      </div>

      {/* Row 2: VERSION | CREATED */}
      <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
        <Row label="Version">
          <p className="text-sm font-semibold text-[#0b0b0b]">
            {version || '—'}
          </p>
        </Row>
        <Row label="Created">
          <p className="text-sm font-semibold text-[#0b0b0b]">{createdDate}</p>
        </Row>
      </div>

      {/* Row 3: SCHEMA NAME | PHYSICAL TYPE */}
      {schema && (
        <div className="grid grid-cols-2 divide-x divide-[#ebe6e8]">
          <Row label="Schema">
            <p className="text-sm font-semibold text-[#0b0b0b]">
              {schema.name || '—'}
            </p>
          </Row>
          <Row label="Physical Type">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 w-fit capitalize">
              {schema.physicalType || '—'}
            </span>
          </Row>
        </div>
      )}

      {/* Row 4: FIELDS */}
      {schema?.properties && schema.properties.length > 0 && (
        <Row label={`Fields (${schema.properties.length})`}>
          <div className="flex flex-wrap gap-2 mt-1">
            {schema.properties.map((prop) => (
              <div
                key={prop.name}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f5f3f4] border border-[#ebe6e8] rounded-lg text-xs"
              >
                <span className="font-semibold text-[#0b0b0b]">
                  {prop.name}
                </span>
                <span className="text-[#717171]">·</span>
                <span className="text-[#717171] font-mono">
                  {prop.logicalType}
                </span>
              </div>
            ))}
          </div>
        </Row>
      )}

      {/* Row 5: PURPOSE */}
      {description?.purpose && (
        <Row label={t('dataProductDetails.descriptionPurpose')}>
          <p className="text-sm text-[#717171]">{description.purpose}</p>
        </Row>
      )}

      {/* Row 6: USAGE */}
      {description?.usage && (
        <Row label={t('dataProductDetails.descriptionUsage')}>
          <p className="text-sm text-[#717171]">{description.usage}</p>
        </Row>
      )}

      {/* Row 7: SERVERS */}
      {servers && servers.length > 0 && (
        <Row label="Servers">
          <div className="flex flex-wrap gap-2 mt-1">
            {servers.map((server, i) => {
              const key = Object.keys(server)[0];
              const val = server[key];
              return (
                <div
                  key={i}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f5f3f4] border border-[#ebe6e8] rounded-lg text-xs"
                >
                  <span className="font-semibold text-[#0b0b0b] capitalize">
                    {key}
                  </span>
                  {val?.host && (
                    <>
                      <span className="text-[#717171]">·</span>
                      <span className="text-[#717171] font-mono">
                        {val.host}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Row>
      )}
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
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-[#0b0b0b]">
          {t('outputPorts.info')}
        </h2>
        <span className="text-xs text-[#717171]">
          {ports.length} port{ports.length !== 1 ? 's' : ''}
        </span>
      </div>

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
              {t('outputPorts.noPortsTitle') || 'No Output Ports'}
            </h3>
            <p className="text-[15px] text-[#6b7280] leading-6">
              {t('outputPorts.noPortsDesc') ||
                'No output ports have been configured for this data product. Output ports define the data contract consumers subscribe to.'}
            </p>
          </div>
        </div>
      ) : (
        ports.map((port, index) => (
          <ContractPortCard
            key={port.dataContractId || index}
            contractId={port.dataContractId || ''}
            index={index}
          />
        ))
      )}

      <p className="text-xs text-[#717171]">
        Output ports define the data contract that consumers subscribe to — the
        schema, version, and access rules governing what data this product
        exposes.
      </p>
    </section>
  );
}
