import type { DataProduct } from '@/modules/data-product/interface';
import { useGetDataContractQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { Share2, Info } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { Status } from '@/common/components/ui/Status';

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
      <p className="text-xs font-semibold text-muted uppercase tracking-wide">
        {label}
      </p>
      {children}
    </div>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <p className="px-6 py-2.5 text-[11px] font-semibold text-muted uppercase tracking-widest bg-gray-50 border-b border-hairline">
      {label}
    </p>
  );
}

function FieldTable({
  properties,
}: {
  properties: DataContract['schema']['properties'];
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-hairline overflow-hidden">
      <div className="grid grid-cols-2 bg-gray-50 border-b border-hairline">
        <div className="px-4 py-2 text-[11px] font-semibold text-muted uppercase tracking-wide">
          {t('outputPorts.fieldName')}
        </div>
        <div className="px-4 py-2 text-[11px] font-semibold text-muted uppercase tracking-wide">
          {t('outputPorts.fieldType')}
        </div>
      </div>
      {properties.map((prop, i) => (
        <div
          key={prop.name}
          className={`grid grid-cols-2 border-t border-hairline ${i % 2 === 0 ? 'bg-white' : 'bg-neutral-50'}`}
        >
          <div className="px-4 py-2.5 text-xs font-medium text-ink">
            {prop.name}
          </div>
          <div className="px-4 py-2.5 text-xs font-mono text-muted">
            {prop.logicalType || '—'}
          </div>
        </div>
      ))}
    </div>
  );
}

function ContractPortCard({
  contractId,
  pinnedVersion,
}: {
  contractId: string;
  pinnedVersion?: string;
}) {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const {
    data: contract,
    isLoading,
    isError,
    error,
  } = useGetDataContractQuery(contractId, { skip: !contractId });

  if (!contractId) {
    return (
      <div className="bg-white border border-hairline rounded-lg px-6 py-4 text-sm text-muted">
        {t('outputPorts.portLabel')} — {t('outputPorts.noContractLinked')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="bg-white border border-hairline rounded-lg animate-pulse">
        <div className="px-6 py-3 bg-gray-50 border-b border-hairline">
          <div className="h-3 bg-hairline rounded w-24" />
        </div>
        <div className="grid grid-cols-3 divide-x divide-hairline">
          {[0, 1, 2].map((i) => (
            <div key={i} className="px-6 py-4 flex flex-col gap-2">
              <div className="h-3 bg-skeleton rounded w-20" />
              <div className="h-4 bg-skeleton rounded w-28" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // The API answers a data contract the caller may not read as missing
  if (error && 'status' in error && error.status === 404) {
    return (
      <div className="bg-white border border-hairline rounded-lg px-6 py-4 text-sm text-muted">
        {t('outputPorts.portLabel')} — {t('outputPorts.contractNotAvailable')}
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

  const createdDate = formatDate(contractCreatedTs);

  const hasDescription =
    description?.purpose || description?.usage || description?.limitations;
  const hasSchema = !!schema;

  return (
    <div className="bg-white border border-hairline rounded-lg overflow-hidden">
      {/* Port header
          Architecturally each Data Product currently exposes a single Data
          Contract, so we render just "Output Port" without an "of N" counter.
          If we ever support multiple contracts, thread the index+total back
          in as "Port {index+1} of {total}". */}
      <div className="px-6 py-3 bg-gray-50 border-b border-hairline flex items-center justify-between">
        <span className="text-xs font-semibold text-muted uppercase tracking-wide">
          {t('outputPorts.portLabel')}
        </span>
        {status && (
          <Status
            status={status}
            label={status.charAt(0).toUpperCase() + status.slice(1)}
          />
        )}
      </div>

      {/* Contract metadata */}
      <div className="divide-y divide-hairline">
        <div className="grid grid-cols-3 divide-x divide-hairline">
          <Row label={t('outputPorts.contractName')}>
            <p className="text-sm font-semibold text-ink">{name || '—'}</p>
          </Row>
          <Row label={t('outputPorts.version')}>
            <p className="text-sm font-semibold text-ink">
              {pinnedVersion || version || '—'}
            </p>
          </Row>
          <Row label={t('outputPorts.created')}>
            <p className="text-sm font-semibold text-ink">{createdDate}</p>
          </Row>
        </div>

        {/* Description */}
        {hasDescription && (
          <>
            <SectionLabel label={t('outputPorts.aboutSection')} />
            {description?.purpose && (
              <Row label={t('outputPorts.purpose')}>
                <p className="text-sm text-muted leading-relaxed">
                  {description.purpose}
                </p>
              </Row>
            )}
            {description?.usage && (
              <Row label={t('outputPorts.usage')}>
                <p className="text-sm text-muted leading-relaxed">
                  {description.usage}
                </p>
              </Row>
            )}
            {description?.limitations && (
              <Row label={t('outputPorts.limitations')}>
                <p className="text-sm text-muted leading-relaxed">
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
            <div className="grid grid-cols-2 divide-x divide-hairline">
              <Row label={t('outputPorts.schema')}>
                <p className="text-sm font-semibold text-ink">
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

  const ports: Array<Record<string, unknown>> = Array.isArray(
    dataProduct.output_ports
  )
    ? dataProduct.output_ports
    : dataProduct.output_ports
      ? [dataProduct.output_ports]
      : [];

  return (
    <section className="flex flex-col gap-6">
      {ports.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3 bg-primary-50 border border-primary-100 rounded-lg">
          <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
          <p className="text-sm text-primary-800 leading-relaxed">
            {t('outputPorts.helpText')}
          </p>
        </div>
      )}

      {ports.length === 0 ? (
        <EmptyState
          icon={Share2}
          title={t('outputPorts.noPortsTitle')}
          description={t('outputPorts.noPortsDesc')}
        />
      ) : (
        // Every port carries the product's one data contract, at its pinned version.
        ports.map((_port, index) => (
          <ContractPortCard
            key={index}
            contractId={dataProduct.data_contract || ''}
            pinnedVersion={dataProduct.data_contract_version?.version}
          />
        ))
      )}
    </section>
  );
}
